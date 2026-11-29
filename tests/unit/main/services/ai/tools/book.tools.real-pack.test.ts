import { cpSync, existsSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import Database from 'better-sqlite3';
import { _setBooksDbForTesting } from '@main/database/books-db';
import { createTempDir, REAL_BOOK_PACKS_DIR } from '../../../../../helpers/books-fixture';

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
}));

const CATALOGUE = resolve(__dirname, '../../../../../../resources/database/books.sqlite');
const hasPacks = ['en', 'fr'].every((lang) => existsSync(join(REAL_BOOK_PACKS_DIR, lang, 'index')));

const tantivy = await import('@main/services/tantivy.service');
const { buildBookTools } = await import('@main/services/ai/tools/book.tools');

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Output = any;

let temp: ReturnType<typeof createTempDir>;
let db: Database.Database;

async function run(contentLanguage: string, name: string, input: unknown): Promise<Output> {
    const tool = buildBookTools(contentLanguage)[name];
    return tool.execute(tool.inputSchema.parse(input));
}

describe.skipIf(!hasPacks)('book tools on the real catalogue and packs', () => {
    beforeAll(async () => {
        temp = createTempDir('wmb-book-tools-real-');
        dirs.root = temp.path;
        mkdirSync(join(temp.path, 'indexes'), { recursive: true });
        for (const lang of ['en', 'fr']) {
            cpSync(join(REAL_BOOK_PACKS_DIR, lang, 'index'), join(temp.path, 'books', lang), {
                recursive: true,
                filter: (source) => !source.includes('.tantivy-'),
            });
        }
        db = new Database(CATALOGUE, { readonly: true });
        _setBooksDbForTesting(db);
        await tantivy.initializeTantivy();
    });

    afterAll(async () => {
        await tantivy.terminateWorker();
        _setBooksDbForTesting(null);
        db?.close();
        temp?.cleanup();
    });

    it('lists 221 English and 174 French stones', async () => {
        const en = await run('en', 'getBookChapters', { bookId: 2 });
        const fr = await run('fr', 'getBookChapters', { bookId: 2 });
        expect(en.chapters).toHaveLength(221);
        expect(fr.chapters).toHaveLength(174);
        expect(JSON.stringify(en).length).toBeLessThan(20_000);
        expect(en.chapters.some((chapter) => 'startPage' in chapter)).toBe(false);
    });

    it('gives the printed start page of each Church Ages chapter', async () => {
        const en = await run('en', 'getBookChapters', { bookId: 1 });
        expect(en.chapters[1]).toMatchObject({ startPage: '11', endPage: '42' });
    });

    it('finds a French phrase and reads the line it points to', async () => {
        const search = await run('fr', 'searchBooks', { query: 'Saint-Esprit', limit: 3 });
        expect(search.totalChapters).toBeGreaterThan(3);
        expect(search.hasMore).toBe(true);
        const [hit] = search.results;
        const [match] = hit.matches;
        expect(match.snippet.toLowerCase()).toContain('saint-esprit');

        const read = await run('fr', 'getBookContent', {
            bookId: hit.bookId,
            chapter: hit.chapter,
            startLine: match.lineKey,
            maxLines: 1,
        });
        expect(read.lines[0]).toMatchObject({
            lineKey: match.lineKey,
            wmbUrl: match.wmbUrl,
        });
        expect(read.lines[0].content).toContain(match.snippet.replace(/^…|…$/g, ''));
        // Footnote marks like [^3] are meant for the model; raw ^…^ and ~[…]~ markup is not.
        expect(read.lines[0].content.replace(/\[\^\d+\]/g, '')).not.toMatch(/[\^~]/);
    });

    it('keeps a search page and a chapter page small enough for the model', async () => {
        const search = await run('en', 'searchBooks', { query: 'Holy Ghost' });
        const snippets = search.results.flatMap((hit: Output) =>
            hit.matches.map((match: Output) => match.snippet),
        );
        expect(search.returned).toBe(5);
        expect(Math.max(...snippets.map((snippet: string) => snippet.length))).toBeLessThanOrEqual(
            302,
        );
        expect(JSON.stringify(search).length).toBeLessThan(8_000);

        const chapter = await run('en', 'getBookContent', { bookId: 1, chapter: 3, maxLines: 50 });
        const chars = chapter.lines.reduce(
            (total: number, line: Output) => total + line.content.length,
            0,
        );
        expect(chapter.lines.length).toBeLessThan(50);
        expect(chars).toBeLessThanOrEqual(12_000);
        expect(chapter.hasMore).toBe(true);
        expect(chapter.nextStartLine).toBe(chapter.lines.at(-1).lineKey + 1);
    });

    it('pages an English search with a cursor without repeating a chapter', async () => {
        const first = await run('en', 'searchBooks', { query: 'Laodicean', mode: 'all', limit: 5 });
        const second = await run('en', 'searchBooks', { cursor: first.nextCursor });
        const key = (hit: Output) => `${hit.bookId}:${hit.chapter}`;
        const keys = [...first.results, ...second.results].map(key);
        expect(new Set(keys).size).toBe(keys.length);
    });
});
