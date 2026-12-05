import { join } from 'node:path';
import { existsSync } from 'node:fs';
import { mkdir, rm, rename } from 'node:fs/promises';
import log from 'electron-log';
import type { DownloadableLanguage, InstalledLanguage, LanguageInstallAction } from '@shared/types';
import * as tantivyService from './tantivy.service';
import { isIndexBehindCatalog } from './reference-data.service';
import * as refRepo from '../database/repositories/reference.repository';
import * as languageSourcesRepo from '../database/repositories/language-sources.repository';
import { getIndexesDir } from '@main/lib/app-paths';
import { getGitHubReleaseAssetUrl, githubHead } from '@main/lib/github';
import { formatErrorWithCause } from '@main/lib/network-retry';
import {
    downloadPackArchive,
    extractZip,
    getDirectorySize,
    matchesFileSizeLabel,
    parseFileSizeLabel,
} from '@main/lib/pack-archive';
import type {
    InstalledLanguageSourceType,
    StoredInstalledLanguageSource,
    StoredLanguageHeaders,
} from '@main/database/repositories/language-sources.repository';

export type { InstalledLanguage, DownloadableLanguage } from '@shared/types';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const UPDATE_CHECK_INTERVAL_MS = 5 * 60 * 60 * 1000;

// data.sqlite only changes with an app update, so one check per launch is enough to notice it.
const languagesCheckedThisLaunch = new Set<string>();

type LanguageDownloadSource = {
    archivePath: string;
    sourceType: InstalledLanguageSourceType;
    sourceUrl: string;
    headers: StoredLanguageHeaders;
};

type RemoteLanguageSource = {
    sourceType: InstalledLanguageSourceType;
    sourceUrl: string;
    fileName: string;
    headers: StoredLanguageHeaders;
};

export interface GetInstalledLanguagesOptions {
    checkForUpdates?: boolean;
    force?: boolean;
    includeStats?: boolean;
}

export interface LanguageInstallResult {
    action: LanguageInstallAction;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function normalizeHeaderValue(value: string | null): string | null {
    const trimmed = value?.trim();
    return trimmed ? trimmed : null;
}

function parseContentLength(value: string | null): number | null {
    const normalized = normalizeHeaderValue(value);
    if (!normalized) {
        return null;
    }

    const parsed = Number(normalized);
    return Number.isFinite(parsed) ? parsed : null;
}

function getResponseHeaders(response: Response): StoredLanguageHeaders {
    return {
        etag: normalizeHeaderValue(response.headers.get('etag')),
        lastModified: normalizeHeaderValue(response.headers.get('last-modified')),
        contentLength: parseContentLength(response.headers.get('content-length')),
        versionId: normalizeHeaderValue(response.headers.get('x-amz-version-id')),
    };
}

function createEmptyStoredHeaders(): StoredLanguageHeaders {
    return {
        etag: null,
        lastModified: null,
        contentLength: null,
        versionId: null,
    };
}

function getArchiveTempPath(
    indexesDir: string,
    langCode: string,
    sourceType: InstalledLanguageSourceType,
): string {
    return join(indexesDir, `.tmp-${langCode}.${sourceType}.zip.download`);
}

async function getPrimarySourceHeaders(url: string): Promise<StoredLanguageHeaders> {
    try {
        const response = await fetch(url, { method: 'HEAD' });
        return response.ok ? getResponseHeaders(response) : createEmptyStoredHeaders();
    } catch {
        return createEmptyStoredHeaders();
    }
}

async function getGitHubSourceHeaders(fileName: string): Promise<StoredLanguageHeaders> {
    try {
        const response = await githubHead(fileName);
        return response.ok ? getResponseHeaders(response) : createEmptyStoredHeaders();
    } catch {
        return createEmptyStoredHeaders();
    }
}

function shouldCheckForUpdates(
    source: StoredInstalledLanguageSource | null,
    force = false,
): boolean {
    if (force || !source?.lastCheckedAt) {
        return true;
    }

    return Date.now() - source.lastCheckedAt.getTime() >= UPDATE_CHECK_INTERVAL_MS;
}

function hasLanguageUpdate(
    stored: StoredInstalledLanguageSource,
    remote: StoredLanguageHeaders,
): boolean {
    const keys = ['versionId', 'etag', 'lastModified', 'contentLength'] as const;
    for (const key of keys) {
        const storedValue = stored[key];
        const remoteValue = remote[key];
        if (storedValue != null && remoteValue != null && storedValue !== remoteValue) {
            return true;
        }
    }

    return false;
}

/**
 * The remote pack has the size data.sqlite lists, so it is the pack the catalogue was built with
 * and has every sermon the catalogue lists. An older remote pack has another size.
 */
function isCatalogPack(langCode: string, remote: StoredLanguageHeaders): boolean {
    const lang = refRepo.getLanguageByCode(langCode);
    return (
        !!lang &&
        remote.contentLength != null &&
        matchesFileSizeLabel(remote.contentLength, lang.fileSize)
    );
}

function isDifferentPack(stored: StoredLanguageHeaders, remote: StoredLanguageHeaders): boolean {
    return stored.contentLength !== remote.contentLength || stored.etag !== remote.etag;
}

async function tryResolveRemoteLanguageSource(
    langCode: string,
    sourceType: InstalledLanguageSourceType,
    fileName: string,
    fallbackSourceUrl?: string,
): Promise<RemoteLanguageSource | null> {
    if (sourceType === 'github') {
        const response = await githubHead(fileName);
        if (!response.ok) {
            return null;
        }

        return {
            sourceType,
            sourceUrl: getGitHubReleaseAssetUrl(fileName),
            fileName,
            headers: getResponseHeaders(response),
        };
    }

    const primaryUrls = [refRepo.getLanguageByCode(langCode)?.url, fallbackSourceUrl].filter(
        (value, index, values): value is string => !!value && values.indexOf(value) === index,
    );

    for (const primaryUrl of primaryUrls) {
        const response = await fetch(primaryUrl, { method: 'HEAD' });
        if (!response.ok) {
            continue;
        }

        return {
            sourceType,
            sourceUrl: primaryUrl,
            fileName,
            headers: getResponseHeaders(response),
        };
    }

    return null;
}

async function resolveRemoteLanguageSource(
    langCode: string,
    stored: StoredInstalledLanguageSource | null,
): Promise<RemoteLanguageSource | null> {
    const lang = refRepo.getLanguageByCode(langCode);
    const fileName = stored?.fileName ?? lang?.fileName;
    if (!fileName) {
        return null;
    }

    if (stored) {
        return tryResolveRemoteLanguageSource(
            langCode,
            stored.sourceType,
            fileName,
            stored.sourceUrl,
        );
    }

    return (
        (await tryResolveRemoteLanguageSource(langCode, 'primary', fileName, lang?.url)) ??
        (await tryResolveRemoteLanguageSource(langCode, 'github', fileName))
    );
}

async function refreshInstalledLanguageUpdate(
    langCode: string,
    options: Pick<GetInstalledLanguagesOptions, 'force'> = {},
): Promise<boolean> {
    const stored = languageSourcesRepo.getInstalledLanguageSource(langCode);
    const indexBehindCatalog = isIndexBehindCatalog(langCode);
    const firstCheckOfStaleIndex = indexBehindCatalog && !languagesCheckedThisLaunch.has(langCode);
    if (!shouldCheckForUpdates(stored, options.force || firstCheckOfStaleIndex)) {
        return stored?.updateAvailable ?? false;
    }
    languagesCheckedThisLaunch.add(langCode);

    const checkedAt = new Date().toISOString();

    try {
        const remote = await resolveRemoteLanguageSource(langCode, stored);
        if (!remote) {
            if (stored) {
                languageSourcesRepo.setInstalledLanguageUpdateStatus(langCode, {
                    updateAvailable: stored.updateAvailable,
                    lastCheckedAt: checkedAt,
                });
            }
            return stored?.updateAvailable ?? false;
        }

        // A pack this app downloaded and found incomplete would not get better by downloading it again.
        const catalogPackMissing =
            indexBehindCatalog &&
            isCatalogPack(langCode, remote.headers) &&
            !(stored?.verifiedDownload && !isDifferentPack(stored, remote.headers));
        if (!stored) {
            languageSourcesRepo.upsertInstalledLanguageSource({
                langCode,
                sourceType: remote.sourceType,
                sourceUrl: remote.sourceUrl,
                fileName: remote.fileName,
                ...remote.headers,
                updateAvailable: catalogPackMissing,
                lastCheckedAt: checkedAt,
            });
            return catalogPackMissing;
        }

        const updateAvailable = hasLanguageUpdate(stored, remote.headers) || catalogPackMissing;
        languageSourcesRepo.setInstalledLanguageUpdateStatus(langCode, {
            updateAvailable,
            lastCheckedAt: checkedAt,
        });
        return updateAvailable;
    } catch (error) {
        log.warn(
            `[language-pack] Update check failed for "${langCode}"`,
            formatErrorWithCause(error),
        );
        return stored?.updateAvailable ?? false;
    }
}

async function downloadLanguageArchive(
    indexesDir: string,
    langCode: string,
    onProgress: (pct: number) => void,
): Promise<LanguageDownloadSource> {
    const lang = refRepo.getLanguageByCode(langCode);
    if (!lang) {
        throw new Error(`Language "${langCode}" not found in reference database`);
    }

    const archive = await downloadPackArchive({
        primaryUrl: lang.url,
        fileName: lang.fileName,
        getTempPath: (sourceType) => getArchiveTempPath(indexesDir, langCode, sourceType),
        onProgress,
        logTag: 'language-pack',
    });
    const headers =
        archive.sourceType === 'primary'
            ? await getPrimarySourceHeaders(lang.url)
            : await getGitHubSourceHeaders(lang.fileName);
    return { ...archive, headers };
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export async function downloadLanguagePack(
    langCode: string,
    onProgress: (pct: number) => void,
): Promise<LanguageInstallResult> {
    const lang = refRepo.getLanguageByCode(langCode);
    if (!lang) {
        throw new Error(`Language "${langCode}" not found in reference database`);
    }

    const indexesDir = getIndexesDir();
    await mkdir(indexesDir, { recursive: true });

    const tmpDir = join(indexesDir, `.tmp-${langCode}`);
    const finalDir = join(indexesDir, langCode);
    const wasInstalled =
        existsSync(finalDir) || !!languageSourcesRepo.getInstalledLanguageSource(langCode);
    if (existsSync(tmpDir)) {
        await rm(tmpDir, { recursive: true });
    }

    try {
        const archive = await downloadLanguageArchive(indexesDir, langCode, onProgress);

        await mkdir(tmpDir, { recursive: true });
        await extractZip(archive.archivePath, tmpDir);

        await tantivyService.replaceIndex(langCode, async () => {
            if (existsSync(finalDir)) {
                await rm(finalDir, { recursive: true });
            }
            await rename(tmpDir, finalDir);
        });
        if (isIndexBehindCatalog(langCode)) {
            log.warn(`[language-pack] The "${langCode}" pack lacks sermons that data.sqlite lists`);
        }

        languageSourcesRepo.upsertInstalledLanguageSource({
            langCode,
            sourceType: archive.sourceType,
            sourceUrl: archive.sourceUrl,
            fileName: lang.fileName,
            ...archive.headers,
            updateAvailable: false,
            verifiedDownload: true,
        });

        await rm(archive.archivePath, { force: true });
        await rm(getArchiveTempPath(indexesDir, langCode, 'primary'), { force: true });
        await rm(getArchiveTempPath(indexesDir, langCode, 'github'), { force: true });

        log.info(`[language-pack] Installed language pack "${langCode}"`);

        return {
            action: wasInstalled ? 'updated' : 'installed',
        };
    } catch (error) {
        if (existsSync(tmpDir)) {
            await rm(tmpDir, { recursive: true, force: true });
        }
        throw error;
    }
}

export async function deleteLanguagePack(langCode: string): Promise<void> {
    await tantivyService.closeAllIndexes();

    const indexDir = join(getIndexesDir(), langCode);
    if (existsSync(indexDir)) {
        await rm(indexDir, { recursive: true });
    }

    await tantivyService.initializeTantivy();
    languageSourcesRepo.deleteInstalledLanguageSource(langCode);

    log.info(`[language-pack] Deleted language pack "${langCode}"`);
}

export async function refreshInstalledLanguageUpdates(
    options: Pick<GetInstalledLanguagesOptions, 'force'> = {},
): Promise<void> {
    const codes = tantivyService.getInstalledLanguages();
    await Promise.all(codes.map((langCode) => refreshInstalledLanguageUpdate(langCode, options)));
}

export async function getInstalledLanguages(
    options: GetInstalledLanguagesOptions = {},
): Promise<InstalledLanguage[]> {
    if (options.checkForUpdates) {
        await refreshInstalledLanguageUpdates({ force: options.force });
    }

    const codes = tantivyService.getInstalledLanguages();
    const indexesDir = getIndexesDir();
    const includeStats = options.includeStats !== false;
    const allSermonsCount = includeStats ? refRepo.getAllSermons().length : 0;

    return codes.map((code) => {
        const lang = refRepo.getLanguageByCode(code);
        const source = languageSourcesRepo.getInstalledLanguageSource(code);
        const dirPath = join(indexesDir, code);
        return {
            code,
            language: lang?.nativeTitle ?? code,
            enLanguage: lang?.title ?? code,
            sermonsCount: includeStats
                ? lang?.translationsSupport
                    ? refRepo.getUniqueSermonCountForLanguage(code)
                    : allSermonsCount
                : 0,
            sizeOnDisk: includeStats ? getDirectorySize(dirPath) : 0,
            updateAvailable: source?.updateAvailable ?? false,
        };
    });
}

export async function getDownloadableLanguages(): Promise<DownloadableLanguage[]> {
    const allLanguages = refRepo.getAllLanguages();
    const installed = new Set(tantivyService.getInstalledLanguages());

    return allLanguages.map((lang) => {
        const sermonsAvailable = lang.translationsSupport
            ? refRepo.getUniqueSermonCountForLanguage(lang.code)
            : refRepo.getAllSermons().length;
        const audioCount = refRepo.getAudioCountForLanguage(lang.code);

        return {
            code: lang.code,
            language: lang.nativeTitle,
            enLanguage: lang.title,
            sermonsAvailable,
            sermonsWithAudio: audioCount,
            filesize: parseFileSizeLabel(lang.fileSize),
            installed: installed.has(lang.code),
        };
    });
}
