import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import Database from 'better-sqlite3';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Index, Query } from '@pngwasi/node-tantivy-binding';
import { REAL_BOOK_PACKS_DIR } from '../../helpers/books-fixture';

const BOOKS_SQLITE = resolve(__dirname, '../../../resources/database/books.sqlite');
const MARKS = ['footnote', 'heading', 'page', 'paragraph_number'];
const CITATION = /~\[(.*?)\]~/g;

type MarkRow = {
    book_id: number;
    language_code: string;
    chapter_idx: number;
    line_index: number;
    mark: string;
    char_offset: number;
    value: string;
    cite_ordinal: number | null;
};

let db: Database.Database;

beforeAll(() => {
    db = new Database(BOOKS_SQLITE, { readonly: true, fileMustExist: true });
});

afterAll(() => db.close());

function columns(table: string): string[] {
    return (db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map(
        (c) => c.name,
    );
}

function marksByChapter(): Map<string, MarkRow[]> {
    const rows = db
        .prepare(
            'SELECT * FROM book_pdf_mark ORDER BY language_code, book_id, chapter_idx, line_index, char_offset, CAST(value AS INTEGER)',
        )
        .all() as MarkRow[];
    const out = new Map<string, MarkRow[]>();
    for (const row of rows) {
        const key = `${row.language_code}:${row.book_id}:${row.chapter_idx}`;
        out.set(key, [...(out.get(key) ?? []), row]);
    }
    return out;
}

describe('PDF layer in the bundled books.sqlite', () => {
    it('has the layer tables with the agreed columns', () => {
        expect(columns('book_pdf_layer')).toEqual([
            'language_code',
            'book_id',
            'pack_storage_path',
            'pack_file_size',
        ]);
        expect(columns('book_pdf_chapter')).toEqual([
            'book_id',
            'language_code',
            'chapter_idx',
            'display_number',
            'pdf_title',
            'start_page',
            'end_page',
        ]);
        expect(columns('book_pdf_mark')).toEqual([
            'book_id',
            'language_code',
            'chapter_idx',
            'line_index',
            'mark',
            'char_offset',
            'value',
            'cite_ordinal',
        ]);
        expect(columns('book_pdf_reference')).toEqual([
            'language_code',
            'chapter_idx',
            'n',
            'title',
            'date',
            'location',
            'raw',
        ]);
    });

    it('was built against the text pack the catalogue lists', () => {
        const mismatched = db
            .prepare(
                `SELECT layer.language_code, layer.book_id FROM book_pdf_layer layer
                 JOIN book_language l ON l.code = layer.language_code
                 LEFT JOIN book_package p ON p.language_isar_id = l.isar_id AND p.type = '["text"]'
                 WHERE p.storage_path IS NOT layer.pack_storage_path OR p.file_size IS NOT layer.pack_file_size`,
            )
            .all();
        expect(mismatched).toEqual([]);
        expect(
            db.prepare("SELECT 1 FROM book_pdf_layer WHERE language_code = 'en'").all(),
        ).toHaveLength(2);
    });

    it('only describes chapters of the catalogue, under a layer row', () => {
        const orphans = db
            .prepare(
                `SELECT c.language_code, c.book_id, c.chapter_idx FROM book_pdf_chapter c
                 LEFT JOIN book_pdf_layer layer ON layer.language_code = c.language_code AND layer.book_id = c.book_id
                 LEFT JOIN (SELECT l.code, bt.book_isar_id AS book_id, ch.idx FROM book_chapter ch
                            JOIN book_title bt ON bt.isar_id = ch.book_title_isar_id
                            JOIN book_language l ON l.isar_id = bt.language_isar_id) cat
                   ON cat.code = c.language_code AND cat.book_id = c.book_id AND cat.idx = c.chapter_idx
                 WHERE layer.language_code IS NULL OR cat.idx IS NULL`,
            )
            .all();
        expect(orphans).toEqual([]);
        const marksWithoutChapter = db
            .prepare(
                `SELECT DISTINCT m.language_code, m.book_id, m.chapter_idx FROM book_pdf_mark m
                 LEFT JOIN book_pdf_chapter c USING (book_id, language_code, chapter_idx)
                 WHERE c.chapter_idx IS NULL`,
            )
            .all();
        expect(marksWithoutChapter).toEqual([]);
    });

    it('uses only the four kinds of marks, with numeric values', () => {
        const kinds = db
            .prepare('SELECT DISTINCT mark FROM book_pdf_mark ORDER BY mark')
            .pluck()
            .all();
        expect(kinds.every((kind) => MARKS.includes(kind as string))).toBe(true);
        expect(
            db
                .prepare(
                    "SELECT COUNT(*) FROM book_pdf_mark WHERE value GLOB '*[^0-9]*' OR value = ''",
                )
                .pluck()
                .get(),
        ).toBe(0);
        expect(
            db.prepare('SELECT COUNT(*) FROM book_pdf_mark WHERE char_offset < 0').pluck().get(),
        ).toBe(0);
    });

    it('has printed pages that go up, and footnote numbers first used in order', () => {
        const problems: string[] = [];
        for (const [chapter, marks] of marksByChapter()) {
            const pages = marks.filter((m) => m.mark === 'page').map((m) => Number(m.value));
            const back = pages.findIndex((v, i) => i > 0 && v <= pages[i - 1]);
            if (back > 0) problems.push(`${chapter} page ${pages[back]}`);
            const firstUses = [
                ...new Set(marks.filter((m) => m.mark === 'footnote').map((m) => Number(m.value))),
            ];
            const outOfTurn = firstUses.findIndex((v, i) => i > 0 && v <= firstUses[i - 1]);
            if (outOfTurn > 0) problems.push(`${chapter} footnote ${firstUses[outOfTurn]}`);
        }
        expect(problems).toEqual([]);
    });

    it('lists References only on Stones of the layer, each with some text', () => {
        const orphans = db
            .prepare(
                `SELECT r.language_code, r.chapter_idx, r.n FROM book_pdf_reference r
                 LEFT JOIN book_pdf_chapter c ON c.book_id = 2 AND c.language_code = r.language_code AND c.chapter_idx = r.chapter_idx
                 WHERE c.chapter_idx IS NULL OR r.n < 1`,
            )
            .all();
        expect(orphans).toEqual([]);
        const raws = db
            .prepare("SELECT raw FROM book_pdf_reference WHERE title IS NULL OR trim(title) = ''")
            .pluck()
            .all() as string[];
        expect(raws.filter((raw) => !/[\p{L}\p{N}]/u.test(raw))).toEqual([]);
        expect(db.prepare('SELECT COUNT(*) FROM book_pdf_reference').pluck().get()).toBeGreaterThan(
            0,
        );
    });
});

type PackLine = { kind: number; text: string };

function readPackChapter(index: Index, bookId: number, chapter: number): Map<number, PackLine> {
    const searcher = index.searcher();
    const query = Query.booleanQuery([
        { occur: 'must', query: Query.termQuery(index.schema, 'book_id', bookId) },
        { occur: 'must', query: Query.termQuery(index.schema, 'chapter_index', chapter) },
    ]);
    const count = searcher.search(query, 1, true).count ?? 0;
    const lines = new Map<number, PackLine>();
    for (const hit of searcher.search(query, Math.max(1, count), true).hits) {
        const doc = searcher.doc(hit.docAddress).toDict() as Record<string, unknown[]>;
        lines.set(Number(doc.line_index[0]), {
            kind: Number(doc.content_kind[0]),
            text: String(doc.unstemmed_content?.[0] ?? ''),
        });
    }
    return lines;
}

const PACK_LANGUAGES = ['en', 'fr'].filter((lang) =>
    existsSync(join(REAL_BOOK_PACKS_DIR, lang, 'index', 'meta.json')),
);

describe.skipIf(PACK_LANGUAGES.length === 0)('PDF layer marks on the real packs', () => {
    it.each(PACK_LANGUAGES)(
        'points every %s mark at a line, offset and citation of the pack',
        (lang) => {
            const index = Index.open(join(REAL_BOOK_PACKS_DIR, lang, 'index'));
            const problems: string[] = [];
            let checked = 0;
            for (const [key, marks] of marksByChapter()) {
                const [code, bookId, chapter] = key.split(':');
                if (code !== lang) continue;
                const lines = readPackChapter(index, Number(bookId), Number(chapter));
                for (const mark of marks) {
                    checked++;
                    const line = lines.get(mark.line_index);
                    const where = `${key} line ${mark.line_index} ${mark.mark}`;
                    if (!line) {
                        problems.push(`${where}: no such line`);
                        continue;
                    }
                    if (mark.char_offset > line.text.length)
                        problems.push(`${where}: offset past the end`);
                    if (mark.mark === 'heading') {
                        if (line.kind !== 1) problems.push(`${where}: not a heading line`);
                        if (!lines.has(Number(mark.value)))
                            problems.push(`${where}: target missing`);
                    }
                    if (mark.mark === 'footnote' && mark.cite_ordinal !== null) {
                        const cite = [...line.text.matchAll(CITATION)][mark.cite_ordinal];
                        if (cite?.index !== mark.char_offset)
                            problems.push(`${where}: not on its citation`);
                    }
                }
            }
            expect(problems).toEqual([]);
            expect(checked).toBeGreaterThan(0);
        },
    );
});
