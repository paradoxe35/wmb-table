import { cpSync, existsSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import Database from 'better-sqlite3';
import { _setBooksDbForTesting } from '@main/database/books-db';
import type { SearchMode } from '@shared/types';
import { createTempDir, REAL_BOOK_PACKS_DIR } from '../../../../helpers/books-fixture';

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

const CATALOGUE = resolve(__dirname, '../../../../../resources/database/books.sqlite');
const hasPacks = ['en', 'fr'].every((lang) => existsSync(join(REAL_BOOK_PACKS_DIR, lang, 'index')));

const tantivy = await import('@main/services/tantivy.service');
const { searchBooks } = await import('@main/services/books/book-search.service');

let temp: ReturnType<typeof createTempDir>;
let db: Database.Database;

async function searchAllPages(libraryLang: string, query: string, mode: SearchMode) {
    const first = await searchBooks({ libraryLang, query, page: 1, mode, pageSize: 500 });
    return first.hits;
}

describe.skipIf(!hasPacks)('book search on the real packs', () => {
    beforeAll(async () => {
        temp = createTempDir('wmb-book-search-real-');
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

    it('marks "Nicolaïtes" on Pierre 43 line 6 for "nicolaïsme"', async () => {
        const hits = await searchAllPages('fr', 'nicolaïsme', 'all');
        const stone = hits.find((hit) => hit.bookId === 2 && hit.chapter === 43)!;
        const line = stone.lines.find((candidate) => candidate.lineIndex === 6)!;
        expect(line.highlights.map((range) => line.snippet.slice(range.start, range.end))).toEqual([
            'Nicolaïtes',
        ]);
    });

    it.each<[string, string, number, number, string[]]>([
        ['fr', 'agneau de dieu', 10, 13, ['Agneau de Dieu']],
        ['fr', 'saint esprit', 166, 22, ['Saint-Esprit']],
        ['en', 'lamb of god', 10, 12, ['Lamb of God']],
    ])(
        'marks the %s phrase "%s" in stone %i line %i only where its words are adjacent',
        async (lang, query, chapter, lineIndex, expected) => {
            const hits = await searchAllPages(lang, query, 'exact');
            const stone = hits.find((hit) => hit.bookId === 2 && hit.chapter === chapter)!;
            const line = stone.lines.find((candidate) => candidate.lineIndex === lineIndex)!;
            expect(
                line.highlights.map((range) => line.snippet.slice(range.start, range.end)),
            ).toEqual(expected);
        },
    );

    it.each<[string, string, SearchMode]>([
        ['fr', 'nicolaïsme', 'all'],
        ['fr', 'nicolaïsme', 'exact'],
        ['fr', 'églize', 'all'],
        ['fr', 'pergamme laodicée', 'any'],
        ['fr', 'sanctifcation baptême', 'all'],
        ['fr', 'l’église primitive', 'exact'],
        ['fr', 'saint esprit', 'exact'],
        ['fr', 'grâce de dieu', 'exact'],
        ['en', 'lamb of god', 'exact'],
        ['en', "god's word", 'exact'],
        ['en', 'nicolaitanism', 'all'],
        ['en', 'revelaton', 'all'],
        ['en', 'thyatria sardis', 'any'],
    ])('gives every %s line found for "%s" (%s) a highlight', async (lang, query, mode) => {
        const hits = await searchAllPages(lang, query, mode);
        const lines = hits.flatMap((hit) => hit.lines);
        expect(lines.length).toBeGreaterThan(0);
        const unmarked = lines.filter((line) => line.highlights.length === 0);
        expect(unmarked.map((line) => line.snippet)).toEqual([]);
    });
});
