"""Inputs of the layer: the catalogue in books.sqlite, the text packs and the PDF packs (only the needed PDFs, by HTTP range)."""
import io
import json
import os
import re
import shutil
import subprocess
import time
import urllib.error
import urllib.request
import zipfile

PDF_PACK_URL = 'https://s3.eu-central-1.wasabisys.com/the-message-app/production/books/v1/index-books-{code}-pdf.zip'
USER_AGENT = 'wmb-table-books-pdf-layer'
BOOK_IDS = (1, 2)
EMPTY_PACK_SIZE = re.compile(r'^0(\.0+)?\s*MB$', re.I)
RANGE_CHUNK = 1 << 20
# Fixed local file header (30 bytes) plus room for its extra field.
LOCAL_HEADER_SLACK = 30 + 1024
DUMP_SCRIPT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'dump-book-pack.mjs')


def catalogue(db):
    """Languages whose text pack is not empty, with the books whose title offers both text and PDF."""
    out = {}
    query = '''
        SELECT l.code, p.storage_path, p.file_size, p.url
        FROM book_language l JOIN book_package p ON p.language_isar_id = l.isar_id
        WHERE p.type = '["text"]' ORDER BY l.code'''
    for code, storage_path, file_size, url in db.execute(query):
        if EMPTY_PACK_SIZE.match((file_size or '').strip()):
            continue
        out[code] = dict(code=code, storage_path=storage_path, file_size=file_size, url=url, books={})
    titles = '''
        SELECT l.code, b.isar_id, bt.isar_id, bt.surfaces
        FROM book_title bt JOIN book b ON b.isar_id = bt.book_isar_id JOIN book_language l ON l.isar_id = bt.language_isar_id'''
    for code, book_id, title_id, surfaces in db.execute(titles):
        kinds = set(json.loads(surfaces or '[]'))
        if code not in out or book_id not in BOOK_IDS or not {'text', 'pdf'} <= kinds:
            continue
        chapters = db.execute('SELECT idx, chapter_index, title FROM book_chapter WHERE book_title_isar_id = ? ORDER BY idx', (title_id,)).fetchall()
        out[code]['books'][book_id] = [dict(idx=idx, label=label or '', title=title) for idx, label, title in chapters]
    return {code: lang for code, lang in out.items() if lang['books']}


def _request(url, headers=None, method='GET', attempts=4):
    headers = {'User-Agent': USER_AGENT, **(headers or {})}
    for attempt in range(attempts):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=headers, method=method), timeout=120) as response:
                return response.status, dict(response.headers), response.read() if method != 'HEAD' else b''
        except urllib.error.HTTPError as error:
            if error.code in (403, 404):
                return error.code, dict(error.headers), b''
            if attempt == attempts - 1:
                raise
        except (urllib.error.URLError, TimeoutError, ConnectionError):
            if attempt == attempts - 1:
                raise
        time.sleep(2 * (attempt + 1))
    raise RuntimeError(f'unreachable: {url}')


def remote_identity(url):
    """(etag, length) of a remote file, or None when it does not exist."""
    status, headers, _ = _request(url, method='HEAD')
    if status != 200:
        return None
    lower = {k.lower(): v for k, v in headers.items()}
    return dict(etag=lower.get('etag', '').strip('"'), length=int(lower.get('content-length', 0)))


class HttpRangeFile(io.RawIOBase):
    """A seekable read-only view of a remote file, fetched by HTTP range requests in blocks."""

    def __init__(self, url, length):
        self.url, self.length, self.pos = url, length, 0
        self.block_start, self.block = 0, b''
        self.requests = 0

    def seekable(self):
        return True

    def readable(self):
        return True

    def tell(self):
        return self.pos

    def seek(self, offset, whence=io.SEEK_SET):
        base = {io.SEEK_SET: 0, io.SEEK_CUR: self.pos, io.SEEK_END: self.length}[whence]
        self.pos = max(0, base + offset)
        return self.pos

    def fetch(self, start, end):
        end = min(end, self.length)
        status, _, body = _request(self.url, headers={'Range': f'bytes={start}-{end - 1}'})
        if status != 206 or len(body) != end - start:
            raise IOError(f'range request {start}-{end} on {self.url} returned {status} with {len(body)} bytes')
        self.requests += 1
        self.block_start, self.block = start, body

    def read(self, size=-1):
        if size is None or size < 0:
            size = self.length - self.pos
        size = min(size, self.length - self.pos)
        if size <= 0:
            return b''
        inside = self.block_start <= self.pos and self.pos + size <= self.block_start + len(self.block)
        if not inside:
            self.fetch(self.pos, self.pos + max(size, RANGE_CHUNK))
        offset = self.pos - self.block_start
        data = self.block[offset:offset + size]
        self.pos += len(data)
        return data

    def readinto(self, buffer):
        data = self.read(len(buffer))
        buffer[:len(data)] = data
        return len(data)


def _needed_member(name, books):
    if 1 in books and name == 'pdf/1.pdf':
        return True
    return 2 in books and re.fullmatch(r'pdf/2/\d+\.pdf', name) is not None


def read_json(path):
    try:
        with open(path) as fh:
            return json.load(fh)
    except (OSError, ValueError):
        return None


def write_json(path, data):
    with open(path, 'w') as fh:
        json.dump(data, fh, ensure_ascii=False, indent=1)


def fetch_pdfs(code, books, identity, cache_dir, log):
    """Extract 1.pdf and 2/*.pdf of a PDF pack into <cache>/<code>/pdf, by range requests unless the zip is already cached."""
    lang_dir = os.path.join(cache_dir, code)
    pdf_dir = os.path.join(lang_dir, 'pdf')
    marker = os.path.join(lang_dir, 'pdf-source.json')
    wanted = dict(identity, books=sorted(books))
    if read_json(marker) == wanted:
        return pdf_dir
    local_zip = os.path.join(cache_dir, f'index-books-{code}-pdf.zip')
    url = PDF_PACK_URL.format(code=code)
    remote = None
    if os.path.exists(local_zip) and os.path.getsize(local_zip) == identity['length']:
        source = open(local_zip, 'rb')
    else:
        source = remote = HttpRangeFile(url, identity['length'])
    shutil.rmtree(pdf_dir, ignore_errors=True)
    count = 0
    with source, zipfile.ZipFile(source) as archive:
        for info in archive.infolist():
            if info.is_dir() or not _needed_member(info.filename, books):
                continue
            if remote is not None:
                remote.fetch(info.header_offset, info.header_offset + LOCAL_HEADER_SLACK + len(info.filename.encode()) + info.compress_size)
            target = os.path.join(lang_dir, *info.filename.split('/'))
            os.makedirs(os.path.dirname(target), exist_ok=True)
            with archive.open(info) as member, open(target, 'wb') as out:
                shutil.copyfileobj(member, out)
            count += 1
    log(f'{code}: {count} PDFs from ' + (f'{url} in {remote.requests} range requests' if remote else local_zip))
    write_json(marker, wanted)
    return pdf_dir


def fetch_text_rows(lang, cache_dir, log):
    """Rows of books 1 and 2 of the text pack: dict(book_id, chapter_index, line_index, content_kind, text)."""
    lang_dir = os.path.join(cache_dir, lang['code'])
    rows_path = os.path.join(lang_dir, 'text-rows.json')
    marker = os.path.join(lang_dir, 'text-source.json')
    wanted = dict(storage_path=lang['storage_path'], file_size=lang['file_size'])
    cached = read_json(rows_path)
    if cached is not None and read_json(marker) == wanted:
        return cached
    os.makedirs(lang_dir, exist_ok=True)
    status, _, body = _request(lang['url'])
    if status != 200:
        raise IOError(f'text pack {lang["url"]} returned {status}')
    index_dir = os.path.join(lang_dir, 'text-index')
    shutil.rmtree(index_dir, ignore_errors=True)
    os.makedirs(index_dir)
    with zipfile.ZipFile(io.BytesIO(body)) as archive:
        for info in archive.infolist():
            name = os.path.basename(info.filename)
            if info.is_dir() or not name or name.startswith('.tantivy-'):
                continue
            with archive.open(info) as member, open(os.path.join(index_dir, name), 'wb') as out:
                shutil.copyfileobj(member, out)
    subprocess.run(['node', DUMP_SCRIPT, index_dir, rows_path], check=True)
    shutil.rmtree(index_dir, ignore_errors=True)
    log(f'{lang["code"]}: text pack {lang["file_size"]} dumped')
    write_json(marker, wanted)
    return read_json(rows_path)
