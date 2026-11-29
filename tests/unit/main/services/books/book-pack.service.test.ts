import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type Database from 'better-sqlite3';
import { _setBooksDbForTesting } from '@main/database/books-db';
import {
    FR_BOOK_LINES,
    buildZip,
    createBooksFixtureDb,
    createTempDir,
    writeBookIndex,
} from '../../../../helpers/books-fixture';

const { dirs, archives, downloadMock, resolveGitHubMock } = vi.hoisted(() => ({
    dirs: { root: '' },
    archives: new Map<string, Buffer | Error>(),
    downloadMock: vi.fn(),
    resolveGitHubMock: vi.fn(async (fileName: string) => ({
        url: `https://github.test/${fileName}`,
    })),
}));

vi.mock('node:worker_threads', async () => ({
    Worker: (await import('../../../../helpers/fake-tantivy-worker')).FakeTantivyWorker,
    parentPort: null,
}));
vi.mock('electron', () => ({ app: { isPackaged: false } }));
vi.mock('electron-log', () => ({ default: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock('@main/lib/app-paths', () => ({
    getIndexesDir: () => `${dirs.root}/indexes`,
    getBooksDir: () => {
        mkdirSync(`${dirs.root}/books`, { recursive: true });
        return `${dirs.root}/books`;
    },
}));
vi.mock('@main/database/repositories/reference.repository', () => ({
    getAllLanguages: () => [],
    getLanguageByCode: () => null,
}));
vi.mock('@main/lib/github', () => ({
    resolveGitHubDownloadRequest: resolveGitHubMock,
    getGitHubReleaseAssetUrl: (fileName: string) => `https://github.test/${fileName}`,
}));
vi.mock('@main/lib/resumable-download', () => ({ downloadResumableFile: downloadMock }));

const tantivy = await import('@main/services/tantivy.service');
const bookPacks = await import('@main/services/books/book-pack.service');

let temp: ReturnType<typeof createTempDir>;
let db: Database.Database;
let frPackZip: Buffer;
let frPackV2Zip: Buffer;

function zipIndexFolder(indexDir: string): Buffer {
    const files = readdirSync(indexDir).map((name) => ({
        name: `index/${name}`,
        data: readFileSync(join(indexDir, name)),
    }));
    return buildZip([
        { name: 'index/' },
        { name: 'index/.tantivy-meta.lock' },
        ...files,
        { name: 'index/.tantivy-writer.lock' },
    ]);
}

function booksDirEntries(): string[] {
    return readdirSync(join(dirs.root, 'books')).sort();
}

beforeAll(async () => {
    temp = createTempDir('wmb-book-pack-');
    dirs.root = temp.path;
    mkdirSync(join(temp.path, 'indexes'), { recursive: true });
    const source = join(temp.path, 'source-fr');
    writeBookIndex(source, 'fr', 'french', FR_BOOK_LINES);
    frPackZip = zipIndexFolder(source);
    const sourceV2 = join(temp.path, 'source-fr-v2');
    writeBookIndex(sourceV2, 'fr', 'french', [
        ...FR_BOOK_LINES,
        { bookId: 1, chapter: 2, lineIndex: 5, kind: 0, content: 'Une ligne ajoutée.' },
    ]);
    frPackV2Zip = zipIndexFolder(sourceV2);
    db = createBooksFixtureDb();
    _setBooksDbForTesting(db);
    await tantivy.initializeTantivy();
});

afterAll(async () => {
    await tantivy.terminateWorker();
    _setBooksDbForTesting(null);
    db.close();
    temp.cleanup();
});

beforeEach(async () => {
    archives.clear();
    downloadMock.mockReset();
    downloadMock.mockImplementation(
        async (options: {
            url: string;
            destinationPath: string;
            onProgress?: (p: { percentage: number }) => void;
        }) => {
            const archive = archives.get(options.url);
            if (!archive) throw new Error(`404 ${options.url}`);
            if (archive instanceof Error) throw archive;
            options.onProgress?.({ percentage: 50 });
            writeFileSync(options.destinationPath, archive);
            options.onProgress?.({ percentage: 100 });
            return { filePath: options.destinationPath };
        },
    );
    resolveGitHubMock.mockClear();
    await bookPacks.deleteBookPack('fr');
});

describe('mapBookPackEntry', () => {
    it('flattens the index/ folder and skips the folder itself and Tantivy lock files', () => {
        expect(bookPacks.mapBookPackEntry('index/meta.json')).toBe('meta.json');
        expect(bookPacks.mapBookPackEntry('index/abc.store')).toBe('abc.store');
        expect(bookPacks.mapBookPackEntry('index/.managed.json')).toBe('.managed.json');
        expect(bookPacks.mapBookPackEntry('index/')).toBeNull();
        expect(bookPacks.mapBookPackEntry('index/.tantivy-meta.lock')).toBeNull();
        expect(bookPacks.mapBookPackEntry('index/.tantivy-writer.lock')).toBeNull();
        expect(bookPacks.mapBookPackEntry('meta.json')).toBe('meta.json');
    });
});

describe('installBookPack', () => {
    it('downloads from book_package.url, flattens index/ and makes the book readable', async () => {
        archives.set('https://books.test/index-books-fr.zip', frPackZip);
        const progress: number[] = [];

        await bookPacks.installBookPack('fr', (percentage) => progress.push(percentage));

        const installed = readdirSync(join(dirs.root, 'books', 'fr'));
        expect(installed).toContain('meta.json');
        expect(installed).not.toContain('index');
        expect(installed.some((name) => name.endsWith('.lock'))).toBe(false);
        expect(booksDirEntries()).toEqual(['fr']);
        expect(progress).toEqual([50, 100]);
        expect(resolveGitHubMock).not.toHaveBeenCalled();

        const lines = await tantivy.getBookChapterLines('fr', 1, 2);
        expect(lines).toHaveLength(4);
    });

    it('falls back to the GitHub release asset when the primary URL fails', async () => {
        archives.set('https://github.test/index-books-fr.zip', frPackZip);

        await bookPacks.installBookPack('fr', () => {});

        expect(resolveGitHubMock).toHaveBeenCalledWith('index-books-fr.zip');
        expect(tantivy.isBookIndexInstalled('fr')).toBe(true);
    });

    it('replaces a loaded pack in place', async () => {
        archives.set('https://books.test/index-books-fr.zip', frPackZip);
        await bookPacks.installBookPack('fr', () => {});
        await tantivy.getBookChapterLines('fr', 1, 2);

        await bookPacks.installBookPack('fr', () => {});

        expect(tantivy.getLoadedBookLanguages()).toEqual([]);
        expect(await tantivy.getBookChapterLines('fr', 1, 2)).toHaveLength(4);
    });

    it('rejects a corrupt zip and leaves nothing behind', async () => {
        archives.set('https://books.test/index-books-fr.zip', Buffer.from('not a zip at all'));

        await expect(bookPacks.installBookPack('fr', () => {})).rejects.toThrow();

        expect(tantivy.isBookIndexInstalled('fr')).toBe(false);
        expect(booksDirEntries()).toEqual([]);
    });

    it('rejects an archive without an index', async () => {
        archives.set(
            'https://books.test/index-books-fr.zip',
            buildZip([{ name: 'index/readme.txt', data: 'x' }]),
        );

        await expect(bookPacks.installBookPack('fr', () => {})).rejects.toThrow('has no index');
        expect(booksDirEntries()).toEqual([]);
    });

    it('refuses entries that escape the destination', async () => {
        archives.set(
            'https://books.test/index-books-fr.zip',
            buildZip([{ name: 'index/../../evil.txt', data: 'x' }]),
        );

        await expect(bookPacks.installBookPack('fr', () => {})).rejects.toThrow(
            'invalid relative path',
        );
        expect(existsSync(join(dirs.root, 'evil.txt'))).toBe(false);
    });

    it('fails when both sources fail', async () => {
        await expect(bookPacks.installBookPack('fr', () => {})).rejects.toThrow(
            '404 https://github.test',
        );
        expect(booksDirEntries()).toEqual([]);
    });

    it('refuses languages without a text pack and invalid codes', async () => {
        await expect(bookPacks.installBookPack('ar', () => {})).rejects.toThrow(
            'No book text pack',
        );
        await expect(bookPacks.installBookPack('zz', () => {})).rejects.toThrow(
            'No book text pack',
        );
        await expect(bookPacks.installBookPack('../fr', () => {})).rejects.toThrow(
            'Invalid book language',
        );
        await expect(bookPacks.deleteBookPack('../../indexes')).rejects.toThrow(
            'Invalid book language',
        );
        expect(downloadMock).not.toHaveBeenCalled();
    });

    it('joins a second request for the same language', async () => {
        archives.set('https://books.test/index-books-fr.zip', frPackZip);
        const first = bookPacks.installBookPack('fr', () => {});
        const second = bookPacks.installBookPack('fr', () => {});
        expect(second).toBe(first);
        await Promise.all([first, second]);
        expect(downloadMock).toHaveBeenCalledTimes(1);
    });
});

describe('installed packs', () => {
    it('lists packs with their size and forgets deleted ones', async () => {
        archives.set('https://books.test/index-books-fr.zip', frPackZip);
        await bookPacks.installBookPack('fr', () => {});

        const [pack] = bookPacks.getInstalledBookPacks();
        expect(pack.languageCode).toBe('fr');
        expect(pack.sizeOnDisk).toBeGreaterThan(1000);

        await bookPacks.deleteBookPack('fr');
        expect(bookPacks.getInstalledBookPacks()).toEqual([]);
        await expect(tantivy.getBookChapterLines('fr', 1, 2)).rejects.toThrow('not installed');
    });

    it('is never counted as a sermon language', async () => {
        archives.set('https://books.test/index-books-fr.zip', frPackZip);
        await bookPacks.installBookPack('fr', () => {});

        await tantivy.initializeTantivy();

        expect(tantivy.getInstalledLanguages()).toEqual([]);
        expect(tantivy.getLoadedLanguages()).toEqual([]);
        expect(readdirSync(join(dirs.root, 'indexes'))).toEqual([]);
    });
});

describe('pack updates', () => {
    const original = {
        storagePath: 'production/books/v1/index-books-fr.zip',
        fileSize: '11.68 MB',
    };
    const movedPath = 'production/books/v2/index-books-fr.zip';

    function setFrPackage(storagePath: string, fileSize: string): void {
        db.prepare(
            "UPDATE book_package SET storage_path = ?, file_size = ? WHERE file = 'index-books-fr.zip'",
        ).run(storagePath, fileSize);
    }

    function frManifestPath(): string {
        return join(dirs.root, 'books', 'fr', 'pack-manifest.json');
    }

    function readFrManifest(): Record<string, unknown> {
        return JSON.parse(readFileSync(frManifestPath(), 'utf8'));
    }

    beforeEach(() => {
        setFrPackage(original.storagePath, original.fileSize);
        archives.set('https://books.test/index-books-fr.zip', frPackZip);
    });

    afterAll(() => setFrPackage(original.storagePath, original.fileSize));

    it('records what was installed in a manifest next to the index', async () => {
        await bookPacks.installBookPack('fr', () => {});

        expect(readFrManifest()).toMatchObject({
            languageCode: 'fr',
            file: 'index-books-fr.zip',
            fileSize: '11.68 MB',
            storagePath: original.storagePath,
            url: 'https://books.test/index-books-fr.zip',
            booksRevision: 7,
        });
        expect(bookPacks.getInstalledBookPacks().map((pack) => pack.languageCode)).toEqual(['fr']);
        expect(await tantivy.getBookChapterLines('fr', 1, 2)).toHaveLength(4);
    });

    it('says nothing for a pack that is not installed', () => {
        setFrPackage(movedPath, original.fileSize);
        expect(bookPacks.isBookPackUpdateAvailable('fr')).toBe(false);
        expect(bookPacks.isBookPackUpdateAvailable('zz')).toBe(false);
    });

    it('is current right after install', async () => {
        await bookPacks.installBookPack('fr', () => {});
        expect(bookPacks.isBookPackUpdateAvailable('fr')).toBe(false);
    });

    it('flags a pack published under a new storage path', async () => {
        await bookPacks.installBookPack('fr', () => {});
        setFrPackage(movedPath, original.fileSize);
        expect(bookPacks.isBookPackUpdateAvailable('fr')).toBe(true);
    });

    it('flags a pack whose size changed', async () => {
        await bookPacks.installBookPack('fr', () => {});
        setFrPackage(original.storagePath, '11.70 MB');
        expect(bookPacks.isBookPackUpdateAvailable('fr')).toBe(true);
    });

    it('ignores a new catalogue revision alone', async () => {
        await bookPacks.installBookPack('fr', () => {});
        db.prepare('UPDATE books_revision SET number = 8').run();
        try {
            expect(bookPacks.isBookPackUpdateAvailable('fr')).toBe(false);
        } finally {
            db.prepare('UPDATE books_revision SET number = 7').run();
        }
    });

    it('takes a pack without a manifest as current and writes its manifest', async () => {
        await bookPacks.installBookPack('fr', () => {});
        rmSync(frManifestPath());

        expect(bookPacks.isBookPackUpdateAvailable('fr')).toBe(false);
        expect(readFrManifest()).toMatchObject({ storagePath: original.storagePath });

        setFrPackage(movedPath, original.fileSize);
        expect(bookPacks.isBookPackUpdateAvailable('fr')).toBe(true);
    });

    it('treats an unreadable manifest like a missing one', async () => {
        await bookPacks.installBookPack('fr', () => {});
        writeFileSync(frManifestPath(), '{oops');

        expect(bookPacks.isBookPackUpdateAvailable('fr')).toBe(false);
        expect(readFrManifest()).toMatchObject({ fileSize: original.fileSize });
    });

    it('updates an outdated pack in place, releases the reader and clears the flag', async () => {
        await bookPacks.installBookPack('fr', () => {});
        await tantivy.getBookChapterLines('fr', 1, 2);
        setFrPackage(movedPath, '11.70 MB');
        expect(bookPacks.isBookPackUpdateAvailable('fr')).toBe(true);
        archives.set('https://books.test/index-books-fr.zip', frPackV2Zip);

        await bookPacks.installBookPack('fr', () => {});

        expect(bookPacks.isBookPackUpdateAvailable('fr')).toBe(false);
        expect(readFrManifest()).toMatchObject({ storagePath: movedPath, fileSize: '11.70 MB' });
        expect(tantivy.getLoadedBookLanguages()).toEqual([]);
        expect(await tantivy.getBookChapterLines('fr', 1, 2)).toHaveLength(5);
        expect(booksDirEntries()).toEqual(['fr']);
    });

    it('keeps the installed pack when the update download fails', async () => {
        await bookPacks.installBookPack('fr', () => {});
        setFrPackage(movedPath, original.fileSize);
        archives.clear();

        await expect(bookPacks.installBookPack('fr', () => {})).rejects.toThrow('404');

        expect(await tantivy.getBookChapterLines('fr', 1, 2)).toHaveLength(4);
        expect(bookPacks.isBookPackUpdateAvailable('fr')).toBe(true);
        expect(booksDirEntries()).toEqual(['fr']);
    });

    it('keeps the installed pack when the update archive is corrupt', async () => {
        await bookPacks.installBookPack('fr', () => {});
        archives.set('https://books.test/index-books-fr.zip', Buffer.from('broken'));

        await expect(bookPacks.installBookPack('fr', () => {})).rejects.toThrow();

        expect(await tantivy.getBookChapterLines('fr', 1, 2)).toHaveLength(4);
        expect(booksDirEntries()).toEqual(['fr']);
    });

    it('puts the old pack back when the swap fails', async () => {
        await bookPacks.installBookPack('fr', () => {});
        await tantivy.getBookChapterLines('fr', 1, 2);

        await expect(
            bookPacks.swapBookPackDirectory('fr', join(dirs.root, 'books', '.tmp-missing')),
        ).rejects.toThrow();

        expect(booksDirEntries()).toEqual(['fr']);
        expect(readFrManifest()).toMatchObject({ storagePath: original.storagePath });
        expect(await tantivy.getBookChapterLines('fr', 1, 2)).toHaveLength(4);
    });
});
