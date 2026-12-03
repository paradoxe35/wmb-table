"""Word-level alignment of pack lines (token stream A) with PDF paragraphs (token stream B)."""
import difflib
import re
from bisect import bisect_left
from collections import Counter

from text_tokens import CITATION, mask_citations, token_spans

FOOTNOTE_MARKER = re.compile(r'\[(\d{1,2})\]')
SOFT_HYPHEN_END = re.compile(r'\w-$')
DIGIT_HYPHEN_END = re.compile(r'\d-$')
DIRECT_LIMIT = 4_000_000
GIVE_UP_LIMIT = 40_000_000


def _join_paragraph_lines(lines):
    text = ''
    starts = []
    for line in lines:
        piece = line['text'].strip()
        if not text:
            starts.append((0, line))
            text = piece
        elif SOFT_HYPHEN_END.search(text) and not DIGIT_HYPHEN_END.search(text) and piece[:1].islower():
            text = text[:-1]
            starts.append((len(text), line))
            text += piece
        elif text.endswith(('-', '—', '/')):
            starts.append((len(text), line))
            text += piece
        else:
            text += ' '
            starts.append((len(text), line))
            text += piece
    return text, starts


def pdf_stream(paragraphs):
    """Tokens carrying their page, the footnote markers [n] (anchored after a token) and paragraph metadata."""
    toks, markers, paras = [], [], []
    for pi, para in enumerate(paragraphs):
        text, starts = _join_paragraph_lines(para['lines'])
        masked = text
        marks = []
        for m in FOOTNOTE_MARKER.finditer(text):
            marks.append((m.start(), int(m.group(1))))
            masked = masked[:m.start()] + ' ' * (m.end() - m.start()) + masked[m.end():]
        offsets = [s for s, _ in starts]
        first = len(toks)
        for token, start, end in token_spans(masked):
            line = starts[max(0, bisect_left(offsets, start + 1) - 1)][1]
            toks.append(dict(t=token, para=pi, page=line['page'], pno=line['pno'], s=start, e=end))
        for pos, n in marks:
            before = [i for i in range(first, len(toks)) if toks[i]['e'] <= pos]
            if before:
                markers.append(dict(n=n, para=pi, after=before[-1], before=None))
                continue
            line_end = next((s for s in offsets if s > pos), len(text))
            opens_line = any(pos < toks[i]['s'] < line_end for i in range(first, len(toks)))
            # A marker alone on its line closes the previous paragraph; one followed by text opens this one.
            markers.append(dict(n=n, para=pi, after=None if opens_line else first - 1, before=first if opens_line else None))
        paras.append(dict(parnum=para.get('parnum'), masked=masked, first=first, last=len(toks), page=para['page'], pno=para['pno'],
                          big=para.get('big'), centered=para.get('centered'), allbold=para.get('allbold'), nlines=len(para['lines'])))
    return toks, markers, paras


def pack_stream(lines):
    """Tokens of the pack lines (offsets into the raw text, markup included) and the `~[…]~` citations."""
    toks, cites, meta = [], [], []
    for li, row in enumerate(lines):
        raw = row['text']
        first = len(toks)
        for token, start, end in token_spans(mask_citations(raw)):
            toks.append(dict(t=token, line=li, s=start, e=end))
        for ordinal, m in enumerate(CITATION.finditer(raw)):
            before = [i for i in range(first, len(toks)) if toks[i]['e'] <= m.start()]
            cites.append(dict(line=li, ordinal=ordinal, title=m.group(1), after=before[-1] if before else first - 1, s=m.start()))
        meta.append(dict(first=first, last=len(toks)))
    return toks, cites, meta


def _unique_ngrams(seq, lo, hi, n):
    counts = Counter(tuple(seq[i:i + n]) for i in range(lo, hi - n + 1))
    return {g for g, k in counts.items() if k == 1}


def longest_increasing(pairs):
    tails, prev, idx = [], [-1] * len(pairs), []
    for k, (_, j) in enumerate(pairs):
        p = bisect_left(tails, j)
        if p == len(tails):
            tails.append(j)
            idx.append(k)
        else:
            tails[p] = j
            idx[p] = k
        prev[k] = idx[p - 1] if p > 0 else -1
    out = []
    k = idx[-1] if idx else -1
    while k >= 0:
        out.append(pairs[k])
        k = prev[k]
    return out[::-1]


def align(a, b):
    """For each token of a, the index of the same token in b, or -1. Unique n-gram anchors, then difflib in the gaps."""
    a2b = [-1] * len(a)

    def matcher(alo, ahi, blo, bhi):
        if (ahi - alo) * (bhi - blo) > GIVE_UP_LIMIT:
            return
        sm = difflib.SequenceMatcher(None, a[alo:ahi], b[blo:bhi], autojunk=False)
        for block in sm.get_matching_blocks():
            for k in range(block.size):
                a2b[alo + block.a + k] = blo + block.b + k

    def rec(alo, ahi, blo, bhi, depth=0):
        if alo >= ahi or blo >= bhi:
            return
        if (ahi - alo) * (bhi - blo) <= DIRECT_LIMIT or depth > 6:
            matcher(alo, ahi, blo, bhi)
            return
        for n in (8, 6, 4):
            common = _unique_ngrams(a, alo, ahi, n) & _unique_ngrams(b, blo, bhi, n)
            if not common:
                continue
            bpos = {tuple(b[j:j + n]): j for j in range(blo, bhi - n + 1) if tuple(b[j:j + n]) in common}
            anchors = longest_increasing([(i, bpos[tuple(a[i:i + n])]) for i in range(alo, ahi - n + 1) if tuple(a[i:i + n]) in common])
            if not anchors:
                continue
            pa, pb = alo, blo
            for i, j in anchors:
                if i < pa or j < pb:
                    continue
                rec(pa, i, pb, j, depth + 1)
                for k in range(n):
                    a2b[i + k] = j + k
                pa, pb = i + n, j + n
            rec(pa, ahi, pb, bhi, depth + 1)
            return
        matcher(alo, ahi, blo, bhi)

    rec(0, len(a), 0, len(b))
    return a2b


class Alignment:
    def __init__(self, lines, paragraphs):
        self.lines = lines
        self.A, self.cites, self.ameta = pack_stream(lines)
        self.B, self.markers, self.bparas = pdf_stream(paragraphs)
        self.a2b = align([x['t'] for x in self.A], [x['t'] for x in self.B])
        self.b2a = [-1] * len(self.B)
        for i, j in enumerate(self.a2b):
            if j >= 0:
                self.b2a[j] = i

    def line_tokens(self, li):
        return range(self.ameta[li]['first'], self.ameta[li]['last'])

    def matched_ratio(self, line_indexes):
        total = matched = 0
        for li in line_indexes:
            for i in self.line_tokens(li):
                total += 1
                matched += self.a2b[i] >= 0
        return matched / total if total else 0.0

    def contiguous(self, i):
        """The pack token i and the one before it align to neighbouring PDF tokens."""
        return i > 0 and self.a2b[i] >= 0 and self.a2b[i - 1] == self.a2b[i] - 1

    def page_starts(self, li):
        """(token index, page) where the line's text starts and where it crosses into a new printed page."""
        out = []
        last = None
        for i in self.line_tokens(li):
            j = self.a2b[i]
            if j < 0:
                continue
            page = self.B[j]['page']
            if page != last:
                out.append((i, page))
            last = page
        return out

    def first_aligned_in_paragraph(self, pi):
        para = self.bparas[pi]
        for j in range(para['first'], para['last']):
            if self.b2a[j] >= 0:
                return j
        return None
