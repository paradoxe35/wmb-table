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

async function downloadAndInstall(
    langCode: string,
    onProgress: (percentage: number) => void,
): Promise<void> {
    assertLanguageCode(langCode);
    const textPackage = booksRepo.getTextPackage(langCode);
    if (!textPackage || parseFileSizeLabel(textPackage.file_size) <= 0) {
        throw new Error(`No book text pack is available for language "${langCode}"`);
    }

    const booksDir = getBooksDir();
    const tmpDir = join(booksDir, `.tmp-${langCode}`);
    const finalDir = tantivyService.getBookIndexPath(langCode);
    await rm(tmpDir, { recursive: true, force: true });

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

        await tantivyService.closeBookIndex(langCode);
        await rm(finalDir, { recursive: true, force: true });
        await rename(tmpDir, finalDir);
        await removeArchives(langCode);
        log.info(`[book-pack] Installed book pack "${langCode}"`);
    } catch (error) {
        await rm(tmpDir, { recursive: true, force: true });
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
    await rm(tantivyService.getBookIndexPath(langCode), { recursive: true, force: true });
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
