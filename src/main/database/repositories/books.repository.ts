import type Database from 'better-sqlite3';
import { getBooksDb } from '../books-db';

// Unlike sermons, `book.isar_id` is the key the text packs use (`book_id`), so it is the
// book's stable id here. The other isar_ids are 64-bit and lose precision in JavaScript:
// join on them in SQL only and address languages by `code`.

/** "An Exposition of the Seven Church Ages" and "Spiritual Building Stones". */
export const SUPPORTED_BOOK_IDS = [1, 2] as const;

const SUPPORTED_BOOKS_SQL = `(${SUPPORTED_BOOK_IDS.join(', ')})`;
const TEXT_PACKAGE_TYPE = '["text"]';

export interface BookRow {
    isar_id: number;
    slug: string;
    title: string;
}

export interface BookTitleRow {
    title: string;
    chapter_name: string | null;
    short_chapter_name: string | null;
    surfaces: string | null;
    chapter_count: number;
}

export interface BookPackageRow {
    file: string;
    file_size: string;
    storage_path: string | null;
    url: string;
}

export interface BookChapterRow {
    idx: number;
    chapter_index: string | null;
    title: string | null;
}

export interface BookSectionRow {
    idx: number;
    line_index: number;
    title: string | null;
}

export interface BookLanguageRow {
    code: string;
    title: string;
    stemmers_supported: number;
}

function withBooksDb<T>(fallback: T, read: (db: Database.Database) => T): T {
    const db = getBooksDb();
    return db ? read(db) : fallback;
}

export function getBooks(): BookRow[] {
    return withBooksDb(
        [],
        (db) =>
            db
                .prepare(
                    `SELECT isar_id, slug, title FROM book
                 WHERE isar_id IN ${SUPPORTED_BOOKS_SQL}
                 ORDER BY isar_id`,
                )
                .all() as BookRow[],
    );
}

export function getBookTitle(bookId: number, langCode: string): BookTitleRow | null {
    return withBooksDb(null, (db) => {
        const row = db
            .prepare(
                `SELECT t.title, t.chapter_name, t.short_chapter_name, t.surfaces,
                        (SELECT COUNT(*) FROM book_chapter c WHERE c.book_title_isar_id = t.isar_id)
                            AS chapter_count
                 FROM book_title t
                 JOIN book_language l ON l.isar_id = t.language_isar_id
                 WHERE t.book_isar_id = ? AND l.code = ? AND t.book_isar_id IN ${SUPPORTED_BOOKS_SQL}
                 LIMIT 1`,
            )
            .get(bookId, langCode) as BookTitleRow | undefined;
        return row ?? null;
    });
}

export function getTextPackage(langCode: string): BookPackageRow | null {
    return withBooksDb(null, (db) => {
        const row = db
            .prepare(
                `SELECT p.file, p.file_size, p.storage_path, p.url
                 FROM book_package p
                 JOIN book_language l ON l.isar_id = p.language_isar_id
                 WHERE l.code = ? AND p.type = ?
                 ORDER BY p.position
                 LIMIT 1`,
            )
            .get(langCode, TEXT_PACKAGE_TYPE) as BookPackageRow | undefined;
        return row ?? null;
    });
}

/** The upstream catalogue revision; it changes with any catalogue edit, not only with packs. */
export function getBooksRevision(): number | null {
    return withBooksDb(null, (db) => {
        const row = db.prepare('SELECT number FROM books_revision LIMIT 1').get() as
            { number: number | null } | undefined;
        return row?.number ?? null;
    });
}

export function getBookLanguage(langCode: string): BookLanguageRow | null {
    return withBooksDb(null, (db) => {
        const row = db
            .prepare('SELECT code, title, stemmers_supported FROM book_language WHERE code = ?')
            .get(langCode) as BookLanguageRow | undefined;
        return row ?? null;
    });
}

export function getChapters(bookId: number, langCode: string): BookChapterRow[] {
    return withBooksDb(
        [],
        (db) =>
            db
                .prepare(
                    `SELECT c.idx, c.chapter_index, c.title
                 FROM book_chapter c
                 JOIN book_title t ON t.isar_id = c.book_title_isar_id
                 JOIN book_language l ON l.isar_id = t.language_isar_id
                 WHERE t.book_isar_id = ? AND l.code = ? AND t.book_isar_id IN ${SUPPORTED_BOOKS_SQL}
                 ORDER BY c.idx`,
                )
                .all(bookId, langCode) as BookChapterRow[],
    );
}

export function getSections(bookId: number, langCode: string): BookSectionRow[] {
    return withBooksDb(
        [],
        (db) =>
            db
                .prepare(
                    `SELECT c.idx, s.line_index, s.title
                 FROM book_chapter_section s
                 JOIN book_chapter c ON c.isar_id = s.chapter_isar_id
                 JOIN book_title t ON t.isar_id = c.book_title_isar_id
                 JOIN book_language l ON l.isar_id = t.language_isar_id
                 WHERE t.book_isar_id = ? AND l.code = ? AND t.book_isar_id IN ${SUPPORTED_BOOKS_SQL}
                 ORDER BY c.idx, s.position`,
                )
                .all(bookId, langCode) as BookSectionRow[],
    );
}

// The PDF layer: what the official PDF editions print (pages, Stone numbers, footnotes and
// their Reference lists), anchored in the text pack it was built from.

export interface BookPdfLayerRow {
    pack_storage_path: string | null;
    pack_file_size: string | null;
}

export interface BookPdfChapterRow {
    chapter_idx: number;
    display_number: string | null;
    start_page: string | null;
    end_page: string | null;
}

export interface BookPdfMarkRow {
    line_index: number;
    /** 'page' | 'paragraph_number' | 'footnote' | 'heading'; others are ignored. */
    mark: string;
    char_offset: number;
    value: string | null;
    cite_ordinal: number | null;
}

export interface BookPdfReferenceRow {
    n: number;
    title: string | null;
    date: string | null;
    location: string | null;
    raw: string;
}

const PDF_LAYER_TABLES = [
    'book_pdf_layer',
    'book_pdf_chapter',
    'book_pdf_mark',
    'book_pdf_reference',
] as const;
const pdfLayerTables = new WeakMap<Database.Database, Set<string>>();

/** A catalogue built before the layer existed has none of its tables. */
function hasPdfTable(db: Database.Database, table: (typeof PDF_LAYER_TABLES)[number]): boolean {
    let tables = pdfLayerTables.get(db);
    if (!tables) {
        const rows = db
            .prepare(
                `SELECT name FROM sqlite_master
                 WHERE type = 'table' AND name IN (${PDF_LAYER_TABLES.map(() => '?').join(', ')})`,
            )
            .all(...PDF_LAYER_TABLES) as { name: string }[];
        tables = new Set(rows.map((row) => row.name));
        pdfLayerTables.set(db, tables);
    }
    return tables.has(table);
}

function withPdfTable<T>(
    table: (typeof PDF_LAYER_TABLES)[number],
    fallback: T,
    read: (db: Database.Database) => T,
): T {
    return withBooksDb(fallback, (db) => (hasPdfTable(db, table) ? read(db) : fallback));
}

export function getPdfLayer(bookId: number, langCode: string): BookPdfLayerRow | null {
    return withPdfTable('book_pdf_layer', null, (db) => {
        const row = db
            .prepare(
                `SELECT pack_storage_path, pack_file_size FROM book_pdf_layer
                 WHERE book_id = ? AND language_code = ?`,
            )
            .get(bookId, langCode) as BookPdfLayerRow | undefined;
        return row ?? null;
    });
}

export function getPdfChapters(bookId: number, langCode: string): BookPdfChapterRow[] {
    return withPdfTable(
        'book_pdf_chapter',
        [],
        (db) =>
            db
                .prepare(
                    `SELECT chapter_idx, display_number, start_page, end_page FROM book_pdf_chapter
                     WHERE book_id = ? AND language_code = ?`,
                )
                .all(bookId, langCode) as BookPdfChapterRow[],
    );
}

export function getPdfMarks(bookId: number, langCode: string, chapter: number): BookPdfMarkRow[] {
    return withPdfTable(
        'book_pdf_mark',
        [],
        (db) =>
            db
                .prepare(
                    `SELECT line_index, mark, char_offset, value, cite_ordinal FROM book_pdf_mark
                     WHERE book_id = ? AND language_code = ? AND chapter_idx = ?
                     ORDER BY line_index, char_offset`,
                )
                .all(bookId, langCode, chapter) as BookPdfMarkRow[],
    );
}

/** The Reference list of a Building Stone; only that book has one. */
export function getPdfReferences(langCode: string, chapter: number): BookPdfReferenceRow[] {
    return withPdfTable(
        'book_pdf_reference',
        [],
        (db) =>
            db
                .prepare(
                    `SELECT n, title, date, location, raw FROM book_pdf_reference
                     WHERE language_code = ? AND chapter_idx = ?
                     ORDER BY n`,
                )
                .all(langCode, chapter) as BookPdfReferenceRow[],
    );
}

export interface BookPdfReferenceDateRow {
    chapter_idx: number;
    date: string | null;
    raw: string;
}

/** Every Building Stone's Reference list of one edition, for matching Stones across editions. */
export function getPdfReferenceDates(langCode: string): BookPdfReferenceDateRow[] {
    return withPdfTable(
        'book_pdf_reference',
        [],
        (db) =>
            db
                .prepare(
                    `SELECT chapter_idx, date, raw FROM book_pdf_reference
                     WHERE language_code = ?
                     ORDER BY chapter_idx, n`,
                )
                .all(langCode) as BookPdfReferenceDateRow[],
    );
}
