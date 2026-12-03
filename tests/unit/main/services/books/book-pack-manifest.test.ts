import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it, vi } from 'vitest';
import type { BookPackageRow } from '@main/database/repositories/books.repository';
import { createTempDir } from '../../../../helpers/books-fixture';

vi.mock('electron-log', () => ({ default: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

const {
    BOOK_PACK_MANIFEST_FILE,
    buildBookPackManifest,
    isBookPackOutdated,
    readBookPackManifest,
    writeBookPackManifest,
} = await import('@main/services/books/book-pack-manifest');

const PACKAGE: BookPackageRow = {
    file: 'index-books-af.zip',
    file_size: '0.87 MB',
    storage_path: 'production/books/v1/index-books-af.zip',
    url: 'https://s3.example/the-message-app/production/books/v1/index-books-af.zip',
};

const temp = createTempDir('wmb-book-manifest-');
afterAll(() => temp.cleanup());

describe('book pack manifest', () => {
    it('writes and reads back what identifies the installed pack', () => {
        const dir = join(temp.path, 'af');
        mkdirSync(dir, { recursive: true });
        writeBookPackManifest(dir, buildBookPackManifest('af', PACKAGE, 7));

        expect(readBookPackManifest(dir)).toMatchObject({
            languageCode: 'af',
            file: 'index-books-af.zip',
            fileSize: '0.87 MB',
            storagePath: 'production/books/v1/index-books-af.zip',
            url: PACKAGE.url,
            booksRevision: 7,
        });
    });

    it('reads nothing from a missing, broken or foreign file', () => {
        const dir = join(temp.path, 'broken');
        mkdirSync(dir, { recursive: true });
        expect(readBookPackManifest(dir)).toBeNull();
        writeFileSync(join(dir, BOOK_PACK_MANIFEST_FILE), 'not json');
        expect(readBookPackManifest(dir)).toBeNull();
        writeFileSync(join(dir, BOOK_PACK_MANIFEST_FILE), '{"hello":"world"}');
        expect(readBookPackManifest(dir)).toBeNull();
    });
});

describe('isBookPackOutdated', () => {
    const installed = buildBookPackManifest('af', PACKAGE, 7);

    it('is false for the same pack, whatever the catalogue revision', () => {
        expect(isBookPackOutdated(installed, PACKAGE)).toBe(false);
        expect(isBookPackOutdated({ ...installed, booksRevision: 99 }, PACKAGE)).toBe(false);
    });

    it('is true for a new storage path or a new size', () => {
        expect(
            isBookPackOutdated(installed, {
                ...PACKAGE,
                storage_path: 'production/books/v2/index-books-af.zip',
            }),
        ).toBe(true);
        expect(isBookPackOutdated(installed, { ...PACKAGE, file_size: '0.88 MB' })).toBe(true);
    });

    it('ignores a new download host and a reworded size label', () => {
        expect(
            isBookPackOutdated(installed, {
                ...PACKAGE,
                url: 'https://mirror.example/production/books/v1/index-books-af.zip',
            }),
        ).toBe(false);
        expect(isBookPackOutdated(installed, { ...PACKAGE, file_size: '0.87MB' })).toBe(false);
    });

    it('compares URLs when the catalogue has no storage path', () => {
        const noPath = { ...PACKAGE, storage_path: null };
        const manifest = buildBookPackManifest('af', noPath, 7);
        expect(isBookPackOutdated(manifest, noPath)).toBe(false);
        expect(isBookPackOutdated(manifest, { ...noPath, url: `${PACKAGE.url}?v=2` })).toBe(true);
    });
});
