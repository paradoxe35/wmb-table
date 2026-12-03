import type { HighlightRange } from './types';

/**
 * Books and sermons share a light markup: `^…^` Scripture, `*…*` emphasis and `~[…]~` a bracketed
 * insertion, which is a sermon citation when it ends with " - <sermon id>" (`~[The Token - 64-0208]~`)
 * and an editor's or translator's note otherwise (`~[Blank spot on tape—Ed.]~`).
 *
 * Every segment's `text` is exactly what it contributes to the plain text, so offsets into the
 * plain text (highlights, search ranges) line up with the rendered segments.
 */
export type MarkupSegment =
    | { type: 'text'; text: string }
    | { type: 'emphasis'; text: string }
    | { type: 'scripture'; text: string; emphasis: boolean }
    | { type: 'citation'; text: string; label: string; title: string; sermonId: string };

export interface MarkupInsertion {
    start: number;
    end: number;
    innerStart: number;
    inner: string;
}

/** How one kind of document writes its markup. */
export interface MarkupDialect {
    findInsertions: (text: string) => MarkupInsertion[];
    /** Whether an insertion's text has markup of its own; otherwise it is kept as typed, in the style around it. */
    markupInsideInsertions: boolean;
    /** Whether the character at `index`, outside any insertion, is markup only and never shown. */
    isDroppedCharacter: (text: string, index: number) => boolean;
    /** The dialect's own markers, outside any insertion, that pair up like `*…*` to set text in emphasis. */
    findEmphasisMarkers?: (text: string, insertions: MarkupInsertion[]) => Set<number>;
}

export interface MarkupScan {
    segments: MarkupSegment[];
    /** `plainOffsets[i]` is the plain-text offset of raw offset `i` (length is raw length + 1). */
    plainOffsets: number[];
}

const SCRIPTURE_MARKER = '^';
const EMPHASIS_MARKER = '*';
const SERMON_CITATION_PATTERN = /^(.*\S)\s+-\s+(\d{2}-\d{4}[A-Z]?)$/;

export function isScriptureOrEmphasisMarker(character: string): boolean {
    return character === SCRIPTURE_MARKER || character === EMPHASIS_MARKER;
}

export function isInsideInsertion(index: number, insertions: MarkupInsertion[]): boolean {
    return insertions.some((insertion) => index >= insertion.start && index < insertion.end);
}

/** An odd marker count means one marker has no partner; the last one is dropped rather than left to run to the end of the text. */
function findPairedMarkers(
    text: string,
    marker: string,
    insertions: MarkupInsertion[],
): Set<number> {
    const positions: number[] = [];
    for (let index = text.indexOf(marker); index !== -1; index = text.indexOf(marker, index + 1)) {
        if (!isInsideInsertion(index, insertions)) positions.push(index);
    }
    if (positions.length % 2 === 1) positions.pop();
    return new Set(positions);
}

function styleOf(segment: MarkupSegment): string {
    return segment.type === 'scripture' ? `scripture:${segment.emphasis}` : segment.type;
}

function createSegmentBuilder() {
    const segments: MarkupSegment[] = [];

    function push(segment: MarkupSegment): void {
        if (!segment.text) return;
        const previous = segments[segments.length - 1];
        if (
            previous &&
            previous.type !== 'citation' &&
            segment.type !== 'citation' &&
            styleOf(previous) === styleOf(segment)
        ) {
            previous.text += segment.text;
            return;
        }
        segments.push({ ...segment });
    }

    function pushText(text: string, scripture: boolean, emphasis: boolean): void {
        push(
            scripture
                ? { type: 'scripture', text, emphasis }
                : emphasis
                  ? { type: 'emphasis', text }
                  : { type: 'text', text },
        );
    }

    return { segments, push, pushText };
}

function toCitationSegment(inner: string): MarkupSegment | null {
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

function literalScan(text: string): MarkupScan {
    return {
        segments: [{ type: 'text', text }],
        plainOffsets: Array.from({ length: text.length + 1 }, (_, index) => index),
    };
}

export function scanMarkup(text: string, dialect: MarkupDialect): MarkupScan {
    const insertions = dialect.findInsertions(text);
    const scriptureMarkers = findPairedMarkers(text, SCRIPTURE_MARKER, insertions);
    const emphasisMarkers = findPairedMarkers(text, EMPHASIS_MARKER, insertions);
    const dialectEmphasisMarkers = dialect.findEmphasisMarkers?.(text, insertions) ?? new Set();

    const builder = createSegmentBuilder();
    const plainOffsets: number[] = new Array(text.length + 1);
    let plainLength = 0;
    let buffer = '';
    let scripture = false;
    let emphasis = false;
    let dialectEmphasis = false;

    const flush = () => {
        builder.pushText(buffer, scripture, emphasis || dialectEmphasis);
        buffer = '';
    };

    let index = 0;
    while (index < text.length) {
        const insertion = insertions.find((candidate) => candidate.start === index);
        if (insertion) {
            const citation = toCitationSegment(insertion.inner);
            const inner =
                citation || !dialect.markupInsideInsertions
                    ? literalScan(insertion.inner)
                    : scanMarkup(insertion.inner, dialect);
            const innerLength = inner.plainOffsets[insertion.inner.length];
            for (let raw = insertion.start; raw < insertion.end; raw++) {
                const innerIndex = raw - insertion.innerStart;
                const innerOffset =
                    innerIndex < 0
                        ? -1
                        : innerIndex >= insertion.inner.length
                          ? innerLength
                          : inner.plainOffsets[innerIndex];
                plainOffsets[raw] = plainLength + 1 + innerOffset;
            }
            if (citation) {
                flush();
                builder.push(citation);
            } else if (dialect.markupInsideInsertions) {
                flush();
                builder.push({ type: 'text', text: '[' });
                inner.segments.forEach(builder.push);
                builder.push({ type: 'text', text: ']' });
            } else {
                buffer += `[${insertion.inner}]`;
            }
            plainLength += innerLength + 2;
            index = insertion.end;
            continue;
        }

        plainOffsets[index] = plainLength;
        if (
            scriptureMarkers.has(index) ||
            emphasisMarkers.has(index) ||
            dialectEmphasisMarkers.has(index)
        ) {
            flush();
            if (scriptureMarkers.has(index)) scripture = !scripture;
            else if (emphasisMarkers.has(index)) emphasis = !emphasis;
            else dialectEmphasis = !dialectEmphasis;
        } else if (!dialect.isDroppedCharacter(text, index)) {
            buffer += text[index];
            plainLength++;
        }
        index++;
    }
    flush();
    plainOffsets[text.length] = plainLength;

    return { segments: builder.segments, plainOffsets };
}

export function markupSegmentsToPlainText(segments: MarkupSegment[]): string {
    return segments.map((segment) => segment.text).join('');
}

/** Maps ranges measured on the raw text onto the plain text; ranges covering only markup are dropped. */
export function mapRawRangesToPlain(
    plainOffsets: number[],
    ranges: HighlightRange[],
): HighlightRange[] {
    const rawLength = plainOffsets.length - 1;
    const toPlain = (offset: number) => plainOffsets[Math.min(Math.max(offset, 0), rawLength)];
    return ranges
        .map((range) => ({ start: toPlain(range.start), end: toPlain(range.end) }))
        .filter((range) => range.end > range.start);
}

/**
 * Maps a range of the plain text back onto the raw text. Scripture and emphasis markers at its
 * edges are left out, while an insertion keeps both its `~[` and `]~`. A range from the start
 * still starts at 0, as the highlights list puts an ellipsis before any other.
 */
export function mapPlainRangeToRaw(
    text: string,
    plainOffsets: number[],
    range: HighlightRange,
    isMarker: (character: string) => boolean = isScriptureOrEmphasisMarker,
): HighlightRange {
    const plainLength = plainOffsets[text.length];
    const start = Math.min(Math.max(range.start, 0), plainLength);
    const end = Math.min(Math.max(range.end, start), plainLength);
    const showsNothing = (index: number) =>
        isMarker(text[index]) && plainOffsets[index] === plainOffsets[index + 1];

    let rawStart = plainOffsets.indexOf(start);
    while (start > 0 && rawStart < text.length && showsNothing(rawStart)) rawStart++;
    let rawEnd = plainOffsets.lastIndexOf(end);
    while (rawEnd > rawStart && showsNothing(rawEnd - 1)) rawEnd--;
    return { start: rawStart, end: Math.max(rawEnd, rawStart) };
}
