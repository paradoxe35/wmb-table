import type { HighlightRange } from './types';

/**
 * Book lines carry a light markup: `^…^` Scripture, `*…*` emphasis and `~[…]~` a bracketed
 * insertion, which is a sermon citation when it ends with " - <sermon id>" (`~[The Token - 64-0208]~`)
 * and a translator's note otherwise (`~[50 kilomètres—N.D.T.]~`).
 *
 * Every segment's `text` is exactly what it contributes to the plain text, so offsets into
 * `bookMarkupToPlainText` (highlights, search ranges) line up with the rendered segments.
 */
export type BookMarkupSegment =
    | { type: 'text'; text: string }
    | { type: 'emphasis'; text: string }
    | { type: 'scripture'; text: string; emphasis: boolean }
    | { type: 'citation'; text: string; label: string; title: string; sermonId: string };

const SCRIPTURE_MARKER = '^';
const EMPHASIS_MARKER = '*';
const INSERTION_PATTERN = /~\[(.*?)\]~/g;
const SERMON_CITATION_PATTERN = /^(.*\S)\s+-\s+(\d{2}-\d{4}[A-Z]?)$/;

interface Insertion {
    start: number;
    end: number;
    innerStart: number;
    inner: string;
}

interface ScanResult {
    segments: BookMarkupSegment[];
    /** `plainOffsets[i]` is the plain-text offset of raw offset `i` (length is raw length + 1). */
    plainOffsets: number[];
}

function findInsertions(text: string): Insertion[] {
    return Array.from(text.matchAll(INSERTION_PATTERN), (match) => ({
        start: match.index,
        end: match.index + match[0].length,
        innerStart: match.index + 2,
        inner: match[1],
    }));
}

function isInsideInsertion(index: number, insertions: Insertion[]): boolean {
    return insertions.some((insertion) => index >= insertion.start && index < insertion.end);
}

/** An odd marker count means one marker has no partner; the last one is dropped rather than left to run to the end of the line. */
function findPairedMarkers(text: string, marker: string, insertions: Insertion[]): Set<number> {
    const positions: number[] = [];
    for (let index = text.indexOf(marker); index !== -1; index = text.indexOf(marker, index + 1)) {
        if (!isInsideInsertion(index, insertions)) positions.push(index);
    }
    if (positions.length % 2 === 1) positions.pop();
    return new Set(positions);
}

function isMarkerCharacter(character: string): boolean {
    return character === SCRIPTURE_MARKER || character === EMPHASIS_MARKER;
}

function styleOf(segment: BookMarkupSegment): string {
    return segment.type === 'scripture' ? `scripture:${segment.emphasis}` : segment.type;
}

function createSegmentBuilder() {
    const segments: BookMarkupSegment[] = [];

    function pushText(text: string, scripture: boolean, emphasis: boolean): void {
        if (!text) return;
        const segment: BookMarkupSegment = scripture
            ? { type: 'scripture', text, emphasis }
            : emphasis
              ? { type: 'emphasis', text }
              : { type: 'text', text };
        const previous = segments[segments.length - 1];
        if (previous && previous.type !== 'citation' && styleOf(previous) === styleOf(segment)) {
            previous.text += text;
            return;
        }
        segments.push(segment);
    }

    function pushCitation(segment: BookMarkupSegment): void {
        segments.push(segment);
    }

    return { segments, pushText, pushCitation };
}

function toInsertionSegment(inner: string): BookMarkupSegment | null {
    const citation = SERMON_CITATION_PATTERN.exec(inner.trim());
    if (!citation) return null;
    return {
        type: 'citation',
        text: `[${inner}]`,
        label: inner,
        title: citation[1],
        sermonId: citation[2],
    };
}

function scanBookMarkup(text: string): ScanResult {
    const insertions = findInsertions(text);
    const scriptureMarkers = findPairedMarkers(text, SCRIPTURE_MARKER, insertions);
    const emphasisMarkers = findPairedMarkers(text, EMPHASIS_MARKER, insertions);

    const builder = createSegmentBuilder();
    const plainOffsets: number[] = new Array(text.length + 1);
    let plainLength = 0;
    let buffer = '';
    let scripture = false;
    let emphasis = false;

    const flush = () => {
        builder.pushText(buffer, scripture, emphasis);
        buffer = '';
    };

    let index = 0;
    while (index < text.length) {
        const insertion = insertions.find((candidate) => candidate.start === index);
        if (insertion) {
            const citation = toInsertionSegment(insertion.inner);
            for (let raw = insertion.start; raw < insertion.end; raw++) {
                const innerOffset = Math.min(
                    Math.max(raw - insertion.innerStart, -1),
                    insertion.inner.length,
                );
                plainOffsets[raw] = plainLength + 1 + innerOffset;
            }
            if (citation) {
                flush();
                builder.pushCitation(citation);
            } else {
                buffer += `[${insertion.inner}]`;
            }
            plainLength += insertion.inner.length + 2;
            index = insertion.end;
            continue;
        }

        plainOffsets[index] = plainLength;
        if (scriptureMarkers.has(index) || emphasisMarkers.has(index)) {
            flush();
            if (scriptureMarkers.has(index)) scripture = !scripture;
            else emphasis = !emphasis;
        } else if (!isMarkerCharacter(text[index])) {
            buffer += text[index];
            plainLength++;
        }
        index++;
    }
    flush();
    plainOffsets[text.length] = plainLength;

    return { segments: builder.segments, plainOffsets };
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
    return parseBookMarkup(text)
        .map((segment) => segment.text)
        .join('');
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
