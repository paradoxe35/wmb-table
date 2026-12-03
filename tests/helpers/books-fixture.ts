import Database from 'better-sqlite3';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { crc32 } from 'node:zlib';
import {
    Document,
    FilterStatic,
    Index,
    SchemaBuilder,
    TextAnalyzerBuilder,
    TokenizerStatic,
} from '@pngwasi/node-tantivy-binding';

// Isar ids are 64-bit: the fixture uses values past Number.MAX_SAFE_INTEGER so a query that
// reads them into JavaScript instead of joining in SQL would break.
const BIG = 9_007_199_254_740_993n;
const languageId = (n: number) => BIG + BigInt(n);
const titleId = (n: number) => BIG * 2n + BigInt(n);
const chapterId = (n: number) => -(BIG + BigInt(n));

/** Real book packs a developer may have downloaded; the tests that need them skip when absent, as in CI. */
export const REAL_BOOK_PACKS_DIR = resolve(process.cwd(), 'tmp/books-packs');

const SCHEMA_SQL = `
CREATE TABLE books_revision (isar_id INTEGER PRIMARY KEY, number INTEGER);
CREATE TABLE book_language (isar_id INTEGER PRIMARY KEY, code TEXT, id TEXT, index_name TEXT,
  is_rtl INTEGER, native_title TEXT, revision INTEGER, stemmers_supported INTEGER,
  storage_bucket TEXT, title TEXT);
CREATE TABLE book_package (language_isar_id INTEGER NOT NULL, position INTEGER NOT NULL, file TEXT,
  file_size TEXT, storage_path TEXT, title TEXT, type TEXT, url TEXT,
  PRIMARY KEY (language_isar_id, position));
CREATE TABLE book (isar_id INTEGER PRIMARY KEY, series_id TEXT, slug TEXT, title TEXT);
CREATE TABLE book_title (isar_id INTEGER PRIMARY KEY, chapter_name TEXT, key TEXT,
  short_chapter_name TEXT, surfaces TEXT, title TEXT, book_isar_id INTEGER, language_isar_id INTEGER);
CREATE TABLE book_chapter (isar_id INTEGER PRIMARY KEY, chapter_index TEXT, idx INTEGER, key TEXT,
  title TEXT, book_title_isar_id INTEGER);
CREATE TABLE book_chapter_section (chapter_isar_id INTEGER NOT NULL, position INTEGER NOT NULL,
  line_index INTEGER, title TEXT, PRIMARY KEY (chapter_isar_id, position));
`;

type LanguageFixture = [n: number, code: string, title: string, stemmers: number];
const LANGUAGES: LanguageFixture[] = [
    [1, 'en', 'English', 1],
    [2, 'fr', 'French', 1],
    [3, 'af', 'Afrikaans', 0],
    [4, 'ar', 'Arabic', 0],
    [5, 'sq', 'Albanian', 0],
];

type PackageFixture = [languageN: number, position: number, sizeLabel: string, type: string];
const PACKAGES: PackageFixture[] = [
    [1, 0, '6.90 MB', '["text"]'],
    [1, 1, '181.16 MB', '["text","pdf"]'],
    [2, 0, '11.68 MB', '["text"]'],
    [2, 1, '264.85 MB', '["text","pdf"]'],
    [3, 0, '0.87 MB', '["text"]'],
    [4, 0, '0.00 MB', '["text"]'],
    [4, 1, '108.75 MB', '["text","pdf"]'],
    [5, 0, '0.00 MB', '["text"]'],
];

type TitleFixture = [
    n: number,
    bookId: number,
    languageN: number,
    title: string,
    chapterName: string | null,
    shortChapterName: string | null,
    surfaces: string,
];
const TITLES: TitleFixture[] = [
    [1, 1, 1, 'An Exposition Of The Seven Church Ages', 'Chapter', null, '["pdf","text"]'],
    [2, 2, 1, 'Spiritual Building Stones', 'Spiritual Building Stone', 'Stone', '["pdf","text"]'],
    [3, 4, 1, 'Footprints On The Sands Of Time', 'Chapter', null, '["pdf","text"]'],
    [4, 1, 2, 'Exposé Des Sept Âges De L’Église', 'Chapitre', null, '["pdf","text"]'],
    [
        5,
        2,
        2,
        'Pierres de Construction Spirituelle',
        'Pierre de Construction Spirituelle',
        'Pierre',
        '["pdf","text"]',
    ],
    [6, 1, 3, '’N Eksposisie Van Die Sewe Kerkeeue', 'Hoofstuk', null, '["pdf","text"]'],
    [7, 2, 4, 'أحجار البناء الروحي', 'حجر البناء الروحي', 'حجر', '["pdf"]'],
    [8, 2, 5, 'Gurët e Ndërtimit Frymor', 'Guri i Ndërtimit Frymor', 'Gur', '["pdf"]'],
];

type ChapterFixture = [n: number, titleN: number, idx: number, label: string, title: string];
const CHAPTERS: ChapterFixture[] = [
    [1, 1, 0, '', 'Introduction'],
    [2, 1, 1, '1', 'THE REVELATION OF JESUS CHRIST'],
    [3, 2, 0, '1', 'Let The Blood Be Applied And Then Apply The Token!'],
    [4, 3, 0, '1', 'Footprints'],
    [5, 4, 0, '', 'Introduction'],
    [6, 4, 2, '2', 'La Vision de Patmos'],
    [
        7,
        5,
        1,
        '2',
        'LE MYSTÈRE DE LA CROIX EST MAINTENANT RÉVÉLÉ - La chrétienté est une abnégation de soi',
    ],
    [8, 6, 0, '', 'Inleiding'],
    [9, 7, 0, '1', 'حجر'],
];

type SectionFixture = [chapterN: number, position: number, lineIndex: number, title: string];
const SECTIONS: SectionFixture[] = [
    [2, 0, 1, '^Revelation 1:1-20^'],
    [2, 1, 3, 'THE LORD’S DAY'],
    [6, 0, 1, 'Apocalypse 1.9-20'],
    [6, 1, 3, 'DANS L’ESPRIT AU JOUR DU SEIGNEUR'],
];

export function createBooksFixtureDb(): Database.Database {
    const db = new Database(':memory:');
    db.exec(SCHEMA_SQL);
    db.prepare('INSERT INTO books_revision VALUES (1, 7)').run();

    const insertLanguage = db.prepare(
        `INSERT INTO book_language (isar_id, code, id, index_name, is_rtl, native_title, revision,
         stemmers_supported, storage_bucket, title) VALUES (?, ?, ?, ?, 0, ?, 1, ?, 'bucket', ?)`,
    );
    for (const [n, code, title, stemmers] of LANGUAGES) {
        insertLanguage.run(
            languageId(n),
            code,
            `books-${code}`,
            `index-books-${code}`,
            title,
            stemmers,
            title,
        );
    }

    const insertPackage = db.prepare(
        `INSERT INTO book_package (language_isar_id, position, file, file_size, storage_path, title, type, url)
         VALUES (?, ?, ?, ?, ?, 'Text', ?, ?)`,
    );
    for (const [n, position, size, type] of PACKAGES) {
        const code = LANGUAGES.find(([candidate]) => candidate === n)![1];
        const file = position === 0 ? `index-books-${code}.zip` : `index-books-${code}-pdf.zip`;
        insertPackage.run(
            languageId(n),
            position,
            file,
            size,
            `production/books/v1/${file}`,
            type,
            `https://books.test/${file}`,
        );
    }

    const insertBook = db.prepare(
        'INSERT INTO book (isar_id, series_id, slug, title) VALUES (?, NULL, ?, ?)',
    );
    insertBook.run(1, 'church-ages', 'An Exposition Of The Seven Church Ages');
    insertBook.run(2, 'spiritual-building-stones', 'Spiritual Building Stones');
    insertBook.run(4, 'footprints', 'Footprints On The Sands Of Time');

    const insertTitle = db.prepare(
        `INSERT INTO book_title (isar_id, chapter_name, key, short_chapter_name, surfaces, title,
         book_isar_id, language_isar_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const [n, bookId, languageN, title, chapterName, shortName, surfaces] of TITLES) {
        insertTitle.run(
            titleId(n),
            chapterName,
            `k${n}`,
            shortName,
            surfaces,
            title,
            bookId,
            languageId(languageN),
        );
    }

    const insertChapter = db.prepare(
        'INSERT INTO book_chapter (isar_id, chapter_index, idx, key, title, book_title_isar_id) VALUES (?, ?, ?, ?, ?, ?)',
    );
    for (const [n, titleN, idx, label, title] of CHAPTERS) {
        insertChapter.run(chapterId(n), label, idx, `c${n}`, title, titleId(titleN));
    }

    const insertSection = db.prepare(
        'INSERT INTO book_chapter_section (chapter_isar_id, position, line_index, title) VALUES (?, ?, ?, ?)',
    );
    for (const [chapterN, position, lineIndex, title] of SECTIONS) {
        insertSection.run(chapterId(chapterN), position, lineIndex, title);
    }

    return db;
}

export interface BookLineFixture {
    bookId: number;
    chapter: number;
    lineIndex: number;
    kind: number;
    content: string;
}

export const EN_BOOK_LINES: BookLineFixture[] = [
    { bookId: 1, chapter: 1, lineIndex: 1, kind: 1, content: '^Revelation 1:1-20^' },
    {
        bookId: 1,
        chapter: 1,
        lineIndex: 2,
        kind: 0,
        content: 'The revelation of Jesus Christ, which God gave unto Him.',
    },
    { bookId: 1, chapter: 1, lineIndex: 3, kind: 1, content: 'THE LORD’S DAY' },
    {
        bookId: 1,
        chapter: 1,
        lineIndex: 4,
        kind: 0,
        content: 'John was in the Spirit on *the Lord’s day* and heard the revelation.',
    },
    {
        bookId: 1,
        chapter: 0,
        lineIndex: 1,
        kind: 0,
        content:
            'Though this volume will concern itself with the revelation of the Seven Church Ages.',
    },
    {
        bookId: 2,
        chapter: 0,
        lineIndex: 1,
        kind: 2,
        content: '^Exodus 12:13, “...and when I see the blood, I will pass over you...”^',
    },
    {
        bookId: 2,
        chapter: 0,
        lineIndex: 2,
        kind: 0,
        content:
            'Love, joy, peace... ^(Gal. 5:22-23).^ ~[Desperation - 63-0901E]~ The token is the revelation.',
    },
    {
        bookId: 4,
        chapter: 0,
        lineIndex: 1,
        kind: 0,
        content: 'Footprints of the revelation in another book.',
    },
];

export const FR_BOOK_LINES: BookLineFixture[] = [
    { bookId: 1, chapter: 2, lineIndex: 1, kind: 1, content: 'Apocalypse 1.9-20' },
    {
        bookId: 1,
        chapter: 2,
        lineIndex: 2,
        kind: 0,
        content: 'Moi Jean, votre frère, j’étais dans l’île appelée Patmos.',
    },
    { bookId: 1, chapter: 2, lineIndex: 3, kind: 1, content: 'DANS L’ESPRIT AU JOUR DU SEIGNEUR' },
    {
        bookId: 1,
        chapter: 2,
        lineIndex: 4,
        kind: 0,
        content: 'Le Saint-Esprit révèle l’Église, à 30 milles ~[50 kilomètres—N.D.T.]~ des côtes.',
    },
    {
        bookId: 2,
        chapter: 1,
        lineIndex: 1,
        kind: 0,
        content: '*Nous sommes nés de l’Église* par la puissance de Dieu. ~[Le Signe - 63-0901M]~',
    },
    {
        bookId: 2,
        chapter: 1,
        lineIndex: 2,
        kind: 0,
        content: 'Que sont ces Nicolaïtes? *C´est* ce qui s ´est passé à Pergame.',
    },
    { bookId: 4, chapter: 0, lineIndex: 1, kind: 0, content: 'L’Église dans un autre livre.' },
];

/** Writes a small book index with the same schema as the published packs. */
export function writeBookIndex(
    dir: string,
    langCode: string,
    stemmer: string,
    lines: BookLineFixture[],
): void {
    mkdirSync(dir, { recursive: true });
    const stemTokenizer = `${langCode}_stem`;
    const builder = new SchemaBuilder();
    for (const field of [
        'book_id',
        'chapter_index',
        'line_index',
        'content_kind',
        'translation_id',
    ]) {
        builder.addUnsignedField(field, { stored: true, indexed: true, fast: true });
    }
    for (const field of ['section_index', 'paragraph_index']) {
        builder.addUnsignedField(field, { stored: true, indexed: false, fast: true });
    }
    builder.addTextField('unstemmed_content', { stored: true, indexOption: 'position' });
    builder.addTextField('stemmed_content', {
        stored: true,
        indexOption: 'position',
        tokenizerName: stemTokenizer,
    });
    const index = new Index(builder.build(), dir, false);
    index.registerTokenizer(
        stemTokenizer,
        new TextAnalyzerBuilder(TokenizerStatic.simple())
            .filter(FilterStatic.lowercase())
            .filter(FilterStatic.stemmer(stemmer))
            .build(),
    );
    const writer = index.writer(15_000_000, 1);
    for (const line of lines) {
        const doc = new Document();
        doc.addUnsigned('book_id', line.bookId);
        doc.addUnsigned('chapter_index', line.chapter);
        doc.addUnsigned('section_index', 0);
        doc.addUnsigned('paragraph_index', line.lineIndex);
        doc.addUnsigned('line_index', line.lineIndex);
        doc.addUnsigned('content_kind', line.kind);
        doc.addUnsigned('translation_id', 0);
        doc.addText('unstemmed_content', line.content);
        doc.addText('stemmed_content', line.content);
        writer.addDocument(doc);
    }
    writer.commit();
    writer.waitMergingThreads();
}

export function createTempDir(prefix: string): { path: string; cleanup: () => void } {
    const path = mkdtempSync(join(tmpdir(), prefix));
    return {
        path,
        cleanup: () =>
            rmSync(path, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }),
    };
}

/** A minimal stored (uncompressed) zip, enough for yauzl. */
export function buildZip(entries: Array<{ name: string; data?: Buffer | string }>): Buffer {
    const locals: Buffer[] = [];
    const centrals: Buffer[] = [];
    let offset = 0;
    for (const entry of entries) {
        const name = Buffer.from(entry.name, 'utf8');
        const data = Buffer.from(entry.data ?? '');
        const crc = crc32(data);
        const local = Buffer.alloc(30);
        local.writeUInt32LE(0x04034b50, 0);
        local.writeUInt16LE(20, 4);
        local.writeUInt16LE(0x0800, 6);
        local.writeUInt32LE(crc, 14);
        local.writeUInt32LE(data.length, 18);
        local.writeUInt32LE(data.length, 22);
        local.writeUInt16LE(name.length, 26);
        locals.push(local, name, data);

        const central = Buffer.alloc(46);
        central.writeUInt32LE(0x02014b50, 0);
        central.writeUInt16LE(20, 4);
        central.writeUInt16LE(20, 6);
        central.writeUInt16LE(0x0800, 8);
        central.writeUInt32LE(crc, 16);
        central.writeUInt32LE(data.length, 20);
        central.writeUInt32LE(data.length, 24);
        central.writeUInt16LE(name.length, 28);
        central.writeUInt32LE(offset, 42);
        centrals.push(central, name);
        offset += local.length + name.length + data.length;
    }
    const centralSize = centrals.reduce((total, part) => total + part.length, 0);
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0);
    end.writeUInt16LE(entries.length, 8);
    end.writeUInt16LE(entries.length, 10);
    end.writeUInt32LE(centralSize, 12);
    end.writeUInt32LE(offset, 16);
    return Buffer.concat([...locals, ...centrals, end]);
}
