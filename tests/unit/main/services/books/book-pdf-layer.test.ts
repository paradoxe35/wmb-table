import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type Database from 'better-sqlite3';
import { _setBooksDbForTesting } from '@main/database/books-db';
import { bookMarkupToPlainText } from '@shared/book-markup';
import { buildBookDocumentIdentity } from '@shared/types';
import {
    EN_BOOK_LINES,
    FR_BOOK_LINES,
    createBooksFixtureDb,
    createTempDir,
    writeBookIndex,
} from '../../../../helpers/books-fixture';
import { addFixturePdfLayer } from '../../../../helpers/pdf-layer-fixture';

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
    getSermonById: (id: string) => (['63-0901E', '64-0208'].includes(id) ? { id } : null),
}));

const tantivy = await import('@main/services/tantivy.service');
const booksService = await import('@main/services/books/books.service');
const { searchBooks } = await import('@main/services/books/book-search.service');
const { withBookCitations } = await import('@main/services/books/book-line-citations');

let temp: ReturnType<typeof createTempDir>;
let layered: Database.Database;
let plainCatalogue: Database.Database;

const manifestPath = (lang: string) => join(temp.path, 'books', lang, 'pack-manifest.json');

beforeAll(async () => {
    temp = createTempDir('wmb-book-pdf-layer-');
    dirs.root = temp.path;
    mkdirSync(join(temp.path, 'indexes'), { recursive: true });
    writeBookIndex(join(temp.path, 'books', 'en'), 'en', 'english', EN_BOOK_LINES);
    writeBookIndex(join(temp.path, 'books', 'fr'), 'fr', 'french', FR_BOOK_LINES);
    layered = createBooksFixtureDb();
    addFixturePdfLayer(layered);
    plainCatalogue = createBooksFixtureDb();
    await tantivy.initializeTantivy();
});

beforeEach(() => {
    _setBooksDbForTesting(layered);
});

afterAll(async () => {
    await tantivy.terminateWorker();
    _setBooksDbForTesting(null);
    layered.close();
    plainCatalogue.close();
    temp.cleanup();
});

describe('the PDF layer', () => {
    it('shows the Church Ages in the printed order, with their pages', async () => {
        const content = (await booksService.getChapterContent(1, 'en', 1))!;

        expect(content.paragraphs.map((p) => p.lineIndex)).toEqual([1, 3, 2, 4]);
        expect(content.references).toEqual({
            displayNumber: '1',
            startPage: '11',
            endPage: '12',
            notes: [],
        });
        const byLine = new Map(content.paragraphs.map((p) => [p.lineIndex, p]));
        expect(byLine.get(1)?.reference).toMatchObject({ page: '11', pageStart: true });
        expect(byLine.get(3)?.reference).toMatchObject({ page: '11', pageStart: false });

        const lordsDay = byLine.get(4)!;
        const plain = bookMarkupToPlainText(lordsDay.content);
        expect(lordsDay.reference?.pageBreaks).toEqual([
            { offset: plain.indexOf('heard'), page: '12' },
        ]);
    });

    it('gives the chapter list the printed start pages, and none to an unnumbered introduction', () => {
        expect(booksService.getChapters(1, 'en').map((chapter) => chapter.pdf)).toEqual([
            { displayNumber: '', startPage: '9', endPage: '10' },
            { displayNumber: '1', startPage: '11', endPage: '12' },
        ]);
        expect(booksService.getChapters(1, 'fr')[0].pdf).toEqual({ displayNumber: '' });
    });

    it('keeps the printed paragraph numbers of an edition that prints them', async () => {
        const content = (await booksService.getChapterContent(1, 'fr', 2))!;
        expect(content.paragraphs.map((p) => p.reference?.paragraphNumber)).toEqual([
            undefined,
            '87',
            undefined,
            '88',
        ]);
    });

    it('turns Stone citations into footnotes and resolves the Reference list to sermons', async () => {
        const content = (await booksService.getChapterContent(2, 'en', 0))!;
        const [epigraph, excerpt] = content.paragraphs;
        const plain = bookMarkupToPlainText(excerpt.content);
        const [footnote] = excerpt.reference!.footnotes;

        expect(footnote.n).toBe(1);
        expect(plain.slice(footnote.start, footnote.end)).toBe('[Desperation - 63-0901E]');
        expect(epigraph.reference?.footnotes).toEqual([
            {
                n: 2,
                start: bookMarkupToPlainText(epigraph.content).length,
                end: bookMarkupToPlainText(epigraph.content).length,
            },
        ]);
        expect(content.references?.notes).toEqual([
            {
                n: 1,
                title: 'Desperation',
                date: '63-0901E',
                location: 'par. 9-25',
                raw: '“Desperation” (63-0901E), par. 9-25',
                sermonId: '63-0901E',
                paragraph: 9,
            },
            {
                n: 2,
                title: 'The Token',
                date: '64-02-08',
                location: 'par. E-14',
                raw: '“The Token” (64-0208), par. E-14',
                sermonId: '64-0208',
            },
        ]);
    });

    it('marks a search hit with the page it is on', async () => {
        const result = await searchBooks({
            libraryLang: 'en',
            query: 'heard',
            page: 1,
            mode: 'exact',
        });
        const line = result.hits[0].lines.find((candidate) => candidate.lineIndex === 4)!;
        expect(line.reference).toMatchObject({ page: '11', pageBreaks: [{ page: '12' }] });
    });

    it('cites listed highlights by the part of the line they cover', async () => {
        const ages = buildBookDocumentIdentity(1, 1, 'en');
        const stone = buildBookDocumentIdentity(2, 0, 'en');
        const items = [
            { identity: ages, lineIndex: 4, range: { start: 0, end: 5 } },
            { identity: ages, lineIndex: 4, range: { start: 60, end: 64 } },
            { identity: stone, lineIndex: 2 },
            { identity: null, lineIndex: 4 },
        ];
        const cited = await withBookCitations(items, (item) =>
            item.identity
                ? { identity: item.identity, lineIndex: item.lineIndex, range: item.range }
                : null,
        );
        expect(cited.map((item) => item.bookCitation)).toEqual([
            { style: 'page', languageCode: 'en', firstPage: '11', lastPage: '11', footnotes: [] },
            { style: 'page', languageCode: 'en', firstPage: '12', lastPage: '12', footnotes: [] },
            {
                style: 'stone',
                languageCode: 'en',
                displayNumber: '1',
                footnotes: [1],
            },
            undefined,
        ]);
    });

    it('shows no references once the installed pack is not the one the layer was built for', async () => {
        booksService.getChapters(1, 'en');
        const manifest = readFileSync(manifestPath('en'), 'utf8');
        writeFileSync(
            manifestPath('en'),
            JSON.stringify({ ...JSON.parse(manifest), storagePath: 'production/books/v2/x.zip' }),
        );
        try {
            const content = (await booksService.getChapterContent(1, 'en', 1))!;
            expect(content.references).toBeUndefined();
            expect(content.paragraphs.map((p) => p.lineIndex)).toEqual([1, 2, 3, 4]);
            expect(content.paragraphs.some((p) => p.reference)).toBe(false);
            expect(booksService.getChapters(1, 'en').some((chapter) => chapter.pdf)).toBe(false);
        } finally {
            writeFileSync(manifestPath('en'), manifest);
        }
    });

    it('shows the plain text with a catalogue that has no layer tables', async () => {
        _setBooksDbForTesting(plainCatalogue);
        const content = (await booksService.getChapterContent(1, 'en', 1))!;
        expect(content.references).toBeUndefined();
        expect(content.paragraphs.map((p) => p.lineIndex)).toEqual([1, 2, 3, 4]);
    });

    it('shows the plain text for a language the layer does not cover', async () => {
        const content = (await booksService.getChapterContent(2, 'fr', 1))!;
        expect(content.references).toBeUndefined();
        expect(content.paragraphs.some((p) => p.reference)).toBe(false);
    });
});
