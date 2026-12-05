import { join } from 'node:path';
import { existsSync, mkdirSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import Database from 'better-sqlite3';
import log from 'electron-log';
import { getDatabaseDir } from '@main/lib/app-paths';
import { githubDownload, resolveGitHubDownloadRequest } from '@main/lib/github';
import { downloadResumableFile, replaceFileAtomically } from '@main/lib/resumable-download';
import { SimpleCache } from '@main/lib/simple-cache';
import { normalizeBibleAbbreviation } from '@shared/types';

const BIBLE_INDEX_FILE = 'bible-index.json';
const READONLY_SQLITE_MMAP_SIZE = 64 * 1024 * 1024;
const READONLY_SQLITE_CACHE_SIZE = -4000;
const FALLBACK_BIBLE_LANGUAGE = 'en';

// Cache the remote index fetch for 24 hours to avoid unnecessary network requests
const remoteIndexCache = new SimpleCache<BibleVersion[]>('bible-index', 24 * 60 * 60 * 1000);
// Cached before KJV and LSG moved to the release, so it lacks them: only an offline fallback.
const legacyRemoteIndexCache = new SimpleCache<BibleVersion[]>('bible-remote-index');

export interface BibleVersion {
    langCode: string;
    abbreviation: string;
    name: string;
    fileName: string;
}

let bibleIndex: BibleVersion[] | null = null;
let activeBibleDb: Database.Database | null = null;
let activeVersion: BibleVersion | null = null;

function normalizeBibleVersion(version: BibleVersion): BibleVersion {
    return {
        langCode: version.langCode,
        abbreviation: normalizeBibleAbbreviation(version.abbreviation),
        name: version.name,
        fileName: version.fileName,
    };
}

function getBibleDataDir(): string {
    return join(getDatabaseDir(), 'bibles');
}

function getVersionsForLanguageFromIndex(index: BibleVersion[], langCode: string): BibleVersion[] {
    return index.filter((version) => version.langCode === langCode).map(normalizeBibleVersion);
}

function updateBibleIndex(versions: BibleVersion[]): BibleVersion[] {
    bibleIndex = versions.map(normalizeBibleVersion);
    return bibleIndex;
}

async function fetchRemoteIndexFromRelease(): Promise<BibleVersion[]> {
    log.info(`Fetching remote bible index: ${BIBLE_INDEX_FILE}`);
    const response = await githubDownload(BIBLE_INDEX_FILE);
    if (!response.ok) {
        throw new Error(`Failed to fetch remote bible index: ${response.status}`);
    }

    return ((await response.json()) as BibleVersion[]).map(normalizeBibleVersion);
}

/** The cached release index, stale or not; empty until it has been fetched once. */
export function loadBibleIndex(): BibleVersion[] {
    if (bibleIndex) return bibleIndex;

    return updateBibleIndex(
        remoteIndexCache.get() ??
            remoteIndexCache.getStale() ??
            legacyRemoteIndexCache.getStale() ??
            [],
    );
}

/**
 * Fetch bible-index.json from the GitHub release and cache it for 24 hours.
 * Offline, the last fetched index is kept; before any fetch the index is empty.
 */
export async function refreshRemoteIndex(
    options: { force?: boolean } = {},
): Promise<BibleVersion[]> {
    const { force = false } = options;
    try {
        if (force) {
            remoteIndexCache.remove();
        }

        const remoteVersions = await remoteIndexCache.getOrFetch(fetchRemoteIndexFromRelease);
        legacyRemoteIndexCache.remove();
        log.info(`Cached remote bible index (${remoteVersions.length} versions)`);
        return updateBibleIndex(remoteVersions);
    } catch (err) {
        log.warn('Failed to refresh remote bible index:', err);
        return loadBibleIndex();
    }
}

export function getAllBibleVersions(): BibleVersion[] {
    return loadBibleIndex();
}

export function getBibleVersionsForLanguage(langCode: string): BibleVersion[] {
    return loadBibleIndex()
        .filter((version) => version.langCode === langCode)
        .map(normalizeBibleVersion);
}

/**
 * The Bible follows the library language. English stands in only when the index has no version
 * of that language; a downloaded Bible of another language never does.
 */
export function resolveBibleLanguage(index: BibleVersion[], langCode: string): string | null {
    if (index.some((version) => version.langCode === langCode)) {
        return langCode;
    }
    if (index.some((version) => version.langCode === FALLBACK_BIBLE_LANGUAGE)) {
        return FALLBACK_BIBLE_LANGUAGE;
    }
    return null;
}

export function resolveBibleVersionsForDisplay(
    index: BibleVersion[],
    langCode: string,
): BibleVersion[] {
    const bibleLanguage = resolveBibleLanguage(index, langCode);
    return bibleLanguage ? getVersionsForLanguageFromIndex(index, bibleLanguage) : [];
}

export function getBibleLanguage(langCode: string): string | null {
    return resolveBibleLanguage(loadBibleIndex(), langCode);
}

export function getBibleVersionsForResolvedLanguage(langCode: string): BibleVersion[] {
    return resolveBibleVersionsForDisplay(loadBibleIndex(), langCode);
}

function getAvailableBibleVersionsForResolvedLanguage(langCode: string): BibleVersion[] {
    return getBibleVersionsForResolvedLanguage(langCode).filter(isBibleAvailable);
}

/**
 * A fresh install has no Bible selected and none downloaded: it gets the first version of its
 * Bible language, which the index lists as that language's default.
 */
export function getFirstBibleToDownload(
    langCode: string,
    selectedAbbreviation: string | null,
): BibleVersion | null {
    if (selectedAbbreviation || loadBibleIndex().some(isBibleAvailable)) {
        return null;
    }
    return getBibleVersionsForResolvedLanguage(langCode)[0] ?? null;
}

export function getBibleVersionToAutoActivateAfterDownload(
    langCode: string | null,
    abbreviation: string,
): BibleVersion | null {
    if (!langCode) {
        return null;
    }

    const downloadedVersion = findBibleVersion(abbreviation);
    if (!downloadedVersion || !isBibleAvailable(downloadedVersion)) {
        return null;
    }

    const availableVersions = getAvailableBibleVersionsForResolvedLanguage(langCode);
    if (availableVersions.length !== 1) {
        return null;
    }

    return availableVersions[0].abbreviation === downloadedVersion.abbreviation
        ? downloadedVersion
        : null;
}

/** Bibles are downloaded to ~/.wmb-table/databases/bibles/. */
export function resolveBiblePath(version: BibleVersion): string {
    return join(getBibleDataDir(), version.fileName);
}

export function isBibleAvailable(version: BibleVersion): boolean {
    return existsSync(resolveBiblePath(version));
}

function getBibleDownloadTempPath(version: BibleVersion): string {
    return `${resolveBiblePath(version)}.download`;
}

function validateBibleDatabase(dbPath: string): void {
    const db = new Database(dbPath, { readonly: true, fileMustExist: true });
    try {
        const quickCheck = db.prepare('PRAGMA quick_check(1)').pluck().get() as string | undefined;
        if (quickCheck !== 'ok') {
            throw new Error(
                `Bible database integrity check failed: ${quickCheck ?? 'unknown error'}`,
            );
        }
    } finally {
        db.close();
    }
}

function openBibleDb(version: BibleVersion): Database.Database {
    const dbPath = resolveBiblePath(version);
    if (!existsSync(dbPath)) {
        throw new Error(`Bible database file not found: ${dbPath}`);
    }
    const db = new Database(dbPath, { readonly: true, fileMustExist: true });
    db.pragma(`mmap_size = ${READONLY_SQLITE_MMAP_SIZE}`);
    db.pragma(`cache_size = ${READONLY_SQLITE_CACHE_SIZE}`);
    return db;
}

function ensureActiveBibleDb(): Database.Database | null {
    if (activeBibleDb || !activeVersion) {
        return activeBibleDb;
    }

    try {
        activeBibleDb = openBibleDb(activeVersion);
        return activeBibleDb;
    } catch (err) {
        log.error('Failed to lazily open active Bible database:', err);
        return null;
    }
}

function replaceActiveBible(version: BibleVersion): BibleVersion | null {
    try {
        const validatedDb = openBibleDb(version);
        const previousDb = activeBibleDb;
        validatedDb.close();

        activeBibleDb = null;
        activeVersion = version;
        previousDb?.close();

        log.info(`Selected Bible ${version.name} (${version.fileName})`);
        return version;
    } catch (err) {
        log.error('Failed to switch Bible database:', err);
        return null;
    }
}

function resolveBibleVersionForLanguage(
    langCode: string,
    preferredAbbreviation?: string | null,
): BibleVersion | null {
    const preferred = normalizeBibleAbbreviation(preferredAbbreviation);
    const versions = getAvailableBibleVersionsForResolvedLanguage(langCode);
    return versions.find((version) => version.abbreviation === preferred) ?? versions[0] ?? null;
}

export function getResolvedBibleVersionForLanguage(
    langCode: string,
    preferredAbbreviation?: string | null,
) {
    return resolveBibleVersionForLanguage(langCode, preferredAbbreviation);
}

export function switchBibleForLanguage(
    langCode: string,
    preferredAbbreviation?: string | null,
): BibleVersion | null {
    const version = resolveBibleVersionForLanguage(langCode, preferredAbbreviation);
    if (!version) {
        log.warn(`No Bible version downloaded for language '${langCode}'`);
        closeBibleDb();
        return null;
    }

    return replaceActiveBible(version);
}

/**
 * Switch to a specific Bible version by abbreviation.
 */
export function switchBibleVersion(abbreviation: string): BibleVersion | null {
    const version = findBibleVersion(abbreviation);
    if (!version) {
        log.warn(`Bible version '${abbreviation}' not found in index`);
        return null;
    }
    if (!isBibleAvailable(version)) {
        log.warn(`Bible version '${abbreviation}' file not available`);
        return null;
    }

    return replaceActiveBible(version);
}

export function findBibleVersion(abbreviation: string): BibleVersion | null {
    const normalized = normalizeBibleAbbreviation(abbreviation);

    const bibleVersion = loadBibleIndex().find(
        (v) => normalizeBibleAbbreviation(v.abbreviation) === normalized,
    );

    return bibleVersion ?? null;
}

export function withBibleDb<T>(
    abbreviation: string | null | undefined,
    reader: (db: Database.Database) => T,
): T | null {
    const normalized = normalizeBibleAbbreviation(abbreviation);
    if (!normalized) {
        const db = ensureActiveBibleDb();
        return db ? reader(db) : null;
    }

    if (activeVersion && normalizeBibleAbbreviation(activeVersion.abbreviation) === normalized) {
        const db = ensureActiveBibleDb();
        return db ? reader(db) : null;
    }

    const version = findBibleVersion(normalized);
    if (!version || !isBibleAvailable(version)) {
        return null;
    }

    const db = openBibleDb(version);
    try {
        return reader(db);
    } finally {
        db.close();
    }
}

/**
 * Download a Bible version from the GitHub release.
 */
export async function downloadBibleVersion(
    abbreviation: string,
    onProgress?: (percentage: number) => void,
): Promise<void> {
    const normalized = normalizeBibleAbbreviation(abbreviation);
    const version = loadBibleIndex().find((v) => v.abbreviation === normalized);
    if (!version) {
        throw new Error(`Bible version '${abbreviation}' not found in index`);
    }

    // Skip download if already available on disk
    if (isBibleAvailable(version)) {
        log.info(`Bible already downloaded: ${version.fileName}, skipping download`);
        onProgress?.(100);
        return;
    }

    const targetDir = getBibleDataDir();
    mkdirSync(targetDir, { recursive: true });
    const targetPath = join(targetDir, version.fileName);
    const tempPath = getBibleDownloadTempPath(version);

    log.info(`Downloading Bible: ${version.fileName}`);

    const request = await resolveGitHubDownloadRequest(version.fileName);
    const result = await downloadResumableFile({
        url: request.url,
        headers: request.headers,
        destinationPath: tempPath,
        reuseExistingFile: true,
        onProgress: (progress) => onProgress?.(progress.percentage),
        onWarning: (warning) => log.warn('Bible download warning:', warning),
    });

    try {
        validateBibleDatabase(tempPath);
    } catch (error) {
        await rm(tempPath, { force: true }).catch(() => {});
        throw error;
    }

    await replaceFileAtomically(tempPath, targetPath);

    log.info(
        `Bible downloaded: ${version.fileName} (${(result.downloadedBytes / 1024 / 1024).toFixed(1)} MB)`,
    );
}

export function getActiveBibleDb(): Database.Database | null {
    return ensureActiveBibleDb();
}

export function peekActiveBibleDb(): Database.Database | null {
    return activeBibleDb;
}

export function getActiveVersion(): BibleVersion | null {
    return activeVersion;
}

export function closeBibleDb(): void {
    activeBibleDb?.close();
    activeBibleDb = null;
    activeVersion = null;
}

// For testing: allow injecting a database
export function _setBibleDbForTesting(db: Database.Database | null, version?: BibleVersion): void {
    activeBibleDb = db;
    activeVersion = version ?? null;
}
