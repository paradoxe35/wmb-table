"""Build the PDF layer (printed pages, paragraph numbers, footnotes, Reference lists, heading positions) into books.sqlite.

Usage:
  python3 -I scripts/books-pdf-layer/build.py [--db resources/database/books.sqlite] [--cache tmp/books-pdf]
      [--previous <books.sqlite the layer was last built into>] [--languages en,fr] [--force] [--jobs 4]
      [--pylib <dir holding pymupdf>] [--report <out.json>]

A language and book is rebuilt only when its text pack, its PDF pack or the builder changed (see sources.json);
otherwise its rows are copied from --previous (default: --db itself).
"""
import argparse
import json
import os
import shutil
import sqlite3
import sys
from collections import defaultdict
from concurrent.futures import ProcessPoolExecutor

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
REPO = os.path.dirname(os.path.dirname(HERE))
# Bump when a change to the builder changes its output, so every language is rebuilt.
LAYER_VERSION = 1
MANIFEST = os.path.join(HERE, 'sources.json')


def parse_args():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--db', default=os.path.join(REPO, 'resources', 'database', 'books.sqlite'))
    parser.add_argument('--cache', default=os.path.join(REPO, 'tmp', 'books-pdf'))
    parser.add_argument('--previous')
    parser.add_argument('--languages', help='comma-separated codes to (re)consider; the others keep their previous rows')
    parser.add_argument('--force', action='store_true', help='rebuild even when the sources did not change')
    parser.add_argument('--jobs', type=int, default=min(4, os.cpu_count() or 1))
    parser.add_argument('--pylib')
    parser.add_argument('--report')
    return parser.parse_args()


def _use_pylib(pylib):
    if pylib and pylib not in sys.path:
        sys.path.insert(0, pylib)


def log(message):
    print(message, flush=True)


def build_language(code, lang, pdf_identity, cache, pylib):
    """Runs in a worker: fetch the packs and build every candidate book of one language."""
    _use_pylib(pylib)
    import building_stones
    import church_ages
    import layer_db
    import sources

    pdf_dir = sources.fetch_pdfs(code, set(lang['books']), pdf_identity, cache, log)
    rows = sources.fetch_text_rows(lang, cache, log)
    by_chapter = defaultdict(list)
    for row in rows:
        by_chapter[(row['book_id'], row['chapter_index'])].append(row)
    results = {}
    for book_id, catalogue_chapters in sorted(lang['books'].items()):
        chapters = [dict(ch, rows=by_chapter[(book_id, ch['idx'])]) for ch in catalogue_chapters if by_chapter.get((book_id, ch['idx']))]
        if book_id == church_ages.BOOK_ID:
            path = os.path.join(pdf_dir, '1.pdf')
            result, report = church_ages.build(path, chapters) if os.path.exists(path) and chapters else (None, dict(rejected='no 1.pdf or no text'))
        else:
            stone_dir = os.path.join(pdf_dir, '2')
            paths = {int(name[:-4]): os.path.join(stone_dir, name) for name in os.listdir(stone_dir) if name[:-4].isdigit()} if os.path.isdir(stone_dir) else {}
            result, report = building_stones.build(paths, chapters) if paths and chapters else (None, dict(rejected='no stone PDFs or no text'))
        table_rows = None
        if result is not None:
            table_rows = layer_db.rows_from_result(result)
            table_rows['pack'] = (lang['storage_path'], lang['file_size'])
        results[book_id] = (table_rows, report)
        log(f'{code} book {book_id}: {"layer" if table_rows else "no layer"} ({report.get("rejected", "accepted")})')
    return code, results


def _read_manifest():
    try:
        with open(MANIFEST) as fh:
            data = json.load(fh)
    except (OSError, ValueError):
        return {}
    return data.get('languages', {}) if data.get('version') == LAYER_VERSION else {}


def _summary(report):
    keys = ('rejected', 'folio_offset', 'folio_agreement', 'word_match', 'page_marks', 'heading_moves', 'paragraph_numbers_placed',
            'paired', 'pack_chapters', 'stones_with_layer_share', 'footnotes_placed_share')
    out = {k: report[k] for k in keys if k in report}
    if 'totals' in report:
        out.update(report['totals'])
    return out


def main():
    args = parse_args()
    _use_pylib(args.pylib)
    import layer_db
    import sources
    from validate import validate

    previous_path = args.previous or args.db
    previous = sqlite3.connect(f'file:{previous_path}?mode=ro', uri=True)
    target = sqlite3.connect(args.db)
    catalogue = sources.catalogue(target)
    selected = set(args.languages.split(',')) if args.languages else set(catalogue)
    manifest = _read_manifest()
    new_manifest = {}
    books = {}
    pending = {}
    for code, lang in catalogue.items():
        pack = (lang['storage_path'], lang['file_size'])
        old = manifest.get(code, {})
        if code not in selected:
            if old:
                new_manifest[code] = old
            for book_id in lang['books']:
                kept = layer_db.read_book(previous, code, book_id)
                if kept and kept['pack'] == pack:
                    books[(code, book_id)] = kept
            continue
        pdf_identity = sources.remote_identity(sources.PDF_PACK_URL.format(code=code))
        text_identity = dict(storage_path=lang['storage_path'], file_size=lang['file_size'])
        new_manifest[code] = dict(text=text_identity, pdf=pdf_identity, books={})
        if pdf_identity is None:
            log(f'{code}: no PDF pack')
            continue
        unchanged = not args.force and old.get('text') == text_identity and old.get('pdf') == pdf_identity
        reused = {}
        for book_id in lang['books']:
            status = old.get('books', {}).get(str(book_id)) if unchanged else None
            kept = layer_db.read_book(previous, code, book_id)
            if status and status.get('layer') and kept and kept['pack'] == pack:
                reused[book_id] = (kept, status)
            elif status and not status.get('layer'):
                reused[book_id] = (None, status)
        if len(reused) == len(lang['books']):
            for book_id, (kept, status) in reused.items():
                new_manifest[code]['books'][str(book_id)] = status
                if kept:
                    books[(code, book_id)] = kept
            log(f'{code}: sources unchanged, layer kept')
            continue
        pending[code] = (lang, pdf_identity)

    reports = {}
    with ProcessPoolExecutor(max_workers=max(1, args.jobs)) as pool:
        futures = [pool.submit(build_language, code, lang, pdf, args.cache, args.pylib) for code, (lang, pdf) in pending.items()]
        for future in futures:
            code, results = future.result()
            reports[code] = {}
            for book_id, (table_rows, report) in results.items():
                reports[code][book_id] = report
                new_manifest[code]['books'][str(book_id)] = dict(layer=table_rows is not None, **_summary(report))
                if table_rows is not None:
                    books[(code, book_id)] = table_rows

    if args.report:
        with open(args.report, 'w') as fh:
            json.dump(reports, fh, ensure_ascii=False, indent=1)
    before = {key: layer_db.read_book(previous, *key) for key in set(books) | _layer_keys(previous, layer_db)}
    changed = any(_comparable(before.get(key)) != _comparable(books.get(key)) for key in before)
    in_target = {key: layer_db.read_book(target, *key) for key in set(books) | _layer_keys(target, layer_db)}
    target_differs = any(_comparable(in_target.get(key)) != _comparable(books.get(key)) for key in in_target)
    target.close()
    previous.close()
    if target_differs:
        _write_validated(args.db, books, args.cache, layer_db, validate)
        log(f'wrote the layer for {len(books)} language/book pairs into {args.db}')
    else:
        log('layer unchanged')
    manifest_changed = new_manifest != manifest
    # Written as Prettier formats it, so the format check stays clean.
    with open(MANIFEST, 'w') as fh:
        json.dump(dict(version=LAYER_VERSION, languages=new_manifest), fh, ensure_ascii=False, indent=4, sort_keys=True)
        fh.write('\n')
    if os.environ.get('GITHUB_OUTPUT'):
        with open(os.environ['GITHUB_OUTPUT'], 'a') as fh:
            fh.write(f'changed={"true" if changed or manifest_changed else "false"}\n')


def _layer_keys(db, layer_db):
    if not layer_db.has_layer(db):
        return set()
    return {(code, book) for code, book in db.execute('SELECT language_code, book_id FROM book_pdf_layer')}


def _comparable(rows):
    if rows is None:
        return None
    return (tuple(rows['pack']), tuple(map(tuple, rows['chapters'])), tuple(map(tuple, rows['marks'])), tuple(map(tuple, rows['references'])))


def _write_validated(db_path, books, cache, layer_db, validate):
    staging = db_path + '.layer-tmp'
    shutil.copyfile(db_path, staging)
    try:
        db = sqlite3.connect(staging)
        layer_db.write(db, books)
        problems = validate(db, _cached_pack_rows(cache, {code for code, _ in books}, db))
        if problems:
            for problem in problems[:50]:
                log(f'invalid: {problem}')
            raise SystemExit(f'{len(problems)} layer problems; {db_path} left unchanged')
        db.execute('VACUUM')
        db.close()
        os.replace(staging, db_path)
    finally:
        if os.path.exists(staging):
            os.remove(staging)


def _cached_pack_rows(cache, codes, db):
    from sources import read_json
    from validate import text_packs
    packs = text_packs(db)
    out = {}
    for code in codes:
        source = read_json(os.path.join(cache, code, 'text-source.json'))
        rows = read_json(os.path.join(cache, code, 'text-rows.json'))
        if source and rows is not None and (source['storage_path'], source['file_size']) == packs.get(code):
            out[code] = rows
    return out


if __name__ == '__main__':
    main()
