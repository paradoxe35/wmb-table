import Database from 'better-sqlite3';
import { copyFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * The PDF layer prototype a developer may have built (tmp/books-feature/pdf-analysis). Its tables
 * predate the final contract, so `writeCatalogueWithPrototypeLayer` converts them. Tests that need
 * it skip when it is absent, as in CI.
 */
export const PROTOTYPE_LAYER_PATH = resolve(
    process.cwd(),
    'tmp/books-feature/pdf-analysis/books-pdf-layer.sqlite',
);
export const CATALOGUE_PATH = resolve(process.cwd(), 'resources/database/books.sqlite');

export const hasPrototypeLayer = existsSync(PROTOTYPE_LAYER_PATH);

export const PDF_LAYER_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS book_pdf_layer (language_code TEXT, book_id INT, pack_storage_path TEXT,
  pack_file_size TEXT, PRIMARY KEY (language_code, book_id));
CREATE TABLE IF NOT EXISTS book_pdf_chapter (book_id INT, language_code TEXT, chapter_idx INT,
  display_number TEXT, pdf_title TEXT, start_page TEXT, end_page TEXT,
  PRIMARY KEY (book_id, language_code, chapter_idx));
CREATE TABLE IF NOT EXISTS book_pdf_mark (book_id INT, language_code TEXT, chapter_idx INT,
  line_index INT, mark TEXT, char_offset INT, value TEXT, cite_ordinal INT);
CREATE TABLE IF NOT EXISTS book_pdf_reference (language_code TEXT, chapter_idx INT, n INT,
  title TEXT, date TEXT, location TEXT, raw TEXT, PRIMARY KEY (language_code, chapter_idx, n));
`;

const EN_STONE_CITATION_LINE =
    'Love, joy, peace... ^(Gal. 5:22-23).^ ~[Desperation - 63-0901E]~ The token is the revelation.';
const EN_EPIGRAPH = '^Exodus 12:13, “...and when I see the blood, I will pass over you...”^';
const EN_LORDS_DAY_LINE = 'John was in the Spirit on *the Lord’s day* and heard the revelation.';
const FR_HOLY_SPIRIT_LINE =
    'Le Saint-Esprit révèle l’Église, à 30 milles ~[50 kilomètres—N.D.T.]~ des côtes.';

/** Where the fixture layer turns a page inside a line, in raw (marked-up) offsets. */
export const FIXTURE_PAGE_TURNS = {
    enLordsDay: EN_LORDS_DAY_LINE.indexOf('heard'),
    frHolySpirit: FR_HOLY_SPIRIT_LINE.indexOf('des côtes'),
};

type MarkFixture = [
    bookId: number,
    lang: string,
    chapter: number,
    line: number,
    mark: string,
    offset: number,
    value: string,
    citeOrdinal: number | null,
];

const FIXTURE_MARKS: MarkFixture[] = [
    [1, 'en', 1, 1, 'page', 0, '11', null],
    [1, 'en', 1, 3, 'heading', 0, '2', null],
    [1, 'en', 1, 4, 'page', FIXTURE_PAGE_TURNS.enLordsDay, '12', null],
    [2, 'en', 0, 1, 'page', 0, '1', null],
    [2, 'en', 0, 1, 'footnote', EN_EPIGRAPH.length, '2', null],
    [2, 'en', 0, 2, 'footnote', EN_STONE_CITATION_LINE.indexOf('~['), '1', 0],
    [1, 'fr', 2, 2, 'page', 0, '41', null],
    [1, 'fr', 2, 2, 'paragraph_number', 0, '87', null],
    [1, 'fr', 2, 4, 'paragraph_number', 0, '88', null],
    [1, 'fr', 2, 4, 'page', FIXTURE_PAGE_TURNS.frHolySpirit, '42', null],
];

/**
 * A small layer for the books fixture: English Church Ages chapter 1 (pages and a heading the
 * edition prints earlier), English Stone 1 (footnotes and references) and French chapter 2
 * (printed paragraph numbers). It is pinned to the fixture's own text packages.
 */
export function addFixturePdfLayer(db: Database.Database): void {
    db.exec(PDF_LAYER_SCHEMA_SQL);
    const layer = db.prepare('INSERT INTO book_pdf_layer VALUES (?, ?, ?, ?)');
    layer.run('en', 1, 'production/books/v1/index-books-en.zip', '6.90 MB');
    layer.run('en', 2, 'production/books/v1/index-books-en.zip', '6.90 MB');
    layer.run('fr', 1, 'production/books/v1/index-books-fr.zip', '11.68 MB');

    const chapter = db.prepare('INSERT INTO book_pdf_chapter VALUES (?, ?, ?, ?, ?, ?, ?)');
    chapter.run(1, 'en', 0, '', 'Introduction', '9', '10');
    chapter.run(1, 'en', 1, '1', 'The Revelation Of Jesus Christ', '11', '12');
    chapter.run(2, 'en', 0, '1', 'Let The Blood Be Applied', '1', '1');
    chapter.run(1, 'fr', 0, '', 'Introduction', '-1', '0');
    chapter.run(1, 'fr', 2, '2', 'La Vision De Patmos', '41', '42');

    const mark = db.prepare('INSERT INTO book_pdf_mark VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
    for (const row of FIXTURE_MARKS) mark.run(...row);

    const reference = db.prepare('INSERT INTO book_pdf_reference VALUES (?, ?, ?, ?, ?, ?, ?)');
    reference.run(
        'en',
        0,
        1,
        'Desperation',
        '63-0901E',
        'par. 9-25',
        '“Desperation” (63-0901E), par. 9-25',
    );
    reference.run(
        'en',
        0,
        2,
        'The Token',
        '64-02-08',
        'par. E-14',
        '“The Token” (64-0208), par. E-14',
    );
}

/** Prototype mark names and their contract names; the prototype's paragraph joins are dropped. */
const MARK_NAMES: Record<string, string> = {
    page: 'page',
    par: 'paragraph_number',
    footnote: 'footnote',
    heading_before: 'heading',
};

/**
 * Copies the bundled catalogue to `target` and adds the prototype layer in the contract's shape,
 * pinned to the text packs the catalogue lists (the packs it was built from).
 */
export function writeCatalogueWithPrototypeLayer(target: string): void {
    copyFileSync(CATALOGUE_PATH, target);
    const db = new Database(target);
    try {
        db.exec(PDF_LAYER_SCHEMA_SQL);
        db.prepare('ATTACH DATABASE ? AS proto').run(PROTOTYPE_LAYER_PATH);
        db.exec(`
            INSERT INTO book_pdf_layer
            SELECT DISTINCT c.language_code, c.book_id, p.storage_path, p.file_size
            FROM proto.book_pdf_chapter c
            JOIN book_language l ON l.code = c.language_code
            JOIN book_package p ON p.language_isar_id = l.isar_id AND p.type = '["text"]';
            INSERT INTO book_pdf_chapter
            SELECT book_id, language_code, chapter_idx, display_number, pdf_title, start_page, end_page
            FROM proto.book_pdf_chapter;
            INSERT INTO book_pdf_reference
            SELECT language_code, chapter_idx, n, title, date, location, raw FROM proto.book_pdf_reference;
        `);
        const insertMark = db.prepare(`
            INSERT INTO book_pdf_mark
            SELECT book_id, language_code, chapter_idx, line_index, ?, char_offset, value, cite_ordinal
            FROM proto.book_pdf_mark WHERE mark = ?`);
        for (const [prototypeName, name] of Object.entries(MARK_NAMES)) {
            insertMark.run(name, prototypeName);
        }
        db.exec('DETACH DATABASE proto');
    } finally {
        db.close();
    }
}
