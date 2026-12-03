"""Church Ages (book 1): printed pages, paragraph numbers and heading positions from 1.pdf."""
from collections import Counter

import quality as Q
import glyph_map
from align import Alignment
from marks import heading_moves, page_marks, page_tops, paragraph_numbers, printed_paragraph_numbers
from pdf_extract import extract_church_ages
from text_tokens import mask_citations, tokens

BOOK_ID = 1
START_PROBE_TOKENS = 8


def folio_offset(folios):
    """Printed page = pdf page index + offset. Returns (offset, share of numbered pages that agree)."""
    offsets = Counter(f - pno for pno, f in enumerate(folios) if f is not None)
    if not offsets:
        return None, 0.0
    offset, agree = offsets.most_common(1)[0]
    return offset, agree / sum(offsets.values())


def _label_pages(paragraphs, offset):
    def label(pno):
        return str(pno + offset) if offset is not None and pno + offset >= 1 else None
    for para in paragraphs:
        para['page'] = label(para['pno'])
        for line in para['lines']:
            line['page'] = label(line['pno'])


def _body_start_page(paragraphs, first_rows):
    """Skip the front matter (cover, title, contents): start at the page where the book's first words are printed."""
    probe = []
    for row in first_rows:
        probe += tokens(mask_citations(row['text']))
        if len(probe) >= 40:
            break
    grams = {tuple(probe[k:k + START_PROBE_TOKENS]) for k in range(max(0, len(probe) - START_PROBE_TOKENS + 1))}
    for para in paragraphs:
        toks = tokens(' '.join(line['text'] for line in para['lines']))
        if any(tuple(toks[k:k + START_PROBE_TOKENS]) in grams for k in range(len(toks))):
            return para['pno']
    return 0


def _sequence_share(numbers):
    pairs = list(zip(numbers, numbers[1:]))
    return sum(1 for a, b in pairs if b == a + 1) / len(pairs) if pairs else 0.0


def build(pdf_path, chapters):
    """chapters: [dict(idx, label, rows)] in reading order. Returns (rows for the layer or None, report)."""
    ext = extract_church_ages(pdf_path)
    offset, folio_agreement = folio_offset(ext['folios'])
    if folio_agreement < Q.MIN_FOLIO_AGREEMENT:
        offset = None
    _label_pages(ext['paragraphs'], offset)
    start = _body_start_page(ext['paragraphs'], [r for ch in chapters for r in ch['rows']])
    paragraphs = [p for p in ext['paragraphs'] if p['pno'] >= start]
    lines, owner = [], []
    for ch in chapters:
        for row in ch['rows']:
            lines.append(row)
            owner.append(ch['idx'])
    al, glyphs = glyph_map.realign(lines, paragraphs, Alignment(lines, paragraphs))
    tops = page_tops(al)
    report = dict(pdf_pages=ext['pages'], folio_offset=offset, folio_agreement=round(folio_agreement, 4), glyphs_remapped=len(glyphs), chapters=[])
    out_chapters, marks, parnum_rows = [], [], []
    for ch in chapters:
        ids = [li for li, idx in enumerate(owner) if idx == ch['idx']]
        row, chapter_marks, crep = _chapter(al, ch, ids, tops)
        out_chapters.append(row)
        marks += chapter_marks
        report['chapters'].append(crep)
        parnum_rows.append((ch, paragraph_numbers(al, ids), printed_paragraph_numbers(al, ids)))
    marks += _paragraph_number_marks(parnum_rows, lines, report)
    numbered = [c for c in report['chapters'] if c['pages_ok'] is not None]
    passing = sum(1 for c in numbered if c['pages_ok'])
    report['chapters_with_pages'] = f'{passing}/{len(numbered)}'
    report['page_marks'] = sum(1 for m in marks if m[2] == 'page')
    report['heading_moves'] = sum(1 for m in marks if m[2] == 'heading')
    report['word_match'] = round(al.matched_ratio(range(len(lines))), 4)
    if offset is None or not numbered or passing / len(numbered) < Q.MIN_CHAPTERS_WITH_PAGES:
        report['rejected'] = 'no printed page numbers' if offset is None else 'page marks below threshold'
        return None, report
    return dict(book_id=BOOK_ID, chapters=out_chapters, marks=marks, references=[]), report


def _chapter(al, ch, ids, tops):
    """The chapter row, its page and heading marks, and its report."""
    lines = al.lines
    word_match = al.matched_ratio(ids)
    trusted = word_match >= Q.MIN_CHAPTER_WORD_MATCH
    moves = heading_moves(al, ids) if trusted else {}
    pmarks, backwards = page_marks(al, [li for li in ids if li not in moves], tops)
    pages_ok = bool(pmarks) and trusted and Q.page_marks_trusted(pmarks, backwards)
    pages = [al.B[al.a2b[i]]['page'] for li in ids for i in al.line_tokens(li) if al.a2b[i] >= 0 and al.B[al.a2b[i]]['page'] is not None]
    row = dict(idx=ch['idx'], display_number=ch['label'], pdf_title=None,
               start_page=pmarks[0]['page'] if pages_ok else None, end_page=str(max(map(int, pages))) if pages_ok else None)
    marks = [(ch['idx'], lines[m['li']]['line_index'], 'page', m['char'], m['page'], None) for m in pmarks] if pages_ok else []
    marks += [(ch['idx'], lines[li]['line_index'], 'heading', 0, str(lines[target]['line_index']), None) for li, target in moves.items()]
    report = dict(idx=ch['idx'], label=ch['label'], lines=len(ids), word_match=round(word_match, 4), page_marks=len(pmarks),
                  page_marks_exact=sum(1 for m in pmarks if m['drift'] == 0), page_marks_on_page_top_word=sum(1 for m in pmarks if m['top_word']),
                  page_marks_max_drift=max((m['drift'] for m in pmarks), default=0), backwards=backwards, heading_moves=len(moves),
                  pages_ok=pages_ok if pmarks else None)
    return row, marks, report


def _paragraph_number_marks(parnum_rows, lines, report):
    placed = [p for _, pnums, _ in parnum_rows for p in pnums]
    printed = sum(n for _, _, n in parnum_rows)
    sequence = [p['n'] for _, pnums, _ in parnum_rows for p in pnums]
    share_in_sequence = _sequence_share(sequence)
    share_placed = len(placed) / printed if printed else 0.0
    report['paragraph_numbers_printed'] = printed
    report['paragraph_numbers_placed'] = len(placed)
    report['paragraph_numbers_in_sequence'] = round(share_in_sequence, 4)
    accepted = (len(placed) >= Q.MIN_PARAGRAPH_NUMBERS and share_in_sequence >= Q.MIN_PARAGRAPH_NUMBERS_IN_SEQUENCE
                and share_placed >= Q.MIN_PARAGRAPH_NUMBERS_PLACED)
    report['paragraph_numbers_accepted'] = accepted
    if not accepted:
        return []
    return [(ch['idx'], lines[p['li']]['line_index'], 'paragraph_number', p['char'], str(p['n']), None) for ch, pnums, _ in parnum_rows for p in pnums]
