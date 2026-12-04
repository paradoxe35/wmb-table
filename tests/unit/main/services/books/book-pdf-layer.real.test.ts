import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import Database from 'better-sqlite3';
import { _setBooksDbForTesting } from '@main/database/books-db';
import { bookMarkupToPlainText } from '@shared/book-markup';
import type { BookChapterContent, BookParagraph } from '@shared/books.types';
import { createTempDir, REAL_BOOK_PACKS_DIR } from '../../../../helpers/books-fixture';
import { CATALOGUE_PATH } from '../../../../helpers/pdf-layer-fixture';

const { dirs, librarySermons } = vi.hoisted(() => ({
    dirs: { root: '' },
    librarySermons: new Set(['63-0901E', '63-0901M', '64-0208', '63-1128E']),
}));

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
    getSermonById: (id: string) => (librarySermons.has(id) ? { id } : null),
}));

const LANGUAGES = ['en', 'fr'];
const hasPacks = LANGUAGES.every((lang) => existsSync(join(REAL_BOOK_PACKS_DIR, lang, 'index')));

const tantivy = await import('@main/services/tantivy.service');
const booksService = await import('@main/services/books/books.service');
const { buildBookTools } = await import('@main/services/ai/tools/book.tools');

async function runTool(name: string, input: unknown) {
    const tool = buildBookTools('en')[name];
    return (await tool.execute(tool.inputSchema.parse(input))) as {
        lines: Array<{ lineKey: number; content: string; citation: string; wmbUrl: string }>;
    };
}

let temp: ReturnType<typeof createTempDir>;
let db: Database.Database;

const plain = (paragraph: BookParagraph) => bookMarkupToPlainText(paragraph.content);

async function chapter(bookId: number, lang: string, idx: number): Promise<BookChapterContent> {
    const content = await booksService.getChapterContent(bookId, lang, idx);
    if (!content) throw new Error(`no chapter ${bookId}/${lang}/${idx}`);
    return content;
}

function manifestPath(lang: string): string {
    return join(temp.path, 'books', lang, 'pack-manifest.json');
}

describe.skipIf(!hasPacks)('the PDF layer on the real packs', () => {
    beforeAll(async () => {
        temp = createTempDir('wmb-book-pdf-real-');
        dirs.root = temp.path;
        mkdirSync(join(temp.path, 'indexes'), { recursive: true });
        for (const lang of LANGUAGES) {
            cpSync(join(REAL_BOOK_PACKS_DIR, lang, 'index'), join(temp.path, 'books', lang), {
                recursive: true,
                filter: (source) => !source.includes('.tantivy-'),
            });
        }
        const catalogue = join(temp.path, 'books.sqlite');
        copyFileSync(CATALOGUE_PATH, catalogue);
        db = new Database(catalogue, { readonly: true });
        _setBooksDbForTesting(db);
        await tantivy.initializeTantivy();
    });

    afterAll(async () => {
        await tantivy.terminateWorker();
        _setBooksDbForTesting(null);
        db?.close();
        temp?.cleanup();
    });

    it('gives the Church Ages chapters the start pages of the printed contents', () => {
        const pages = (lang: string) =>
            booksService.getChapters(1, lang).map((item) => item.pdf?.startPage);
        expect(pages('en')).toEqual([
            '9',
            '11',
            '43',
            '66',
            '110',
            '158',
            '213',
            '243',
            '287',
            '319',
            '366',
        ]);
        expect(pages('fr')).toEqual([
            '9',
            '11',
            '41',
            '63',
            '105',
            '151',
            '205',
            '235',
            '279',
            '311',
            '357',
        ]);
    });

    it('writes the manifest of a pack installed before manifests existed, then applies the layer', () => {
        expect(existsSync(manifestPath('en'))).toBe(true);
    });

    it('starts each page at its line or inside it, in the plain text the view shows', async () => {
        const ephesus = await chapter(1, 'en', 3);
        const first = ephesus.paragraphs[0];
        expect(first.reference).toMatchObject({ page: '66', pageStart: true });

        const allBreaks = ephesus.paragraphs.flatMap((paragraph) =>
            (paragraph.reference?.pageBreaks ?? []).map((pageBreak) => ({
                ...pageBreak,
                text: plain(paragraph),
            })),
        );
        expect(allBreaks.length).toBeGreaterThan(20);
        for (const pageBreak of allBreaks) {
            expect(pageBreak.offset).toBeGreaterThan(0);
            expect(pageBreak.offset).toBeLessThan(pageBreak.text.length);
        }
        const pages = ephesus.paragraphs.flatMap((paragraph) => [
            ...(paragraph.reference?.pageStart ? [Number(paragraph.reference.page)] : []),
            ...(paragraph.reference?.pageBreaks ?? []).map((pageBreak) => Number(pageBreak.page)),
        ]);
        expect(pages[0]).toBe(66);
        expect(pages.at(-1)).toBe(109);
        expect([...pages].sort((a, b) => a - b)).toEqual(pages);
    });

    it('moves the headings the pack misplaces to where the edition prints them', async () => {
        const ephesus = await chapter(1, 'en', 3);
        const order = ephesus.paragraphs.map((paragraph) => paragraph.lineIndex);
        expect(order.slice(order.indexOf(16), order.indexOf(16) + 5)).toEqual([16, 19, 20, 17, 18]);
        expect([...order].sort((a, b) => a - b)).toEqual(
            Array.from({ length: order.length }, (_, i) => i + 1),
        );
        const heading = ephesus.paragraphs.find((paragraph) => paragraph.lineIndex === 17)!;
        expect(heading.kind).toBe('heading');
        expect(heading.reference?.page).toBe(
            ephesus.paragraphs.find((paragraph) => paragraph.lineIndex === 21)!.reference?.page,
        );
    });

    it('turns a Stone citation into its footnote and lists the references', async () => {
        const stone = await chapter(2, 'en', 0);
        expect(stone.references).toMatchObject({ displayNumber: '1' });
        const footnoted = stone.paragraphs.filter((p) => p.reference?.footnotes.length);
        expect(footnoted.length).toBeGreaterThan(3);
        for (const paragraph of footnoted) {
            const text = plain(paragraph);
            for (const footnote of paragraph.reference!.footnotes) {
                if (footnote.end > footnote.start) {
                    expect(text.slice(footnote.start, footnote.end)).toMatch(
                        /^\[.* - \d{2}-\d{4}[A-Z]?\]$/,
                    );
                }
            }
        }
        const notes = stone.references!.notes;
        expect(notes[0]).toMatchObject({
            n: 1,
            title: 'Desperation',
            date: '63-0901E',
            sermonId: '63-0901E',
            location: 'par. 9-25',
        });
        expect(notes.every((note) => note.n > 0 && note.raw.length > 0)).toBe(true);
    });

    it('gives the model the citations the prompt examples show', async () => {
        const ages = await runTool('getBookContent', {
            bookId: 1,
            chapter: 4,
            startLine: 100,
            maxLines: 1,
        });
        expect(ages.lines[0]).toMatchObject({
            citation: 'An Exposition Of The Seven Church Ages, p. 135',
            wmbUrl: 'wmb://book/1/en/4/100',
        });

        const stone = await runTool('getBookContent', {
            bookId: 2,
            chapter: 62,
            startLine: 7,
            maxLines: 1,
        });
        expect(stone.lines[0].citation).toBe(
            'Spiritual Building Stone No. 62, [4] “Is This The Sign Of The End, Sir” (62-1230E), par. 264-265',
        );
        expect(stone.lines[0].content).toMatch(/\[[^\]]+ - 62-1230E\]\[\^4\]/);
        expect(stone.lines[0].wmbUrl).toBe('wmb://book/2/en/62/7');
    });

    it('gives a Reference list shared by two Stones to the one its footnotes are in', async () => {
        const stone101A = await chapter(2, 'fr', 224);
        const stone101B = await chapter(2, 'fr', 225);
        expect(stone101A.references?.notes).toHaveLength(2);
        expect(stone101B.references?.notes).toEqual([]);
    });

    it('keeps the Reference list of a Stone the layer placed no footnote in', async () => {
        const stone13 = await chapter(2, 'en', 12);
        expect(stone13.paragraphs.some((p) => p.reference?.footnotes.length)).toBe(false);
        expect(stone13.references?.notes).toHaveLength(18);
    });

    it('cites a French stone by its number even where idx and label differ', async () => {
        const chapters = booksService.getChapters(2, 'fr');
        const shifted = chapters.find((item) => item.pdf && item.label !== String(item.chapter));
        expect(shifted?.pdf?.displayNumber).toBe(shifted?.label);
    });

    it('shows no references when the installed pack is not the one the layer was built for', async () => {
        const path = manifestPath('fr');
        if (!existsSync(path)) booksService.getChapters(1, 'fr');
        const manifest = JSON.parse(readFileSync(path, 'utf8'));
        writeFileSync(path, JSON.stringify({ ...manifest, fileSize: '99.99 MB' }));
        try {
            const content = await chapter(1, 'fr', 3);
            expect(content.references).toBeUndefined();
            expect(content.paragraphs.every((paragraph) => !paragraph.reference)).toBe(true);
            expect(content.paragraphs.map((p) => p.lineIndex)).toEqual(
                content.paragraphs.map((_, i) => i + 1),
            );
            expect(booksService.getChapters(1, 'fr').every((item) => !item.pdf)).toBe(true);
        } finally {
            writeFileSync(path, JSON.stringify(manifest));
        }
    });
});
