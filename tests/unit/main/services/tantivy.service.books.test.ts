import { cpSync, existsSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type Database from 'better-sqlite3';
import { _setBooksDbForTesting } from '@main/database/books-db';
import {
    EN_BOOK_LINES,
    FR_BOOK_LINES,
    createBooksFixtureDb,
    createTempDir,
    writeBookIndex,
} from '../../../helpers/books-fixture';

const { dirs } = vi.hoisted(() => ({ dirs: { root: '' } }));

vi.mock('node:worker_threads', async () => ({
    Worker: (await import('../../../helpers/fake-tantivy-worker')).FakeTantivyWorker,
    parentPort: null,
}));
vi.mock('electron', () => ({ app: { isPackaged: false } }));
vi.mock('electron-log', () => ({ default: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock('@main/lib/app-paths', () => ({
    getIndexesDir: () => `${dirs.root}/indexes`,
    getBooksDir: () => `${dirs.root}/books`,
}));
vi.mock('@main/database/repositories/reference.repository', () => ({
    getAllLanguages: () => [{ code: 'en', title: 'English' }],
    getLanguageByCode: (code: string) => (code === 'en' ? { code, title: 'English' } : null),
}));

const tantivy = await import('@main/services/tantivy.service');

const REAL_EN_PACK = resolve(__dirname, '../../../../../../../tmp/books-packs/en/index');

let temp: ReturnType<typeof createTempDir>;
let db: Database.Database;

beforeAll(() => {
    temp = createTempDir('wmb-book-index-');
    dirs.root = temp.path;
    mkdirSync(join(temp.path, 'indexes'), { recursive: true });
    writeBookIndex(join(temp.path, 'books', 'en'), 'en', 'english', EN_BOOK_LINES);
    writeBookIndex(join(temp.path, 'books', 'fr'), 'fr', 'french', FR_BOOK_LINES);
    // Any Tantivy index will do as the "sermon" index: only residency is checked with it.
    writeBookIndex(join(temp.path, 'indexes', 'en'), 'en', 'english', EN_BOOK_LINES);
    db = createBooksFixtureDb();
    _setBooksDbForTesting(db);
});

afterAll(async () => {
    await tantivy.terminateWorker();
    _setBooksDbForTesting(null);
    db.close();
    temp.cleanup();
});

beforeEach(async () => {
    await tantivy.initializeTantivy();
});

describe('tantivy.service book reads', () => {
    it('scans a chapter in line order and only for the asked book', async () => {
        const lines = await tantivy.getBookChapterLines('en', 1, 1);
        expect(lines.map((line) => line.lineIndex)).toEqual([1, 2, 3, 4]);
        expect(lines[0]).toEqual({ lineIndex: 1, contentKind: 1, content: '^Revelation 1:1-20^' });
    });

    it('returns no lines for an unknown chapter', async () => {
        expect(await tantivy.getBookChapterLines('en', 1, 42)).toEqual([]);
    });

    it('groups hits by chapter and leaves out books outside the filter', async () => {
        const hits = await tantivy.searchBookChapters('en', 'revelation', 'all', [1, 2]);
        expect(hits.map((hit) => `${hit.bookId}:${hit.chapter}`).sort()).toEqual([
            '1:0',
            '1:1',
            '2:0',
        ]);
        expect(hits.find((hit) => hit.chapter === 1 && hit.bookId === 1)?.hitCount).toBe(3);
        expect(hits.every((hit) => hit.bookId !== 4)).toBe(true);
        expect([...hits].sort((a, b) => b.score - a.score)).toEqual(hits);
    });

    it('returns nothing for an empty query or an empty book filter', async () => {
        expect(await tantivy.searchBookChapters('en', '   ', 'all', [1, 2])).toEqual([]);
        expect(await tantivy.searchBookChapters('en', 'revelation', 'all', [])).toEqual([]);
    });

    it('finds French words with accents and apostrophes', async () => {
        const hits = await tantivy.searchBookChapters('fr', 'église', 'all', [1, 2]);
        expect(hits.map((hit) => `${hit.bookId}:${hit.chapter}`).sort()).toEqual(['1:2', '2:1']);

        const matches = await tantivy.getBookChapterMatches('fr', 'église', 'all', 1, 2);
        expect(matches).toHaveLength(1);
        const [line] = matches;
        expect(line.lineIndex).toBe(4);
        expect(line.highlights.map((range) => line.content.slice(range.start, range.end))).toEqual([
            'Église',
        ]);
    });

    it('matches an exact phrase across an apostrophe', async () => {
        const hits = await tantivy.searchBookChapters('fr', 'l’île appelée', 'exact', [1]);
        expect(hits.map((hit) => hit.chapter)).toEqual([2]);
    });

    it('fails clearly when the pack is not installed', async () => {
        await expect(tantivy.getBookChapterLines('de', 1, 1)).rejects.toThrow(
            'Book pack "de" is not installed',
        );
        expect(tantivy.isBookIndexInstalled('de')).toBe(false);
        expect(tantivy.isBookIndexInstalled('fr')).toBe(true);
    });

    it('keeps the book budget apart from the sermon budget', async () => {
        await tantivy.openIndex('en');
        expect(tantivy.getLoadedLanguages()).toEqual(['en']);

        await tantivy.getBookChapterLines('fr', 1, 2);
        expect(tantivy.getLoadedLanguages()).toEqual(['en']);
        expect(tantivy.getLoadedBookLanguages()).toEqual(['fr']);

        await tantivy.getBookChapterLines('en', 1, 1);
        expect(tantivy.getLoadedBookLanguages()).toEqual(['en']);
        expect(tantivy.getLoadedLanguages()).toEqual(['en']);
    });

    it('reads books again after the worker restarts, as deleting a sermon pack does', async () => {
        await tantivy.getBookChapterLines('fr', 1, 2);
        await tantivy.closeAllIndexes();
        await tantivy.initializeTantivy();
        expect(tantivy.getLoadedBookLanguages()).toEqual([]);

        const lines = await tantivy.getBookChapterLines('fr', 1, 2);
        expect(lines).toHaveLength(4);
        expect(tantivy.getLoadedBookLanguages()).toEqual(['fr']);
    });

    it('unloads a book index on request', async () => {
        await tantivy.getBookChapterLines('fr', 1, 2);
        await tantivy.closeBookIndex('fr');
        expect(tantivy.getLoadedBookLanguages()).toEqual([]);
    });
});

describe.skipIf(!existsSync(REAL_EN_PACK))('tantivy.service with the real English pack', () => {
    beforeAll(() => {
        cpSync(REAL_EN_PACK, join(temp.path, 'books', 'en'), { recursive: true, force: true });
    });

    it('reads Church Ages chapter 2 in order with its heading lines', async () => {
        const lines = await tantivy.getBookChapterLines('en', 1, 2);
        expect(lines.length).toBeGreaterThan(50);
        expect(lines.map((line) => line.lineIndex)).toEqual(lines.map((_, index) => index + 1));
        expect(lines[0]).toMatchObject({ contentKind: 1, content: '^Revelation 1:9-20^' });
    });

    it('never returns books 4, 6 or 7 from the shared pack', async () => {
        const hits = await tantivy.searchBookChapters('en', 'God', 'all', [1, 2]);
        expect(hits.length).toBeGreaterThan(100);
        expect(new Set(hits.map((hit) => hit.bookId))).toEqual(new Set([1, 2]));
    });
});
