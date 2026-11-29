"""Spiritual Building Stones (book 2): pair each pack chapter with its stone PDF, then place pages, footnotes and the Reference list."""
import difflib
import re
from collections import Counter

import glyph_map
import quality as Q
from align import Alignment, longest_increasing
from marks import mark_position, page_marks, page_tops, position_after
from pdf_extract import extract_stone
from text_tokens import mask_citations, tokens

BOOK_ID = 2
SHINGLE = 5
CITE_WINDOW = 3
SERMON_DATE = r'\d{2}-\d{4}[A-Z]?'
DOTTED_DATE = r'\d{2}[.-]\d{2}[.-](?:19)?\d{2}[^\W\d_]?'
REFERENCE = re.compile(r'^[„“"«\s]*(?P<title>.+?)[\s"”»“]*\(?(?P<date>' + SERMON_DATE + '|' + DOTTED_DATE + r')\)?[,\s]*(?P<loc>.*)$')
CITE_DATE = re.compile(SERMON_DATE)
DOTTED = re.compile(r'^(\d{2})[.-](\d{2})[.-](?:19)?(\d{2})([^\W\d_]?)$')
FIRST_SERMON_YEAR, LAST_SERMON_YEAR = 33, 65


def sermon_id(date):
    """The sermon id form '63-0901M' of a printed date; some editions print the day first ('20-08-50E')."""
    match = DOTTED.match(date)
    if not match:
        return date
    a, month, c, suffix = match.groups()
    # Only the Latin session letters (M, E, A, B…) are part of a sermon id; 'у'/'в' or 'վ' are translated ones.
    suffix = suffix if 'A' <= suffix <= 'Z' else ''
    if int(month) > 12:
        return None
    if FIRST_SERMON_YEAR <= int(c) <= LAST_SERMON_YEAR and int(a) <= 31:
        return f'{c}-{month}{a}{suffix}'
    if FIRST_SERMON_YEAR <= int(a) <= LAST_SERMON_YEAR and int(c) <= 31:
        return f'{a}-{month}{c}{suffix}'
    return None


def parse_reference(text):
    match = REFERENCE.match(text)
    if not match:
        return dict(title=None, date=None, location=None)
    return dict(title=match.group('title').strip(' "“”«»„,') or None, date=sermon_id(match.group('date')), location=match.group('loc').strip() or None)


def _shingles(toks):
    return {tuple(toks[i:i + SHINGLE]) for i in range(max(0, len(toks) - SHINGLE + 1))}


def label_number(label):
    match = re.match(r'^(\d+)', label or '')
    return int(match.group(1)) if match else None


def pair_chapters(chapters, stones):
    """chapter idx -> (stone number, coverage) when the chapter's best-matching PDF is the one its label names."""
    owners = {}
    stone_shingles = {}
    for number, stone in stones.items():
        stone_shingles[number] = _shingles([t for p in stone['paragraphs'] for ln in p['lines'] for t in tokens(ln['text'])])
        for s in stone_shingles[number]:
            owners.setdefault(s, set()).add(number)
    pairs = {}
    for ch in chapters:
        sh = _shingles([t for r in ch['rows'] for t in tokens(mask_citations(r['text']))])
        hits = Counter()
        for s in sh:
            for number in owners.get(s, ()):
                hits[number] += 1
        if not hits:
            continue
        number, count = hits.most_common(1)[0]
        coverage = count / len(sh)
        if number == label_number(ch['label']) and coverage >= Q.MIN_STONE_COVERAGE:
            pairs[ch['idx']] = (number, coverage)
    return pairs


def stone_page_offset(stone):
    """Printed page = pdf page index + offset, from the folios; None when the stone prints no usable numbers."""
    if stone['pages'] < 2 or not stone['folios']:
        return None
    offsets = Counter(f - pno for pno, f in stone['folios'].items())
    offset, agree = offsets.most_common(1)[0]
    numbered_pages = stone['pages'] - 1
    if agree / sum(offsets.values()) < Q.MIN_FOLIO_AGREEMENT or agree < 0.5 * numbered_pages:
        return None
    return offset


def _label_pages(stone, offset):
    for para in stone['paragraphs']:
        para['page'] = str(para['pno'] + offset) if offset is not None else None
        for line in para['lines']:
            line['page'] = str(line['pno'] + offset) if offset is not None else None


def _title_or_none(pdf_title, pack_title):
    if not pdf_title:
        return None
    a, b = tokens(pdf_title), tokens(pack_title or '')
    if not a or difflib.SequenceMatcher(None, a, b, autojunk=False).ratio() < 0.8:
        return None
    return re.sub(r'\s+', ' ', pdf_title).strip()


def _references(stone):
    """The printed Reference list when it counts 1, 2, 3… as printed; entries that print no text are left out."""
    refs = stone['refs']
    numbers = [r['n'] for r in refs]
    if not refs or numbers != list(range(1, len(refs) + 1)) or any(len(r['text']) > Q.REFERENCE_MAX_CHARS for r in refs):
        return [], 0
    listed = [r for r in refs if re.search(r'\w', r['text'])]
    return [dict(n=r['n'], raw=r['text'], **parse_reference(r['text'])) for r in listed], len(refs) - len(listed)


def _cite_agreement(cite_title, ref):
    """True when the citation and the Reference entry name the same sermon date, False when they differ, None when unknown.

    The session letter is compared only when the Reference prints one."""
    cite_date = CITE_DATE.search(cite_title or '')
    if not (ref and ref.get('date') and cite_date):
        return None
    cited, listed = cite_date.group(0), ref['date']
    return cited == listed or (listed == cited[:len(listed)] and len(listed) == 7)


def footnotes(al, refs):
    """Footnote marks: on the pack citation it stands for (cite_ordinal) or at the exact word it follows.

    Markers whose number breaks the 1, 2, 3… reading order (a misprint or a misplaced word) are left out."""
    by_n = {r['n']: r for r in refs}
    used_cites = set()
    out = []
    for marker in al.markers:
        j = marker['after']
        if j is None:
            leading = _leading_footnote(al, marker)
            if leading:
                out.append(leading)
            continue
        if j < 0:
            continue
        exact = al.b2a[j] >= 0
        k = j
        while k >= 0 and al.b2a[k] < 0 and al.B[k]['para'] == al.B[j]['para']:
            k -= 1
        if k < 0 or al.b2a[k] < 0:
            continue
        i = al.b2a[k]
        li = al.A[i]['line']
        near = [c for c in al.cites if c['line'] == li and i - 1 <= c['after'] <= i + CITE_WINDOW and (li, c['ordinal']) not in used_cites]
        cite = min(near, key=lambda c: abs(c['after'] - i)) if near else None
        agreement = _cite_agreement(cite['title'], by_n.get(marker['n'])) if cite else False
        if cite and (agreement or (exact and agreement is None)):
            used_cites.add((li, cite['ordinal']))
            out.append(dict(li=li, char=cite['s'], n=marker['n'], cite_ordinal=cite['ordinal']))
        elif exact:
            li, char = position_after(al, i)
            out.append(dict(li=li, char=char, n=marker['n'], cite_ordinal=None))
    return _in_numbering_order(out)


def _leading_footnote(al, marker):
    """Some editions (hye) print the marker before the excerpt: it stays at the start of the excerpt's first word."""
    j = marker['before']
    if j is None or al.B[j]['para'] != marker['para'] or al.b2a[j] < 0:
        return None
    li, char = mark_position(al, al.b2a[j])
    return dict(li=li, char=char, n=marker['n'], cite_ordinal=None)


def _in_numbering_order(notes):
    """Keep the footnotes whose first use of each number reads 1, 2, 3…; a later [n] may cite an earlier source again."""
    notes = sorted(notes, key=lambda f: (f['li'], f['char'], f['n']))
    while True:
        firsts = {}
        for k, f in enumerate(notes):
            firsts.setdefault(f['n'], k)
        ordered = sorted(firsts.items(), key=lambda item: item[1])
        kept = {k for k, _ in longest_increasing([(k, n) for n, k in ordered])}
        dropped = {k for _, k in ordered} - kept
        if not dropped:
            return notes
        notes = [f for k, f in enumerate(notes) if k not in dropped]


def build(stone_paths, chapters):
    """stone_paths: {stone number: path}; chapters: [dict(idx, label, title, rows)]."""
    stones = {n: extract_stone(p) for n, p in stone_paths.items()}
    pairs = pair_chapters(chapters, stones)
    report = dict(pack_chapters=len(chapters), pdfs=len(stones), paired=len(pairs), chapters=[],
                  unpaired_chapters=[ch['label'] for ch in chapters if ch['idx'] not in pairs],
                  unpaired_pdfs=sorted(set(stones) - {n for n, _ in pairs.values()}))
    out_chapters, marks, references = [], [], []
    totals = Counter()
    for ch in chapters:
        if ch['idx'] not in pairs:
            continue
        number, coverage = pairs[ch['idx']]
        stone = stones[number]
        offset = stone_page_offset(stone)
        _label_pages(stone, offset)
        rows = ch['rows']
        al, glyphs = glyph_map.realign(rows, stone['paragraphs'], Alignment(rows, stone['paragraphs']))
        totals['glyph_remapped_stones'] += bool(glyphs)
        ids = list(range(len(rows)))
        word_match = al.matched_ratio(ids)
        crep = dict(idx=ch['idx'], label=ch['label'], pdf=f'{number}.pdf', coverage=round(coverage, 3), word_match=round(word_match, 4))
        if word_match < Q.MIN_CHAPTER_WORD_MATCH:
            crep['rejected'] = 'word match'
            report['chapters'].append(crep)
            totals['rejected_chapters'] += 1
            continue
        pages_ok = False
        if offset is not None:
            pmarks, backwards = page_marks(al, ids, page_tops(al))
            exact = sum(1 for m in pmarks if m['drift'] == 0)
            pages_ok = Q.page_marks_trusted(pmarks, backwards)
            crep.update(page_marks=len(pmarks), page_marks_exact=exact, backwards=backwards)
            totals['page_marks'] += len(pmarks)
            totals['page_marks_exact'] += exact
            totals['page_marks_on_page_top_word'] += sum(1 for m in pmarks if m['top_word'])
            if pages_ok:
                marks += [(ch['idx'], rows[m['li']]['line_index'], 'page', m['char'], m['page'], None) for m in pmarks]
        refs, empty = _references(stone)
        totals['references_without_text'] += empty
        notes = footnotes(al, refs)
        printed = len(al.markers)
        placed_share = len(notes) / printed if printed else 1.0
        notes_ok = placed_share >= Q.MIN_FOOTNOTES_PLACED
        crep.update(pages_ok=pages_ok, footnotes_printed=printed, footnotes_placed=len(notes), footnotes_on_citation=sum(1 for f in notes if f['cite_ordinal'] is not None),
                    footnotes_ok=notes_ok, references=len(refs), references_printed=len(stone['refs']))
        totals['footnotes_printed'] += printed
        if notes_ok:
            totals['footnotes_placed'] += len(notes)
            marks += [(ch['idx'], rows[f['li']]['line_index'], 'footnote', f['char'], str(f['n']), f['cite_ordinal']) for f in notes]
        references += [(ch['idx'], r) for r in refs]
        totals['references'] += len(refs)
        totals['with_layer'] += 1
        out_chapters.append(dict(idx=ch['idx'], display_number=str(number), pdf_title=_title_or_none(stone['title'], ch.get('title')),
                                 start_page=str(offset) if pages_ok else None,
                                 end_page=str(stone['pages'] - 1 + offset) if pages_ok else None))
        report['chapters'].append(crep)
    report['totals'] = dict(totals)
    with_layer_share = totals['with_layer'] / len(chapters) if chapters else 0.0
    footnote_share = totals['footnotes_placed'] / totals['footnotes_printed'] if totals['footnotes_printed'] else 0.0
    report['stones_with_layer_share'] = round(with_layer_share, 4)
    report['footnotes_placed_share'] = round(footnote_share, 4)
    if with_layer_share < Q.MIN_STONES_WITH_LAYER or footnote_share < Q.MIN_BOOK_FOOTNOTES_PLACED:
        report['rejected'] = 'too few stones paired or footnotes placed'
        return None, report
    return dict(book_id=BOOK_ID, chapters=out_chapters, marks=marks, references=references), report
