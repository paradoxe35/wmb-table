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
} from '../../../../../helpers/books-fixture';
import { addFixturePdfLayer } from '../../../../../helpers/pdf-layer-fixture';

const { dirs } = vi.hoisted(() => ({ dirs: { root: '' } }));

vi.mock('node:worker_threads', async () => ({
    Worker: (await import('../../../../../helpers/fake-tantivy-worker')).FakeTantivyWorker,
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
    getSermonById: (id: string) => (id === '63-0901E' ? { id } : null),
}));

const tantivy = await import('@main/services/tantivy.service');
const { buildBookTools, excerptAroundMatch } = await import('@main/services/ai/tools/book.tools');
const { isWriteTool } = await import('@main/services/ai/tools/tool-access');

let temp: ReturnType<typeof createTempDir>;
let db: Database.Database;

beforeAll(async () => {
    temp = createTempDir('wmb-book-tools-');
    dirs.root = temp.path;
    mkdirSync(join(temp.path, 'indexes'), { recursive: true });
    writeBookIndex(join(temp.path, 'books', 'en'), 'en', 'english', EN_BOOK_LINES);
    writeBookIndex(join(temp.path, 'books', 'fr'), 'fr', 'french', FR_BOOK_LINES);
    db = createBooksFixtureDb();
    addFixturePdfLayer(db);
    _setBooksDbForTesting(db);
    await tantivy.initializeTantivy();
});

afterAll(async () => {
    await tantivy.terminateWorker();
    _setBooksDbForTesting(null);
    db.close();
    temp.cleanup();
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Output = any;

async function run(contentLanguage: string, name: string, input: unknown): Promise<Output> {
    const tool = buildBookTools(contentLanguage)[name];
    const parsed = tool.inputSchema.parse(input);
    return tool.execute(parsed);
}

describe('book tools', () => {
    it('are all read tools', () => {
        for (const name of Object.keys(buildBookTools('fr'))) {
            expect(isWriteTool(name)).toBe(false);
        }
        expect(Object.keys(buildBookTools('fr')).sort()).toEqual([
            'getBookChapters',
            'getBookContent',
            'getBooks',
            'searchBooks',
        ]);
    });

    describe('excerptAroundMatch', () => {
        const words = (from: number, to: number) =>
            Array.from({ length: to - from }, (_, index) => `mot${from + index}`).join(' ');

        it('keeps a short line whole', () => {
            expect(excerptAroundMatch('Le Saint-Esprit révèle.', [{ start: 3, end: 15 }])).toBe(
                'Le Saint-Esprit révèle.',
            );
        });

        it('cuts a long line around the first match on word boundaries', () => {
            const text = `${words(0, 100)} Saint-Esprit ${words(100, 200)}`;
            const start = text.indexOf('Saint-Esprit');
            const excerpt = excerptAroundMatch(text, [{ start, end: start + 12 }]);

            expect(excerpt).toContain('Saint-Esprit');
            expect(excerpt.startsWith('…mot')).toBe(true);
            expect(excerpt.endsWith('…')).toBe(true);
            expect(excerpt.length).toBeLessThanOrEqual(302);
            expect(text).toContain(excerpt.slice(1, -1));
        });

        it('keeps the start or the end when the match is near it', () => {
            const text = words(0, 200);
            expect(excerptAroundMatch(text, [{ start: 0, end: 4 }]).startsWith('mot0 ')).toBe(true);
            const end = excerptAroundMatch(text, [{ start: text.length - 6, end: text.length }]);
            expect(end.endsWith('mot199')).toBe(true);
            expect(end.startsWith('…')).toBe(true);
        });
    });

    describe('getBooks', () => {
        it('lists both books in French from the content language', async () => {
            const result = await run('fr', 'getBooks', {});
            expect(result).toEqual({
                languageCode: 'fr',
                books: [
                    {
                        bookId: 1,
                        title: 'Exposé Des Sept Âges De L’Église',
                        languageCode: 'fr',
                        isFallback: false,
                        chapterName: 'Chapitre',
                        chapterCount: expect.any(Number),
                        textInstalled: true,
                    },
                    expect.objectContaining({
                        bookId: 2,
                        languageCode: 'fr',
                        isFallback: false,
                        textInstalled: true,
                    }),
                ],
            });
        });

        it('lists both books in English when asked', async () => {
            const result = await run('fr', 'getBooks', { languageCode: 'en' });
            expect(result.books.map((book: Output) => [book.title, book.languageCode])).toEqual([
                ['An Exposition Of The Seven Church Ages', 'en'],
                ['Spiritual Building Stones', 'en'],
            ]);
        });

        it('falls back to English per book and reports a missing pack', async () => {
            const result = await run('af', 'getBooks', {});
            expect(
                result.books.map((book: Output) => [
                    book.bookId,
                    book.languageCode,
                    book.isFallback,
                    book.textInstalled,
                ]),
            ).toEqual([
                [1, 'af', false, false],
                [2, 'en', true, true],
            ]);
        });

        it('refuses a language that has no books', async () => {
            const result = await run('fr', 'getBooks', { languageCode: 'zz' });
            expect(result.error).toContain('"zz" has no books');
        });
    });

    describe('getBookChapters', () => {
        it('returns chapters with labels, titles and sections', async () => {
            const result = await run('fr', 'getBookChapters', { bookId: 1 });
            expect(result).toMatchObject({
                bookId: 1,
                languageCode: 'fr',
                isFallback: false,
                textInstalled: true,
                chapters: [
                    { chapter: 0, label: '', title: 'Introduction', sections: [] },
                    {
                        chapter: 2,
                        label: '2',
                        title: 'La Vision De Patmos',
                        startPage: '41',
                        endPage: '42',
                        sections: [
                            { lineKey: 1, title: 'Apocalypse 1.9-20' },
                            { lineKey: 3, title: 'Dans L’Esprit Au Jour Du Seigneur' },
                        ],
                    },
                ],
            });
        });

        it('uses English for a book the language has no text for', async () => {
            const result = await run('af', 'getBookChapters', { bookId: 2 });
            expect(result).toMatchObject({ languageCode: 'en', isFallback: true });
            expect(result.chapters[0]).toMatchObject({ chapter: 0, label: '1' });
        });

        it.each([4, 99])('refuses book %i', async (bookId) => {
            const result = await run('en', 'getBookChapters', { bookId });
            expect(result.error).toContain(`Book ${bookId} not found`);
        });
    });

    describe('searchBooks', () => {
        it('returns chapter-grouped plain-text matches with book links', async () => {
            const result = await run('en', 'searchBooks', { query: 'token', mode: 'all' });
            expect(result).toMatchObject({
                query: 'token',
                mode: 'all',
                totalChapters: 1,
                returned: 1,
                hasMore: false,
                missingPackLanguages: [],
            });
            expect(result.missingPackNotice).toBeUndefined();
            expect(result.results).toEqual([
                {
                    bookId: 2,
                    bookTitle: 'Spiritual Building Stones',
                    languageCode: 'en',
                    chapter: 0,
                    chapterLabel: '1',
                    chapterName: 'Stone 1',
                    chapterTitle: expect.any(String),
                    matches: [
                        {
                            lineKey: 2,
                            citation: 'Spiritual Building Stone No. 1, [1]',
                            snippet:
                                'Love, joy, peace... (Gal. 5:22-23). [Desperation - 63-0901E] The token is the revelation.',
                            wmbUrl: 'wmb://book/2/en/0/2',
                        },
                    ],
                    totalMatches: 1,
                },
            ]);
        });

        it('keeps section titles on matches', async () => {
            const result = await run('en', 'searchBooks', { query: 'Lord’s day' });
            const [hit] = result.results;
            expect(hit.matches.map((match: Output) => [match.lineKey, match.citation])).toEqual([
                [3, 'An Exposition Of The Seven Church Ages, p. 11'],
                [4, 'An Exposition Of The Seven Church Ages, pp. 11–12'],
            ]);
            expect(hit.matches[1]).toMatchObject({
                sectionTitle: 'The Lord’s Day',
                snippet: 'John was in the Spirit on the Lord’s day and heard the revelation.',
                wmbUrl: 'wmb://book/1/en/1/4',
            });
        });

        it('searches French with accents and hyphens', async () => {
            const accents = await run('fr', 'searchBooks', { query: 'église', mode: 'all' });
            expect(
                accents.results.map((hit: Output) => `${hit.bookId}:${hit.chapter}`).sort(),
            ).toEqual(['1:2', '2:1']);

            const hyphen = await run('fr', 'searchBooks', { query: 'Saint-Esprit' });
            expect(hyphen.results).toHaveLength(1);
            expect(hyphen.results[0].matches[0]).toMatchObject({
                lineKey: 4,
                citation: 'Exposé Des Sept Âges De L’Église, ¶ 88 (pp. 41–42)',
                wmbUrl: 'wmb://book/1/fr/2/4',
            });
            expect(hyphen.results[0].matches[0].snippet).toContain('[50 kilomètres—N.D.T.]');
        });

        it('pages with a cursor until every chapter is returned', async () => {
            const seen: string[] = [];
            let response = await run('en', 'searchBooks', {
                query: 'revelation',
                mode: 'all',
                limit: 1,
            });
            for (let page = 0; page < 5; page++) {
                expect(response.returned).toBe(1);
                expect(response.totalChapters).toBe(3);
                seen.push(`${response.results[0].bookId}:${response.results[0].chapter}`);
                if (!response.hasMore) break;
                response = await run('en', 'searchBooks', { cursor: response.nextCursor });
            }
            expect(response.hasMore).toBe(false);
            expect(response.nextCursor).toBeUndefined();
            expect(seen.sort()).toEqual(['1:0', '1:1', '2:0']);
        });

        it('refuses a cursor used with a different query', async () => {
            const first = await run('en', 'searchBooks', {
                query: 'revelation',
                mode: 'all',
                limit: 1,
            });
            const result = await run('en', 'searchBooks', {
                query: 'token',
                cursor: first.nextCursor,
            });
            expect(result.error).toContain('query does not match');
            expect(await run('en', 'searchBooks', { cursor: 'not-a-cursor' })).toEqual({
                error: 'Invalid pagination cursor.',
            });
        });

        it('caps the limit at 20', () => {
            const schema = buildBookTools('en').searchBooks.inputSchema;
            expect(schema.safeParse({ query: 'revelation', limit: 20 }).success).toBe(true);
            expect(schema.safeParse({ query: 'revelation', limit: 21 }).success).toBe(false);
            expect(schema.safeParse({ query: 'revelation', limit: 0 }).success).toBe(false);
        });

        it('refuses an empty query', async () => {
            const schema = buildBookTools('en').searchBooks.inputSchema;
            expect(schema.safeParse({}).success).toBe(false);
            expect(schema.safeParse({ query: '' }).success).toBe(false);
            expect((await run('en', 'searchBooks', { query: '   ' })).error).toContain(
                'query of at least 2 characters',
            );
            expect((await run('en', 'searchBooks', { query: 'a b', mode: 'any' })).error).toContain(
                'no searchable word',
            );
        });

        it('returns no results for a word that is not in the books', async () => {
            const result = await run('en', 'searchBooks', { query: 'xylophone' });
            expect(result).toMatchObject({ results: [], totalChapters: 0, hasMore: false });
        });

        it('reports languages whose text is not downloaded and searches the others', async () => {
            const result = await run('af', 'searchBooks', { query: 'revelation', mode: 'all' });
            expect(result.missingPackLanguages).toEqual(['af']);
            expect(result.missingPackNotice).toContain('"af" is not downloaded');
            expect(result.missingPackNotice).toContain('Livres');
            expect(result.results.map((hit: Output) => [hit.bookId, hit.languageCode])).toEqual([
                [2, 'en'],
            ]);
        });

        it('refuses a language that has no books', async () => {
            const result = await run('en', 'searchBooks', {
                query: 'revelation',
                languageCode: 'zz',
            });
            expect(result.error).toContain('"zz" has no books');
        });
    });

    describe('getBookContent', () => {
        it('reads a chapter in the printed order, with its pages and line links', async () => {
            const result = await run('en', 'getBookContent', { bookId: 1, chapter: 1 });
            expect(result).toMatchObject({
                bookId: 1,
                bookTitle: 'An Exposition Of The Seven Church Ages',
                languageCode: 'en',
                isFallback: false,
                chapter: 1,
                chapterLabel: '1',
                chapterName: 'Chapter 1',
                chapterTitle: 'The Revelation Of Jesus Christ',
                startPage: '11',
                endPage: '12',
                totalLines: 4,
                startLine: 1,
                hasMore: false,
            });
            expect(
                result.lines.map((line: Output) => [line.lineKey, line.kind, line.content]),
            ).toEqual([
                [1, 'heading', '[p. 11] Revelation 1:1-20'],
                [3, 'heading', 'The Lord’s Day'],
                [2, 'text', 'The revelation of Jesus Christ, which God gave unto Him.'],
                [
                    4,
                    'text',
                    'John was in the Spirit on the Lord’s day and [p. 12]heard the revelation.',
                ],
            ]);
            expect(result.lines.map((line: Output) => line.citation)).toEqual([
                'An Exposition Of The Seven Church Ages, p. 11',
                'An Exposition Of The Seven Church Ages, p. 11',
                'An Exposition Of The Seven Church Ages, p. 11',
                'An Exposition Of The Seven Church Ages, pp. 11–12',
            ]);
            expect(result.lines[3].wmbUrl).toBe('wmb://book/1/en/1/4');
            expect(JSON.stringify(result)).not.toMatch(/lineNumber|§/);
        });

        it('keeps Scripture references and sermon citations readable', async () => {
            const result = await run('en', 'getBookContent', { bookId: 2, chapter: 0 });
            expect(result.chapterName).toBe('Stone 1');
            expect(result.lines.map((line: Output) => [line.kind, line.content])).toEqual([
                [
                    'epigraph',
                    'Exodus 12:13, “...and when I see the blood, I will pass over you...”[^2]',
                ],
                [
                    'text',
                    'Love, joy, peace... (Gal. 5:22-23). [Desperation - 63-0901E][^1] The token is the revelation.',
                ],
            ]);
            expect(result.lines.map((line: Output) => line.citation)).toEqual([
                'Spiritual Building Stone No. 1, [2] “The Token” (64-0208), par. E-14',
                'Spiritual Building Stone No. 1, [1] “Desperation” (63-0901E), par. 9-25',
            ]);
            expect(result.references).toEqual([
                { n: 1, title: 'Desperation', date: '63-0901E', location: 'par. 9-25' },
                { n: 2, title: 'The Token', date: '64-02-08', location: 'par. E-14' },
            ]);
        });

        it('pages by line key in the printed order', async () => {
            const first = await run('en', 'getBookContent', {
                bookId: 1,
                chapter: 1,
                startLine: 3,
                maxLines: 2,
            });
            expect(first.lines.map((line: Output) => line.lineKey)).toEqual([3, 2]);
            expect(first).toMatchObject({ startLine: 3, hasMore: true, nextStartLine: 4 });

            const next = await run('en', 'getBookContent', {
                bookId: 1,
                chapter: 1,
                startLine: first.nextStartLine,
                maxLines: 2,
            });
            expect(next.lines.map((line: Output) => line.lineKey)).toEqual([4]);
            expect(next).toMatchObject({ hasMore: false, nextStartLine: undefined });

            const past = await run('en', 'getBookContent', { bookId: 1, chapter: 1, startLine: 9 });
            expect(past).toMatchObject({ lines: [], hasMore: false, startLine: 9 });
        });

        it('caps maxLines at 50', () => {
            const schema = buildBookTools('en').getBookContent.inputSchema;
            expect(schema.safeParse({ bookId: 1, chapter: 1, maxLines: 50 }).success).toBe(true);
            expect(schema.safeParse({ bookId: 1, chapter: 1, maxLines: 51 }).success).toBe(false);
        });

        it('reads French with its chapter name', async () => {
            const result = await run('fr', 'getBookContent', { bookId: 1, chapter: 2 });
            expect(result).toMatchObject({ languageCode: 'fr', chapterName: 'Chapitre 2' });
            expect(result.lines[3].content).toBe(
                'Le Saint-Esprit révèle l’Église, à 30 milles [50 kilomètres—N.D.T.] [p. 42]des côtes.',
            );
        });

        it('gives the AI apostrophes where the source typed acute accents', async () => {
            const content = await run('fr', 'getBookContent', { bookId: 2, chapter: 1 });
            expect(content.lines[1].content).toBe(
                'Que sont ces Nicolaïtes? C’est ce qui s’est passé à Pergame.',
            );
            const search = await run('fr', 'searchBooks', { query: 'nicolaïsme' });
            expect(search.results[0].matches[0].snippet).toBe(
                'Que sont ces Nicolaïtes? C’est ce qui s’est passé à Pergame.',
            );
        });

        it('uses the unnumbered chapter title as its name', async () => {
            const result = await run('en', 'getBookContent', { bookId: 1, chapter: 0 });
            expect(result).toMatchObject({ chapterLabel: '', chapterName: 'Introduction' });
        });

        it('falls back to English for a book the language has no text for', async () => {
            const result = await run('fr', 'getBookContent', {
                bookId: 2,
                chapter: 0,
                languageCode: 'af',
            });
            expect(result).toMatchObject({ languageCode: 'en', isFallback: true });
            expect(result.lines[0].wmbUrl).toBe('wmb://book/2/en/0/1');
        });

        it('says when the text is not downloaded', async () => {
            const result = await run('af', 'getBookContent', { bookId: 1, chapter: 0 });
            expect(result).toMatchObject({ packMissing: true, languageCode: 'af' });
            expect(result.error).toContain('not downloaded');
            expect(result.error).toContain('Livres');
        });

        it('refuses an unknown chapter or book', async () => {
            expect((await run('en', 'getBookContent', { bookId: 1, chapter: 7 })).error).toContain(
                'Chapter 7 not found',
            );
            expect((await run('en', 'getBookContent', { bookId: 3, chapter: 0 })).error).toContain(
                'Book 3 not found',
            );
            const schema = buildBookTools('en').getBookContent.inputSchema;
            expect(schema.safeParse({ bookId: 1, chapter: -1 }).success).toBe(false);
            expect(schema.safeParse({ bookId: '1', chapter: 0 }).success).toBe(false);
        });

        it('refuses a language that has no books', async () => {
            const result = await run('en', 'getBookContent', {
                bookId: 1,
                chapter: 1,
                languageCode: 'zz',
            });
            expect(result.error).toContain('"zz" has no books');
        });
    });
});
