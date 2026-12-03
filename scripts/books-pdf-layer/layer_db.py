"""The PDF layer tables in books.sqlite."""

TABLES = ('book_pdf_layer', 'book_pdf_chapter', 'book_pdf_mark', 'book_pdf_reference')

SCHEMA = '''
CREATE TABLE book_pdf_layer (
    language_code TEXT NOT NULL, book_id INTEGER NOT NULL,
    pack_storage_path TEXT NOT NULL, pack_file_size TEXT NOT NULL,
    PRIMARY KEY (language_code, book_id)
) WITHOUT ROWID;
CREATE TABLE book_pdf_chapter (
    book_id INTEGER NOT NULL, language_code TEXT NOT NULL, chapter_idx INTEGER NOT NULL,
    display_number TEXT, pdf_title TEXT, start_page TEXT, end_page TEXT,
    PRIMARY KEY (book_id, language_code, chapter_idx)
) WITHOUT ROWID;
CREATE TABLE book_pdf_mark (
    book_id INTEGER NOT NULL, language_code TEXT NOT NULL, chapter_idx INTEGER NOT NULL,
    line_index INTEGER NOT NULL, mark TEXT NOT NULL, char_offset INTEGER NOT NULL,
    value TEXT NOT NULL, cite_ordinal INTEGER,
    PRIMARY KEY (language_code, book_id, chapter_idx, line_index, mark, char_offset, value)
) WITHOUT ROWID;
CREATE TABLE book_pdf_reference (
    language_code TEXT NOT NULL, chapter_idx INTEGER NOT NULL, n INTEGER NOT NULL,
    title TEXT, date TEXT, location TEXT, raw TEXT NOT NULL,
    PRIMARY KEY (language_code, chapter_idx, n)
) WITHOUT ROWID;
'''

BOOK_OF_STONE_REFERENCES = 2


def has_layer(db):
    names = {r[0] for r in db.execute("SELECT name FROM sqlite_master WHERE type = 'table'")}
    return set(TABLES) <= names


def read_book(db, code, book_id):
    """All layer rows of one language and book, or None when that book has no layer."""
    if not has_layer(db):
        return None
    layer = db.execute('SELECT pack_storage_path, pack_file_size FROM book_pdf_layer WHERE language_code = ? AND book_id = ?', (code, book_id)).fetchone()
    if layer is None:
        return None
    chapters = db.execute('SELECT chapter_idx, display_number, pdf_title, start_page, end_page FROM book_pdf_chapter WHERE language_code = ? AND book_id = ? ORDER BY chapter_idx', (code, book_id)).fetchall()
    marks = db.execute('SELECT chapter_idx, line_index, mark, char_offset, value, cite_ordinal FROM book_pdf_mark WHERE language_code = ? AND book_id = ? ORDER BY 1, 2, 4, 3, 5', (code, book_id)).fetchall()
    refs = []
    if book_id == BOOK_OF_STONE_REFERENCES:
        refs = db.execute('SELECT chapter_idx, n, title, date, location, raw FROM book_pdf_reference WHERE language_code = ? ORDER BY 1, 2', (code,)).fetchall()
    return dict(pack=tuple(layer), chapters=[tuple(r) for r in chapters], marks=[tuple(r) for r in marks], references=[tuple(r) for r in refs])


def rows_from_result(result):
    """The table rows of a freshly built book (see church_ages.build / building_stones.build)."""
    chapters = sorted((c['idx'], c['display_number'], c['pdf_title'], c['start_page'], c['end_page']) for c in result['chapters'])
    marks = sorted(result['marks'], key=lambda m: (m[0], m[1], m[3], m[2], m[4]))
    refs = sorted((idx, r['n'], r['title'], r['date'], r['location'], r['raw']) for idx, r in result['references'])
    return dict(chapters=chapters, marks=marks, references=refs)


def write(db, books):
    """Replace the layer tables with `books`: {(code, book_id): rows with pack=(storage_path, file_size)}."""
    for table in TABLES:
        db.execute(f'DROP TABLE IF EXISTS {table}')
    db.executescript(SCHEMA)
    for (code, book_id), rows in sorted(books.items()):
        db.execute('INSERT INTO book_pdf_layer VALUES (?, ?, ?, ?)', (code, book_id, *rows['pack']))
        db.executemany('INSERT INTO book_pdf_chapter VALUES (?, ?, ?, ?, ?, ?, ?)', [(book_id, code, *c) for c in rows['chapters']])
        db.executemany('INSERT INTO book_pdf_mark VALUES (?, ?, ?, ?, ?, ?, ?, ?)', [(book_id, code, *m) for m in rows['marks']])
        db.executemany('INSERT INTO book_pdf_reference VALUES (?, ?, ?, ?, ?, ?, ?)', [(code, *r) for r in rows['references']])
    db.commit()
