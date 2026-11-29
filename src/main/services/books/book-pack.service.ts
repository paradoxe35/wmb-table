import { existsSync, readdirSync } from 'node:fs';
import { mkdir, rename, rm } from 'node:fs/promises';
import { basename, join } from 'node:path';
import log from 'electron-log';
import * as booksRepo from '@main/database/repositories/books.repository';
import * as tantivyService from '@main/services/tantivy.service';
import { getBooksDir } from '@main/lib/app-paths';
import {
    downloadPackArchive,
    extractZip,
    getDirectorySize,
    parseFileSizeLabel,
    type PackSourceType,
} from '@main/lib/pack-archive';
import type { InstalledBookPack } from '@shared/books.types';
import {
    buildBookPackManifest,
    isBookPackOutdated,
    readBookPackManifest,
    writeBookPackManifest,
} from './book-pack-manifest';

/** Retries cover a reader still releasing its files (and Windows locks) when a pack folder goes. */
const REMOVE_DIR_OPTIONS = { recursive: true, force: true, maxRetries: 5, retryDelay: 50 } as const;
const PACK_INDEX_FOLDER = 'index/';
const TANTIVY_LOCK_FILE = /^\.tantivy-.*\.lock$/;
const LANGUAGE_CODE = /^[a-z]{2,8}$/;

const installsInProgress = new Map<string, Promise<void>>();

/** Book zips keep the index in an `index/` folder next to stray Tantivy lock files. */
export function mapBookPackEntry(entryPath: string): string | null {
    const flattened = entryPath.startsWith(PACK_INDEX_FOLDER)
        ? entryPath.slice(PACK_INDEX_FOLDER.length)
        : entryPath;
    if (!flattened || TANTIVY_LOCK_FILE.test(basename(flattened))) return null;
    return flattened;
}

/** Language codes become folder names, so anything else is refused before touching the disk. */
function assertLanguageCode(langCode: string): void {
    if (!LANGUAGE_CODE.test(langCode)) {
        throw new Error(`Invalid book language code "${langCode}"`);
    }
}

function getArchiveTempPath(langCode: string, sourceType: PackSourceType): string {
    return join(getBooksDir(), `.tmp-${langCode}.${sourceType}.zip.download`);
}

async function removeArchives(langCode: string): Promise<void> {
    await rm(getArchiveTempPath(langCode, 'primary'), { force: true });
    await rm(getArchiveTempPath(langCode, 'github'), { force: true });
}

/**
 * The new pack goes live only once fully extracted, and the old one is put back if the
 * swap fails. The reader is released again afterwards in case a read reopened the old files.
 */
export async function swapBookPackDirectory(langCode: string, newDir: string): Promise<void> {
    const finalDir = tantivyService.getBookIndexPath(langCode);
    const previousDir = join(getBooksDir(), `.old-${langCode}`);
    await rm(previousDir, REMOVE_DIR_OPTIONS);

    await tantivyService.closeBookIndex(langCode);
    const hadPrevious = existsSync(finalDir);
    if (hadPrevious) await rename(finalDir, previousDir);
    try {
        await rename(newDir, finalDir);
    } catch (error) {
        if (hadPrevious) await rename(previousDir, finalDir);
        throw error;
    }
    await tantivyService.closeBookIndex(langCode);
    await rm(previousDir, REMOVE_DIR_OPTIONS);
}

async function downloadAndInstall(
    langCode: string,
    onProgress: (percentage: number) => void,
): Promise<void> {
    assertLanguageCode(langCode);
    const textPackage = booksRepo.getTextPackage(langCode);
    if (!textPackage || parseFileSizeLabel(textPackage.file_size) <= 0) {
        throw new Error(`No book text pack is available for language "${langCode}"`);
    }

    const tmpDir = join(getBooksDir(), `.tmp-${langCode}`);
    await rm(tmpDir, REMOVE_DIR_OPTIONS);

    try {
        const archive = await downloadPackArchive({
            primaryUrl: textPackage.url,
            fileName: textPackage.file,
            getTempPath: (sourceType) => getArchiveTempPath(langCode, sourceType),
            onProgress,
            logTag: 'book-pack',
        });

        await mkdir(tmpDir, { recursive: true });
        try {
            await extractZip(archive.archivePath, tmpDir, { mapEntryPath: mapBookPackEntry });
        } catch (error) {
            // A corrupt archive would be reused on the next try, so it is dropped.
            await removeArchives(langCode);
            throw error;
        }
        if (!existsSync(join(tmpDir, 'meta.json'))) {
            await removeArchives(langCode);
            throw new Error(`The book pack for "${langCode}" has no index`);
        }

        writeBookPackManifest(
            tmpDir,
            buildBookPackManifest(langCode, textPackage, booksRepo.getBooksRevision()),
        );
        await swapBookPackDirectory(langCode, tmpDir);
        await removeArchives(langCode);
        log.info(`[book-pack] Installed book pack "${langCode}"`);
    } catch (error) {
        await rm(tmpDir, REMOVE_DIR_OPTIONS);
        throw error;
    }
}

/** A second request for a language already downloading joins the first one. */
export function installBookPack(
    langCode: string,
    onProgress: (percentage: number) => void,
): Promise<void> {
    const running = installsInProgress.get(langCode);
    if (running) return running;

    const install = downloadAndInstall(langCode, onProgress).finally(() => {
        installsInProgress.delete(langCode);
    });
    installsInProgress.set(langCode, install);
    return install;
}

export async function deleteBookPack(langCode: string): Promise<void> {
    assertLanguageCode(langCode);
    await tantivyService.closeBookIndex(langCode);
    await rm(tantivyService.getBookIndexPath(langCode), REMOVE_DIR_OPTIONS);
    log.info(`[book-pack] Deleted book pack "${langCode}"`);
}

export function getInstalledBookPacks(): InstalledBookPack[] {
    const booksDir = getBooksDir();
    return readdirSync(booksDir, { withFileTypes: true })
        .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
        .filter((entry) => tantivyService.isBookIndexInstalled(entry.name))
        .map((entry) => ({
            languageCode: entry.name,
            sizeOnDisk: getDirectorySize(join(booksDir, entry.name)),
        }))
        .sort((left, right) => left.languageCode.localeCompare(right.languageCode));
}

/**
 * True when the catalogue now lists a different pack than the installed one. A pack
 * without a manifest (installed by an older build) is taken as current and gets one now.
 */
export function isBookPackUpdateAvailable(langCode: string): boolean {
    if (!tantivyService.isBookIndexInstalled(langCode)) return false;
    const textPackage = booksRepo.getTextPackage(langCode);
    if (!textPackage) return false;

    const packDir = tantivyService.getBookIndexPath(langCode);
    const manifest = readBookPackManifest(packDir);
    if (manifest) return isBookPackOutdated(manifest, textPackage);

    try {
        writeBookPackManifest(
            packDir,
            buildBookPackManifest(langCode, textPackage, booksRepo.getBooksRevision()),
        );
    } catch (error) {
        log.warn(`[book-pack] Could not write the manifest of "${langCode}"`, error);
    }
    return false;
}
