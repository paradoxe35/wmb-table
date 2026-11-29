"""Word tokens used to align pack text with PDF text, with their offsets in the source text."""
import re
import unicodedata

CITATION = re.compile(r'~\[(.*?)\]~')

TOKEN_RE = re.compile(r'[^\W_]+', re.UNICODE)
RUN_RE = re.compile(r"[\w'’`´ʼ\-‐‑]+", re.UNICODE)
# Scripts written without spaces: each character is a word, or alignment would see one token per sentence.
UNSPACED_SCRIPT = re.compile(r'([぀-ヿ㐀-䶿一-鿿豈-﫿가-힯])')


def normalize(text):
    text = unicodedata.normalize('NFKC', text)
    return text.replace('÷', 'œ').replace('½', ' ').replace(' ', ' ').replace(' ', ' ')


def tokens(text):
    text = normalize(text).lower()
    text = text.replace('œ', 'oe').replace('æ', 'ae')
    text = re.sub(r'[–—_…]', ' ', text)
    text = re.sub(r"[-‐‑'’`´ʼ]", '', text)
    text = ''.join(c for c in unicodedata.normalize('NFD', text) if unicodedata.category(c) != 'Mn')
    text = UNSPACED_SCRIPT.sub(r' \1 ', text)
    return TOKEN_RE.findall(text)


def token_spans(text):
    """Tokens with the (start, end) offsets of the run they come from in `text`."""
    out = []
    for run in RUN_RE.finditer(text):
        if UNSPACED_SCRIPT.search(run.group(0)):
            for k, char in enumerate(run.group(0)):
                for token in tokens(char):
                    out.append((token, run.start() + k, run.start() + k + 1))
            continue
        for token in tokens(run.group(0)):
            out.append((token, run.start(), run.end()))
    return out


def mask_citations(raw):
    """Blank out `~[…]~` citations, keeping every other offset of `raw` unchanged."""
    return CITATION.sub(lambda m: ' ' * len(m.group(0)), raw)
