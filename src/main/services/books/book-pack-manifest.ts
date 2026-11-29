import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import log from 'electron-log';
import type { BookPackageRow } from '@main/database/repositories/books.repository';
import { parseFileSizeLabel } from '@main/lib/pack-archive';

export const BOOK_PACK_MANIFEST_FILE = 'pack-manifest.json';

export interface BookPackManifest {
    languageCode: string;
    file: string;
    /** The catalogue label, e.g. "0.87 MB". */
    fileSize: string;
    storagePath: string | null;
    url: string;
    /** Kept for diagnostics only: it moves with any catalogue edit, not just a new pack. */
    booksRevision: number | null;
    installedAt: string;
}

export function buildBookPackManifest(
    languageCode: string,
    textPackage: BookPackageRow,
    booksRevision: number | null,
): BookPackManifest {
    return {
        languageCode,
        file: textPackage.file,
        fileSize: textPackage.file_size,
        storagePath: textPackage.storage_path,
        url: textPackage.url,
        booksRevision,
        installedAt: new Date().toISOString(),
    };
}

function isManifest(value: unknown): value is BookPackManifest {
    if (!value || typeof value !== 'object') return false;
    const candidate = value as Partial<BookPackManifest>;
    return typeof candidate.file === 'string' && typeof candidate.fileSize === 'string';
}

export function readBookPackManifest(packDir: string): BookPackManifest | null {
    let raw: string;
    try {
        raw = readFileSync(join(packDir, BOOK_PACK_MANIFEST_FILE), 'utf8');
    } catch {
        return null;
    }
    try {
        const parsed: unknown = JSON.parse(raw);
        return isManifest(parsed) ? parsed : null;
    } catch (error) {
        log.warn(`[book-pack] Unreadable pack manifest in ${packDir}`, error);
        return null;
    }
}

export function writeBookPackManifest(packDir: string, manifest: BookPackManifest): void {
    writeFileSync(join(packDir, BOOK_PACK_MANIFEST_FILE), JSON.stringify(manifest, null, 2));
}

function packLocation(storagePath: string | null, url: string): string {
    return storagePath || url;
}

/**
 * A new pack is published under a new storage path or with a new size. The catalogue
 * revision is ignored because it also moves for titles, other books and PDF packages.
 */
export function isBookPackOutdated(
    manifest: BookPackManifest,
    textPackage: BookPackageRow,
): boolean {
    const movedTo =
        packLocation(manifest.storagePath, manifest.url) !==
        packLocation(textPackage.storage_path, textPackage.url);
    const resized =
        parseFileSizeLabel(manifest.fileSize) !== parseFileSizeLabel(textPackage.file_size);
    return movedTo || resized;
}
