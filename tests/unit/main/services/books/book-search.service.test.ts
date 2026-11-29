import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type Database from 'better-sqlite3';
import { _setBooksDbForTesting } from '@main/database/books-db';
import {
    EN_BOOK_LINES,
    FR_BOOK_LINES,
    createBooksFixtureDb,
    createTempDir,
    writeBookIndex,
} from '../../../../helpers/books-fixture';

const { dirs } = vi.hoisted(() => ({ dirs: { root: '' } }));

vi.mock('node:worker_threads', async () => ({
    Worker: (await import('../../../../helpers/fake-tantivy-worker')).FakeTantivyWorker,
    parentPort: null,
}));
vi.mock('electron', () => ({ app: { isPackaged: false } }));
vi.mock('electron-log', () => ({ default: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock('@main/lib/app-paths', () => ({
    getIndexesDir: () => `${dirs.root}/indexes`,
    getBooksDir: () => `${dirs.root}/books`,
}));
vi.mock('@main/database/repositories/reference.repository', () => ({
    getAllLanguages: () => [],
    getLanguageByCode: () => null,
}));

const tantivy = await import('@main/services/tantivy.service');
const { searchBooks } = await import('@main/services/books/book-search.service');

let temp: ReturnType<typeof createTempDir>;
let db: Database.Database;

beforeAll(async () => {
    temp = createTempDir('wmb-book-search-');
    dirs.root = temp.path;
    mkdirSync(join(temp.path, 'indexes'), { recursive: true });
    writeBookIndex(join(temp.path, 'books', 'en'), 'en', 'english', EN_BOOK_LINES);
    writeBookIndex(join(temp.path, 'books', 'fr'), 'fr', 'french', FR_BOOK_LINES);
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

describe('searchBooks', () => {
    it('returns chapters with titles, sections and plain-text highlights', async () => {
        const result = await searchBooks({
            libraryLang: 'en',
            query: 'revelation',
            page: 1,
            mode: 'all',
        });

        expect(result.total).toBe(3);
        expect(result.missingPackLanguages).toEqual([]);
        expect(result.hits.every((hit) => hit.bookId === 1 || hit.bookId === 2)).toBe(true);

        const chapterOne = result.hits.find((hit) => hit.bookId === 1 && hit.chapter === 1)!;
        expect(chapterOne).toMatchObject({
            bookTitle: 'An Exposition Of The Seven Church Ages',
            languageCode: 'en',
            chapterLabel: '1',
            chapterTitle: 'The Revelation Of Jesus Christ',
            sectionTitle: 'Revelation 1:1-20',
            hitCount: 3,
        });
        expect(
            chapterOne.lines.map((line) => [line.lineIndex, line.kind, line.sectionTitle]),
        ).toEqual([
            [1, 'heading', 'Revelation 1:1-20'],
            [2, 'text', 'Revelation 1:1-20'],
            [4, 'text', 'The Lord’s Day'],
        ]);
        const heading = chapterOne.lines[0];
        expect(heading.snippet).toBe('Revelation 1:1-20');
        expect(heading.highlights).toEqual([{ start: 0, end: 10 }]);
    });

    it('computes highlights on text with markup and citations stripped', async () => {
        const result = await searchBooks({
            libraryLang: 'en',
            query: 'token',
            page: 1,
            mode: 'all',
        });
        const [hit] = result.hits;
        const [line] = hit.lines;
        expect(line.snippet).toBe(
            'Love, joy, peace... (Gal. 5:22-23). [Desperation - 63-0901E] The token is the revelation.',
        );
        expect(line.highlights.map((range) => line.snippet.slice(range.start, range.end))).toEqual([
            'token',
        ]);
    });

    it('searches French with accents and keeps translator notes in the snippet', async () => {
        const result = await searchBooks({
            libraryLang: 'fr',
            query: 'église',
            page: 1,
            mode: 'all',
        });
        expect(result.hits.map((hit) => `${hit.bookId}:${hit.chapter}`).sort()).toEqual([
            '1:2',
            '2:1',
        ]);
        const patmos = result.hits.find((hit) => hit.bookId === 1)!;
        const [line] = patmos.lines;
        expect(line.sectionTitle).toBe('Dans L’Esprit Au Jour Du Seigneur');
        expect(line.snippet).toContain('[50 kilomètres—N.D.T.]');
        expect(line.highlights.map((range) => line.snippet.slice(range.start, range.end))).toEqual([
            'Église',
        ]);
        const stones = result.hits.find((hit) => hit.bookId === 2)!;
        expect(
            stones.lines[0].highlights.map((range) =>
                stones.lines[0].snippet.slice(range.start, range.end),
            ),
        ).toEqual(['Église']);
    });

    it('marks words that match only through the typo-tolerant query', async () => {
        const result = await searchBooks({
            libraryLang: 'fr',
            query: 'nicolaïsme',
            page: 1,
            mode: 'all',
        });
        const [hit] = result.hits;
        expect(hit).toMatchObject({ bookId: 2, chapter: 1 });
        const [line] = hit.lines;
        expect(line.lineIndex).toBe(2);
        expect(line.highlights.map((range) => line.snippet.slice(range.start, range.end))).toEqual([
            'Nicolaïtes',
        ]);
    });

    it('marks a typo match in "any" mode next to an exact word', async () => {
        const result = await searchBooks({
            libraryLang: 'fr',
            query: 'pergame nicolaïsme',
            page: 1,
            mode: 'any',
        });
        const line = result.hits[0].lines.find((candidate) => candidate.lineIndex === 2)!;
        expect(line.highlights.map((range) => line.snippet.slice(range.start, range.end))).toEqual([
            'Nicolaïtes',
            'Pergame',
        ]);
    });

    it('normalises acute apostrophes in snippets and keeps highlights on the words', async () => {
        const result = await searchBooks({
            libraryLang: 'fr',
            query: 'passé',
            page: 1,
            mode: 'all',
        });
        const [line] = result.hits[0].lines;
        expect(line.snippet).toBe('Que sont ces Nicolaïtes? C’est ce qui s’est passé à Pergame.');
        expect(line.highlights.map((range) => line.snippet.slice(range.start, range.end))).toEqual([
            'passé',
        ]);
    });

    it('title-cases heading snippets like the chapter view', async () => {
        const result = await searchBooks({
            libraryLang: 'fr',
            query: 'seigneur',
            page: 1,
            mode: 'all',
        });
        const heading = result.hits[0].lines.find((line) => line.kind === 'heading')!;
        expect(heading.snippet).toBe('Dans L’Esprit Au Jour Du Seigneur');
        expect(
            heading.highlights.map((range) => heading.snippet.slice(range.start, range.end)),
        ).toEqual(['Seigneur']);
    });

    it('searches each book in its own language and reports missing packs', async () => {
        const result = await searchBooks({
            libraryLang: 'af',
            query: 'token',
            page: 1,
            mode: 'all',
        });
        expect(result.missingPackLanguages).toEqual(['af']);
        expect(result.hits.map((hit) => [hit.bookId, hit.languageCode])).toEqual([[2, 'en']]);
    });

    it('returns an empty result for an empty or blank query', async () => {
        for (const query of ['', '   ']) {
            const result = await searchBooks({ libraryLang: 'fr', query, page: 1, mode: 'all' });
            expect(result).toEqual({
                hits: [],
                total: 0,
                page: 1,
                query,
                mode: 'all',
                missingPackLanguages: [],
            });
        }
    });

    it('pages chapters in memory', async () => {
        const first = await searchBooks({
            libraryLang: 'en',
            query: 'revelation',
            page: 1,
            mode: 'all',
            pageSize: 2,
        });
        const second = await searchBooks({
            libraryLang: 'en',
            query: 'revelation',
            page: 2,
            mode: 'all',
            pageSize: 2,
        });
        const third = await searchBooks({
            libraryLang: 'en',
            query: 'revelation',
            page: 3,
            mode: 'all',
            pageSize: 2,
        });
        expect(first.hits).toHaveLength(2);
        expect(second.hits).toHaveLength(1);
        expect(third.hits).toHaveLength(0);
        expect(
            new Set([...first.hits, ...second.hits].map((hit) => `${hit.bookId}:${hit.chapter}`))
                .size,
        ).toBe(3);
        expect(first.total).toBe(3);
    });

    it('treats a bad page number as the first page', async () => {
        const result = await searchBooks({
            libraryLang: 'en',
            query: 'revelation',
            page: 0,
            mode: 'all',
        });
        expect(result.page).toBe(1);
        expect(result.hits).toHaveLength(3);
    });

    it('finds nothing for a word that is not in the books', async () => {
        const result = await searchBooks({
            libraryLang: 'fr',
            query: 'zzzqqq',
            page: 1,
            mode: 'any',
        });
        expect(result.hits).toEqual([]);
        expect(result.total).toBe(0);
    });
});
