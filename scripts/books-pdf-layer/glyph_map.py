"""Undo private font encodings (VGR hu/ro editions: 'Bákesságènk' = 'Békességünk', 'lumin°' = 'lumină').

The map is learned from a first alignment: a non-ASCII PDF character that almost always stands where the pack has
one other character is replaced by it, and the text is aligned again."""
from collections import Counter, defaultdict

from align import Alignment

MIN_OCCURRENCES = 20
MIN_SHARE = 0.9
GOOD_MATCH = 0.97
WORD_EDGES = set('.,;:!?"\'«»“”„‘’()[]{}^*~/-–—…')


def _whole_word(text, start, end):
    """The token widened to the symbols glued to it: a misencoded letter ('lumin°') is not a word character."""
    while start > 0 and not text[start - 1].isspace() and text[start - 1] not in WORD_EDGES:
        start -= 1
    while end < len(text) and not text[end].isspace() and text[end] not in WORD_EDGES:
        end += 1
    return text[start:end]


def _word_pairs(al):
    """(PDF word, pack word) for aligned tokens and for same-size runs of unaligned tokens between them."""
    pairs = []

    def raw_pair(i, j):
        a, b = al.A[i], al.B[j]
        return _whole_word(al.bparas[b['para']]['masked'], b['s'], b['e']), _whole_word(al.lines[a['line']]['text'], a['s'], a['e'])

    prev_i = prev_j = -1
    for i, j in enumerate(al.a2b):
        if j < 0:
            continue
        gap_a, gap_b = range(prev_i + 1, i), range(prev_j + 1, j)
        if 0 < len(gap_a) == len(gap_b):
            pairs += [raw_pair(x, y) for x, y in zip(gap_a, gap_b)]
        pairs.append(raw_pair(i, j))
        prev_i, prev_j = i, j
    return pairs


def learn(al):
    seen = defaultdict(Counter)
    for pdf_word, pack_word in _word_pairs(al):
        if len(pdf_word) != len(pack_word):
            continue
        for p, q in zip(pdf_word.lower(), pack_word.lower()):
            if ord(p) > 127:
                seen[p][q] += 1
    mapping = {}
    for char, targets in seen.items():
        target, count = targets.most_common(1)[0]
        total = sum(targets.values())
        if target != char and total >= MIN_OCCURRENCES and count / total >= MIN_SHARE:
            mapping[char] = target
            if char.upper() != char and len(char.upper()) == 1:
                mapping[char.upper()] = target.upper()
    return mapping


def apply(paragraphs, mapping):
    table = str.maketrans(mapping)
    for para in paragraphs:
        for line in para['lines']:
            line['text'] = line['text'].translate(table)


def realign(lines, paragraphs, al):
    """A better alignment after undoing a private font encoding, and the map used ({} when none was needed)."""
    if al.matched_ratio(range(len(lines))) >= GOOD_MATCH:
        return al, {}
    mapping = learn(al)
    if not mapping:
        return al, {}
    apply(paragraphs, mapping)
    return Alignment(lines, paragraphs), mapping
