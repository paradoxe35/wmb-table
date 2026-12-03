import type { HighlightRange } from './types';
import {
    isScriptureOrEmphasisMarker,
    markupSegmentsToPlainText,
    scanMarkup,
    type MarkupDialect,
    type MarkupInsertion,
    type MarkupSegment,
} from './text-markup';

/**
 * A book line's markup (see `MarkupSegment`): `~[…]~` insertions are kept as typed, in the style
 * around them, and a book line never spans lines.
 */
export type BookMarkupSegment = MarkupSegment;

const INSERTION_PATTERN = /~\[(.*?)\]~/g;

function findInsertions(text: string): MarkupInsertion[] {
    return Array.from(text.matchAll(INSERTION_PATTERN), (match) => ({
        start: match.index,
        end: match.index + match[0].length,
        innerStart: match.index + 2,
        inner: match[1],
    }));
}

const BOOK_DIALECT: MarkupDialect = {
    findInsertions,
    markupInsideInsertions: false,
    isDroppedCharacter: (text, index) => isScriptureOrEmphasisMarker(text[index]),
};

function scanBookMarkup(text: string) {
    return scanMarkup(text, BOOK_DIALECT);
}

/**
 * The French source often types an acute accent for an apostrophe, sometimes with a stray
 * space on one side ("C´est", "L ´Armure", "c´ était"). Between two letters (markup aside)
 * it can only be an apostrophe; anywhere else it is a quote or a damaged line and stays.
 */
const ACUTE_APOSTROPHE = /(?<=\p{L}[*^]*) ?´ ?(?=[*^]*\p{L})/gu;
const APOSTROPHE = '’';

interface NormalizedBookText {
    text: string;
    /** `offsets[i]` is the normalised offset of raw offset `i` (length is raw length + 1). */
    offsets: number[] | null;
}

function normalizeWithOffsets(raw: string): NormalizedBookText {
    if (!raw.includes('´')) return { text: raw, offsets: null };

    const offsets: number[] = new Array(raw.length + 1);
    let text = '';
    let copied = 0;
    const copyUpTo = (end: number) => {
        for (; copied < end; copied++) {
            offsets[copied] = text.length;
            text += raw[copied];
        }
    };

    for (const match of raw.matchAll(ACUTE_APOSTROPHE)) {
        copyUpTo(match.index);
        for (; copied < match.index + match[0].length; copied++) offsets[copied] = text.length;
        text += APOSTROPHE;
    }
    copyUpTo(raw.length);
    offsets[raw.length] = text.length;
    return { text, offsets };
}

/** The line as it should read: what every book path (view, search, AI) works on. */
export function normalizeBookText(text: string): string {
    return normalizeWithOffsets(text).text;
}

export function parseBookMarkup(text: string): BookMarkupSegment[] {
    return scanBookMarkup(normalizeBookText(text)).segments;
}

export function bookMarkupToPlainText(text: string): string {
    return markupSegmentsToPlainText(parseBookMarkup(text));
}

/** Maps offsets measured on the raw marked-up line onto `bookMarkupToPlainText(text)`. */
export function createBookPlainOffsetMapper(text: string): (rawOffset: number) => number {
    const normalized = normalizeWithOffsets(text);
    const { plainOffsets } = scanBookMarkup(normalized.text);
    return (offset) => {
        const raw = Math.min(Math.max(offset, 0), text.length);
        return plainOffsets[normalized.offsets ? normalized.offsets[raw] : raw];
    };
}

/** Maps ranges measured on the raw marked-up line onto `bookMarkupToPlainText(text)`. */
export function mapBookMarkupRangesToPlain(
    text: string,
    ranges: HighlightRange[],
): HighlightRange[] {
    const toPlain = createBookPlainOffsetMapper(text);
    return ranges
        .map((range) => ({ start: toPlain(range.start), end: toPlain(range.end) }))
        .filter((range) => range.end > range.start);
}

/** The plain-text range of the line's `ordinal`-th `~[…]~` insertion (0-based), brackets included. */
export function findBookInsertionRange(text: string, ordinal: number): HighlightRange | null {
    const normalized = normalizeWithOffsets(text).text;
    const insertion = findInsertions(normalized)[ordinal];
    if (!insertion) return null;
    const { plainOffsets } = scanBookMarkup(normalized);
    return { start: plainOffsets[insertion.start], end: plainOffsets[insertion.end] };
}
