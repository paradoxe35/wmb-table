"""Turn an edition PDF into body paragraphs (with their printed page), and for a Stone its number and Reference list."""
import re
from collections import Counter

import pymupdf

from pdf_lines import page_lines, span_style

STONE_HEADER = re.compile(r'(Building[- ]?Stones?|Construction\s+Spirituel+e|Spirituel+e\s+de\s+Construction|Bausteine?|Bloques? Espiritual|Pedras? de Constru|Jiwe la kiroho|Mawe ya kiroho)\D{0,12}(?:No\.?|n°|N°|Nr\.?|N[ºo]\.?|#)?\s*(\d+)', re.I)
REFERENCE_HEADER = re.compile(r'^\s*(References?|R\s*[ée]f[ée]rences?|Quel\s?l?en(angaben?|nachweis)?|Referencias?|Referências?|Referenze|Riferimenti|Referin[țţ]e|Ссылки|Marejeo|Rejea|参考)\s*[:：]?\s*(?=\[\d|$)', re.I)
REFERENCE_ENTRY = re.compile(r'^\s*\[(\d+)\]\s*(.*)$')
FOOTNOTE_MARKER = re.compile(r'\[(\d{1,2})\]')
PAGE_NUMBER = re.compile(r'^[\s\-–—]*(\d{1,3})[\s\-–—]*$')
FOOTER_HINT = re.compile(r'(Rodewald|biblebelievers|compiled by|zusammengestellt|compilé|compilée|www\.|Schömberg|Friedenstr)', re.I)
CHAPTER_WORD = re.compile(r'^(CAP[IÍ]TULO|CHAPTER|CHAPITRE|KAPITEL)')
FOLIO_MARGIN = 70
SEPARATOR = re.compile(r'^[_\-–—=*]{5,}$')
MAX_WRAPPED_REFERENCE_LINES = 2
# Entry numbers as printed, including a lost bracket ('14] “Ahebri…”').
ENTRY_NUMBER = re.compile(r'^\s*\[?(\d{1,2})\]')
REFERENCE_DATE = re.compile(r'\d{2}-\d{4}|\d{2}[.-]\d{2}[.-]\d{2}')
MAX_HEADER_CHARS = 30
# The stone's own line above the compiler credit ('Հոգևոր-շինությանքար№ 10').
STONE_LINE = re.compile(r'(№|N[°ºo]\.?|No\.|Nr\.)\s*\d+\s*$')


def _read_pages(path):
    doc = pymupdf.open(path)
    pages = []
    sizes = Counter()
    for pno, page in enumerate(doc):
        lines = page_lines(page)
        for line in lines:
            sizes[line['size']] += len(line['text'].strip())
        pages.append(dict(pno=pno, H=page.rect.height, lines=lines))
    doc.close()
    body_size = sizes.most_common(1)[0][0] if sizes else 10
    return pages, body_size


def _is_folio(line, height):
    return PAGE_NUMBER.match(line['text'].strip()) is not None and (line['y'] < FOLIO_MARGIN or line['y'] > height - FOLIO_MARGIN)


def _stone_furniture(line, height, body_size):
    text = line['text'].strip()
    if _is_folio(line, height):
        return True
    if line['y'] < 48 and (line['size'] < body_size - 0.4 or STONE_HEADER.search(text)):
        return True
    return line['y'] > height - 30 and line['size'] < body_size - 0.4


def _take_paragraph_number(line, body_size):
    """VGR editions open a numbered paragraph with a small or bold number span ("87 Jesús le dijo…")."""
    spans = [s for s in line['spans'] if s['text'].strip()]
    if len(spans) < 2 or not re.fullmatch(r'\d{1,4}', spans[0]['text'].strip()):
        return
    number_span, next_span = spans[0], spans[1]
    marked = span_style(number_span)[0] or number_span['size'] < body_size - 0.8
    if marked and next_span['bbox'][0] - number_span['bbox'][2] < 30 and not span_style(next_span)[0]:
        line['parnum'] = int(number_span['text'].strip())
        line['spans'] = [s for s in line['spans'] if s is not number_span]
        line['text'] = line['text'].replace(number_span['text'].strip(), '', 1).lstrip()
        line['x0'] = next_span['bbox'][0]


def _page_margins(body_lines, body_size):
    by_page = {}
    for pno, _, line in body_lines:
        by_page.setdefault(pno, []).append(line)
    lefts, rights = {}, {}
    for pno, lines in by_page.items():
        xs = Counter(round(ln['x0']) for ln in lines if ln['size'] >= body_size - 0.5)
        if xs:
            top = max(xs.values())
            lefts[pno] = min((x for x, n in xs.items() if n >= max(2, 0.25 * top)), default=min(xs))
        else:
            lefts[pno] = min(round(ln['x0']) for ln in lines)
        ends = sorted(ln['x1'] for ln in lines)
        rights[pno] = ends[int(len(ends) * 0.8)]
    return lefts, rights


def build_paragraphs(body_lines, body_size):
    """body_lines: (pdf page index, printed page label, line). Groups lines into printed paragraphs."""
    for _, _, line in body_lines:
        _take_paragraph_number(line, body_size)
    lefts, rights = _page_margins(body_lines, body_size)
    indents = Counter(round(ln['x0'] - lefts[pno]) for pno, _, ln in body_lines if 6 < ln['x0'] - lefts[pno] < 40)
    para_indent = indents.most_common(1)[0][0] if indents else None
    paragraphs = []
    prev = cur = None
    for pno, label, line in body_lines:
        left = lefts[pno]
        big = line['size'] > body_size * 1.25
        indent = line['x0'] - left
        centered = indent > 25 and abs((line['x0'] + line['x1']) / 2 - (left + rights[pno]) / 2) < 12 and line['x1'] < rights[pno] - 15
        all_bold = all(span_style(s)[0] for s in line['spans'] if s['text'].strip())
        if cur is None or line.get('parnum') is not None:
            start = True
        else:
            prev_pno, _, prev_line = prev
            same_page = prev_pno == pno
            gap = line['y'] - prev_line['y'] if same_page else 0
            prev_short = prev_line['x1'] < rights[prev_pno] - 30
            if big or cur['big']:
                start = not (big and cur['big'] and same_page and gap < line['size'] * 1.6)
            elif indent > 6 and (not same_page or line['x0'] - prev_line['x0'] > 6 or prev_short):
                start = True
            elif para_indent is not None and abs(indent - para_indent) <= 2 and abs(prev_line['x0'] - lefts[prev_pno] - para_indent) <= 2:
                start = True
            elif same_page and gap > line['size'] * 1.75:
                start = True
            elif prev_short and re.search(r'[.!?:»"”)\]]\s*$', prev_line['text']) and (centered or cur['centered']):
                start = True
            else:
                start = cur['centered'] and not centered
        if start:
            cur = dict(pno=pno, page=label, lines=[], big=big, centered=centered, allbold=all_bold, parnum=line.get('parnum'))
            paragraphs.append(cur)
        else:
            cur['allbold'] = cur['allbold'] and all_bold
        cur['lines'].append(dict(pno=pno, page=label, text=line['text']))
        prev = (pno, label, line)
    return paragraphs


def _parse_reference_lines(ref_lines):
    joined = ''
    for text in ref_lines:
        joined = joined + text if joined.endswith('-') else (f'{joined} {text}' if joined else text)
    refs = []
    for piece in re.split(r'(?=\[\d{1,2}\])', joined):
        match = REFERENCE_ENTRY.match(piece)
        if not match:
            continue
        # A number out of turn is a body marker that strayed onto the list's line ('… par. 36 [12]'): the list ends.
        if int(match.group(1)) != len(refs) + 1:
            break
        refs.append(dict(n=int(match.group(1)), text=match.group(2).strip(' ;/')))
    return refs


def _footer_start(texts):
    """The compiler credit ('compiled by Gerd Rodewald…') and what follows it, with the rule and stone line above it."""
    for k, text in enumerate(texts):
        if FOOTER_HINT.search(text):
            while k > 0 and (SEPARATOR.match(texts[k - 1]) or STONE_LINE.search(texts[k - 1]) or STONE_HEADER.search(texts[k - 1]) and not REFERENCE_ENTRY.match(texts[k - 1])):
                k -= 1
            return k
    return len(texts)


def reference_list(texts):
    """(first line, end, has header) of the Reference list, or None.

    The list is the last run of entries counting up from [1] ('Referenze:', 'Chifaniziro:' or no header above it),
    each wrapped on at most a couple of lines. A lone '[1].' closing a paragraph of prose is not a list."""
    for k in range(len(texts) - 1, -1, -1):
        header = REFERENCE_HEADER.match(texts[k])
        if not header:
            continue
        same_line = REFERENCE_ENTRY.match(texts[k][header.end():])
        first = k if same_line else k + 1
        if first < len(texts) and REFERENCE_ENTRY.match(texts[first][header.end():] if same_line else texts[first]):
            return k, _list_end(texts, first)[0], True
    for k in range(len(texts) - 1, -1, -1):
        match = REFERENCE_ENTRY.match(texts[k])
        if not match or match.group(1) != '1':
            continue
        list_end, entries = _list_end(texts, k)
        if entries < 2 and not REFERENCE_DATE.search(texts[k]):
            continue
        above = texts[k - 1].strip() if k > 0 else ''
        has_header = above.endswith((':', '：')) and len(above.split()) <= 3 and len(above) <= MAX_HEADER_CHARS
        return (k - 1 if has_header else k), list_end, has_header
    return None


def _list_end(texts, first):
    """End of the entries starting at `first`, and how many entries were counted."""
    last_number, entries, last_entry, wrapped = 0, 0, first, 0
    for k in range(first, len(texts)):
        match = ENTRY_NUMBER.match(texts[k])
        if match and int(match.group(1)) > last_number:
            last_number, entries, last_entry, wrapped = int(match.group(1)), entries + 1, k, 0
            continue
        wrapped += 1
        if wrapped > MAX_WRAPPED_REFERENCE_LINES:
            return last_entry + 1, entries
    return len(texts), entries


def extract_stone(path):
    pages, body_size = _read_pages(path)
    number = None
    title_lines, kept, folios = [], [], {}
    for page in pages:
        for line in page['lines']:
            text = line['text'].strip()
            if _is_folio(line, page['H']):
                folios[page['pno']] = int(PAGE_NUMBER.match(text).group(1))
                continue
            if number is None and page['pno'] == 0:
                match = STONE_HEADER.search(text)
                if match:
                    number = int(match.group(2))
                    continue
            if _stone_furniture(line, page['H'], body_size):
                continue
            if page['pno'] == 0 and line['size'] > body_size * 1.35 and not kept:
                title_lines.append(text)
                continue
            kept.append((page['pno'], line))
    texts = [line['text'].strip() for _, line in kept]
    footer = _footer_start(texts)
    found = reference_list(texts[:footer])
    refs = []
    body_end = footer
    if found is not None:
        start, list_end, has_header = found
        ref_texts = texts[start:list_end]
        if has_header:
            ref_texts[0] = REFERENCE_HEADER.sub('', ref_texts[0]).strip()
            if ref_texts[0].endswith((':', '：')) and not REFERENCE_ENTRY.match(ref_texts[0]):
                ref_texts = ref_texts[1:]
        refs = _parse_reference_lines([t for t in ref_texts if t])
        body_end = start
    body = [(pno, pno + 1, line) for pno, line in kept[:body_end]]
    return dict(pages=len(pages), number=number, title=' '.join(title_lines), folios=folios,
                paragraphs=build_paragraphs(body, body_size) if body else [], refs=refs)


def _is_running_head(line):
    text = line['text'].strip()
    letters = [c for c in text if c.isalpha()]
    caps = not letters or sum(c.isupper() for c in letters) / len(letters) > 0.9
    return line['y'] < 40 or (line['y'] < 52 and caps and len(text) < 80 and not CHAPTER_WORD.match(text))


def _folio_in_head(text):
    match = PAGE_NUMBER.match(text) or re.match(r'^(\d{1,3})\s+\D', text) or re.search(r'\D\s+(\d{1,3})$', text)
    return match.group(1) if match else None


def extract_church_ages(path):
    """Paragraphs carry the pdf page index; the printed label is fixed later from the folio offset."""
    pages, body_size = _read_pages(path)
    body = []
    folios = []
    for page in pages:
        folio = None
        for line in page['lines']:
            if _is_running_head(line):
                folio = folio or _folio_in_head(line['text'].strip())
        for line in page['lines']:
            if _is_running_head(line):
                continue
            match = PAGE_NUMBER.match(line['text'].strip())
            if match and line['y'] > page['H'] - 60:
                folio = folio or match.group(1)
                continue
            body.append((page['pno'], None, line))
        folios.append(int(folio) if folio else None)
    return dict(pages=len(pages), folios=folios, paragraphs=build_paragraphs(body, body_size) if body else [])
