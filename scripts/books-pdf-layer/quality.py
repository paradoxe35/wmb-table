"""Confidence thresholds. A family of marks is written for a chapter only when it passes; see specs/books.md."""

# A chapter's alignment is trusted when this share of its pack words is found in the PDF, in order.
MIN_CHAPTER_WORD_MATCH = 0.85
# Page changes placed by an unambiguous word correspondence, over all page changes of a chapter; the others
# must be at most this many words from the true spot.
MIN_PAGE_MARKS_EXACT = 0.95
MAX_PAGE_MARK_DRIFT = 3
# Printed folios that agree with the page offset of the edition.
MIN_FOLIO_AGREEMENT = 0.95
# Footnote markers of a Stone placed with confidence, over the markers its PDF prints.
MIN_FOOTNOTES_PLACED = 0.9
# A Stone pairs with a PDF when this share of its 5-word shingles is in that PDF (fr 101B: 0.73).
MIN_STONE_COVERAGE = 0.6
# Paragraph numbers are an edition feature only when many are printed and they count up 1, 2, 3…
MIN_PARAGRAPH_NUMBERS = 50
MIN_PARAGRAPH_NUMBERS_IN_SEQUENCE = 0.95
MIN_PARAGRAPH_NUMBERS_PLACED = 0.95
# Book level: the layer row is written only when the book passes these.
MIN_CHAPTERS_WITH_PAGES = 0.8
MIN_STONES_WITH_LAYER = 0.8
MIN_BOOK_FOOTNOTES_PLACED = 0.9
REFERENCE_MAX_CHARS = 400


def page_marks_trusted(marks, backwards):
    """The page marks of a chapter can be shown: labels only go up, almost all are exact and none drifts far."""
    later = [m for m in marks if not m['first']]
    exact = sum(1 for m in later if m['drift'] == 0)
    return backwards == 0 and (not later or exact / len(later) >= MIN_PAGE_MARKS_EXACT) and all(m['drift'] <= MAX_PAGE_MARK_DRIFT for m in later)
