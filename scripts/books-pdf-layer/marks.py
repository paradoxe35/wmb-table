"""Turn an alignment into layer marks: printed pages, paragraph numbers, heading positions and footnotes."""
import re

from text_tokens import mask_citations, tokens

HEADING_KIND = 1
OPENING_CHARS = re.compile(r'[^\w\s~]')
CLOSING_CHARS = set('.,;:!?»”"’\')]…^*')


def mark_position(al, token):
    """(pack line, char offset into the raw line) just before `token`, stepping back over opening quotes and markup."""
    li = al.A[token]['line']
    if token == al.ameta[li]['first']:
        return li, 0
    raw = al.lines[li]['text']
    start = al.A[token]['s']
    while start > 0 and OPENING_CHARS.fullmatch(raw[start - 1]):
        start -= 1
    return li, start


def position_after(al, token):
    """Char offset just after `token` and the punctuation that closes it ('meaning.' then the marker)."""
    li = al.A[token]['line']
    raw = al.lines[li]['text']
    end = al.A[token]['e']
    while end < len(raw) and raw[end] in CLOSING_CHARS:
        end += 1
    # A marker after a sentence the pack ends with a citation goes with that citation.
    next_word = len(raw) - len(raw[end:].lstrip())
    if raw.startswith('~[', next_word):
        return li, next_word
    return li, end


def page_tops(al):
    tops = {}
    for j, tok in enumerate(al.B):
        if tok['page'] is not None:
            tops.setdefault(tok['page'], j)
    return tops


def _locate_page_start(al, gap, prev_token, token, top):
    """Where in the unaligned pack tokens `gap` (between two aligned tokens) the printed page starting at PDF token `top` begins.

    Returns (token, drift): drift is 0 when the spot is certain, else how many words it may be off."""
    if not gap:
        return token, 0
    before = top - al.a2b[prev_token] - 1
    after = al.a2b[token] - top
    if before <= 0:
        return gap[0], 0
    if after <= 0:
        return token, 0
    if len(gap) == before + after:
        return gap[before], 0
    return gap[min(len(gap) - 1, round(len(gap) * before / (before + after)))], len(gap)


def page_marks(al, line_ids, tops):
    """One mark per printed page change over the pack lines `line_ids` (in reading order).

    Returns (marks, backwards): a mark is dict(li, char, page, drift, first, top_word); top_word tells whether the pack
    word at the mark is the first word printed on that page (an independent check); backwards counts labels that go back."""
    seq = [i for li in line_ids for i in al.line_tokens(li)]
    marks = []
    backwards = 0
    prev_pos = prev_page = None
    for pos, i in enumerate(seq):
        j = al.a2b[i]
        if j < 0 or al.B[j]['page'] is None:
            continue
        page = al.B[j]['page']
        if page != prev_page:
            top_word = True
            if prev_pos is None:
                token, drift, first = seq[0], 0, True
            else:
                first = False
                top = tops[page]
                if top <= al.a2b[seq[prev_pos]] or (marks and int(page) <= int(marks[-1]['page'])):
                    backwards += 1
                token, drift = _locate_page_start(al, seq[prev_pos + 1:pos], seq[prev_pos], i, top)
                top_word = al.A[token]['t'] == al.B[top]['t']
            li, char = mark_position(al, token)
            marks.append(dict(li=li, char=char, page=page, drift=drift, first=first, top_word=top_word))
        prev_pos, prev_page = pos, page
    return marks, backwards


def _heading_paragraph_candidates(al, want):
    out = []
    for pi, para in enumerate(al.bparas):
        if para['last'] - para['first'] == len(want) and [t['t'] for t in al.B[para['first']:para['last']]] == want:
            out.append(pi)
    return out


def heading_moves(al, line_ids):
    """Headings the PDF prints before another pack line than the pack does: dict(li -> target li)."""
    in_chapter = set(line_ids)
    heading_paras = set()
    for li in line_ids:
        if al.lines[li]['content_kind'] == HEADING_KIND:
            want = tokens(mask_citations(al.lines[li]['text']).replace('^', ' ').replace('*', ' '))
            heading_paras.update(_heading_paragraph_candidates(al, want))
    moves = {}
    prev_b = -1
    for pos, li in enumerate(line_ids):
        row = al.lines[li]
        toks = list(al.line_tokens(li))
        aligned = [al.a2b[i] for i in toks if al.a2b[i] >= 0]
        if row['content_kind'] == HEADING_KIND and toks:
            want = tokens(mask_citations(row['text']).replace('^', ' ').replace('*', ' '))
            cands = _heading_paragraph_candidates(al, want)
            in_place = len(aligned) == len(toks) and al.B[aligned[0]]['para'] in cands
            if cands and not in_place:
                here = al.B[prev_b]['para'] if prev_b >= 0 else 0
                ranked = sorted(cands, key=lambda c: abs(c - here))
                best = ranked[0]
                unambiguous = len(ranked) == 1 or abs(ranked[1] - here) > 2 * abs(best - here) + 2
                target = _line_after_headings(al, best + 1, heading_paras)
                next_line = line_ids[pos + 1] if pos + 1 < len(line_ids) else None
                if unambiguous and target is not None and target in in_chapter and target != li and target != next_line:
                    moves[li] = target
        if aligned:
            prev_b = aligned[-1]
    return moves


def _line_after_headings(al, pi, heading_paras):
    """The first non-heading pack line opening PDF paragraph pi or later: a title printed over its
    Scripture reference heading belongs before the text both introduce, not before that reference.
    A heading the pack stores elsewhere may not align, so the chapter's heading paragraphs are skipped too."""
    while pi < len(al.bparas):
        if pi not in heading_paras:
            li = _line_opening_paragraph(al, pi)
            if li is None or al.lines[li]['content_kind'] != HEADING_KIND:
                return li
        pi += 1
    return None


def _line_opening_paragraph(al, pi):
    """The pack line that starts exactly with PDF paragraph pi, if any."""
    if pi >= len(al.bparas):
        return None
    para = al.bparas[pi]
    if para['last'] <= para['first']:
        return None
    i = al.b2a[para['first']]
    if i < 0:
        return None
    li = al.A[i]['line']
    return li if al.ameta[li]['first'] == i else None


def paragraph_numbers(al, line_ids):
    """Printed paragraph numbers whose paragraph starts exactly at a pack token: list of dict(li, char, n)."""
    in_chapter = set(line_ids)
    out = []
    for para in al.bparas:
        if para.get('parnum') is None or para['last'] <= para['first']:
            continue
        i = al.b2a[para['first']]
        if i < 0 or al.A[i]['line'] not in in_chapter:
            continue
        li, char = mark_position(al, i)
        out.append(dict(li=li, char=char, n=para['parnum']))
    return out


def printed_paragraph_numbers(al, line_ids):
    """How many numbered PDF paragraphs fall inside these pack lines (their aligned text), placed or not."""
    in_chapter = set(line_ids)
    count = 0
    for pi, para in enumerate(al.bparas):
        if para.get('parnum') is None:
            continue
        j = al.first_aligned_in_paragraph(pi)
        if j is not None and al.A[al.b2a[j]]['line'] in in_chapter:
            count += 1
    return count
