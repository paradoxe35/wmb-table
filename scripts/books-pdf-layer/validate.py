"""Invariants of the PDF layer in books.sqlite, checked against the catalogue and, when given, the pack lines.

Usage: python3 -I scripts/books-pdf-layer/validate.py <books.sqlite> [<cache dir>]
"""
import os
import re
import sqlite3
import sys
from collections import defaultdict

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from sources import read_json  # noqa: E402
from text_tokens import CITATION  # noqa: E402

MARKS = {'page', 'paragraph_number', 'footnote', 'heading'}
HEADING_KIND = 1


def text_packs(db):
    return {code: (path, size) for code, path, size in db.execute(
        '''SELECT l.code, p.storage_path, p.file_size FROM book_language l
           JOIN book_package p ON p.language_isar_id = l.isar_id WHERE p.type = '["text"]' ''')}


def _chapters(db):
    out = defaultdict(set)
    for code, book_id, idx in db.execute(
            '''SELECT l.code, bt.book_isar_id, ch.idx FROM book_chapter ch
               JOIN book_title bt ON bt.isar_id = ch.book_title_isar_id JOIN book_language l ON l.isar_id = bt.language_isar_id'''):
        out[(code, book_id)].add(idx)
    return out


def _check_marks(code, book_id, idx, marks, lines, problems):
    where = f'{code} book {book_id} chapter {idx}'
    last_page = last_note = None
    notes_seen = set()
    for line_index, mark, offset, value, ordinal in marks:
        if mark not in MARKS:
            problems.append(f'{where}: unknown mark {mark}')
            continue
        if offset < 0:
            problems.append(f'{where} line {line_index}: negative offset')
        if not value.isdigit():
            problems.append(f'{where} line {line_index}: {mark} value {value!r} is not a number')
            continue
        if mark == 'page':
            if last_page is not None and int(value) <= last_page:
                problems.append(f'{where} line {line_index}: page {value} after page {last_page}')
            last_page = int(value)
        if mark == 'footnote' and int(value) not in notes_seen:
            if last_note is not None and int(value) <= last_note:
                problems.append(f'{where} line {line_index}: footnote {value} first used after {last_note}')
            notes_seen.add(int(value))
            last_note = int(value)
        if lines is None:
            continue
        row = lines.get(line_index)
        if row is None:
            problems.append(f'{where}: {mark} on missing line {line_index}')
            continue
        if offset > len(row['text']):
            problems.append(f'{where} line {line_index}: offset {offset} past the line end')
        if mark == 'footnote' and ordinal is not None:
            cites = list(CITATION.finditer(row['text']))
            if ordinal >= len(cites) or cites[ordinal].start() != offset:
                problems.append(f'{where} line {line_index}: footnote {value} cite_ordinal {ordinal} is not a citation at {offset}')
        if mark == 'heading':
            if row['content_kind'] != HEADING_KIND:
                problems.append(f'{where} line {line_index}: heading mark on a non-heading line')
            if int(value) not in lines:
                problems.append(f'{where} line {line_index}: heading moved before missing line {value}')


def validate(db, pack_rows=None):
    """pack_rows: {code: rows from the text pack} for the languages whose lines can be checked. Returns a list of problems."""
    problems = []
    packs = text_packs(db)
    chapters = _chapters(db)
    layers = {(code, book): (path, size) for code, book, path, size in db.execute('SELECT * FROM book_pdf_layer')}
    for (code, book), identity in layers.items():
        if packs.get(code) != identity:
            problems.append(f'{code} book {book}: layer built for pack {identity}, catalogue has {packs.get(code)}')
    chapter_rows = defaultdict(set)
    for book, code, idx in db.execute('SELECT book_id, language_code, chapter_idx FROM book_pdf_chapter'):
        chapter_rows[(code, book)].add(idx)
        if (code, book) not in layers:
            problems.append(f'{code} book {book}: chapter {idx} without a layer row')
        if idx not in chapters[(code, book)]:
            problems.append(f'{code} book {book}: chapter {idx} is not in the catalogue')
    marks = defaultdict(list)
    for book, code, idx, line_index, mark, offset, value, ordinal in db.execute('SELECT * FROM book_pdf_mark ORDER BY language_code, book_id, chapter_idx, line_index, char_offset, CAST(value AS INTEGER)'):
        marks[(code, book, idx)].append((line_index, mark, offset, value, ordinal))
    by_line = {}
    for code, rows in (pack_rows or {}).items():
        for r in rows:
            by_line.setdefault((code, r['book_id'], r['chapter_index']), {})[r['line_index']] = r
    for (code, book, idx), chapter_marks in marks.items():
        if idx not in chapter_rows[(code, book)]:
            problems.append(f'{code} book {book}: marks on chapter {idx} that has no chapter row')
        lines = by_line.get((code, book, idx)) if code in (pack_rows or {}) else None
        _check_marks(code, book, idx, chapter_marks, lines, problems)
    refs = defaultdict(list)
    for code, idx, n, title, raw in db.execute('SELECT language_code, chapter_idx, n, title, raw FROM book_pdf_reference ORDER BY 1, 2, 3'):
        refs[(code, idx)].append(n)
        if not (title or '').strip() and not re.search(r'\w', raw or ''):
            problems.append(f'{code} stone {idx}: reference [{n}] has no text')
    for (code, idx), numbers in refs.items():
        if idx not in chapter_rows[(code, 2)]:
            problems.append(f'{code}: references on stone {idx} that has no chapter row')
        if numbers[0] < 1:
            problems.append(f'{code} stone {idx}: reference number {numbers[0]}')
    return problems


def main():
    db = sqlite3.connect(f'file:{sys.argv[1]}?mode=ro', uri=True)
    pack_rows = {}
    if len(sys.argv) > 2:
        packs = text_packs(db)
        for code in sorted(os.listdir(sys.argv[2])):
            rows_path = os.path.join(sys.argv[2], code, 'text-rows.json')
            source = read_json(os.path.join(sys.argv[2], code, 'text-source.json'))
            if source and (source['storage_path'], source['file_size']) == packs.get(code) and os.path.exists(rows_path):
                pack_rows[code] = read_json(rows_path)
    problems = validate(db, pack_rows)
    for problem in problems[:50]:
        print(problem)
    print(f'{len(problems)} problems; lines checked for {len(pack_rows)} languages')
    sys.exit(1 if problems else 0)


if __name__ == '__main__':
    main()
