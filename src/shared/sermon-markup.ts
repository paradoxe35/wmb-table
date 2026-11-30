import type { HighlightRange } from './types';
import {
    isScriptureOrEmphasisMarker,
    mapPlainRangeToRaw,
    mapRawRangesToPlain,
    markupSegmentsToPlainText,
    scanMarkup,
    type MarkupDialect,
    type MarkupInsertion,
    type MarkupSegment,
} from './text-markup';

/**
 * A sermon paragraph's markup (see `MarkupSegment`). Unlike a book line, a paragraph has several
 * lines, and its `~[…]~` notes nest and carry markup of their own (`~[Congregation sings ^Only
 * Believe^—Ed.]~`). An older French translation wraps its notes in backticks instead:
 * `` `[La dame dit: "Oui." - N.D.E.]` `` and `` `(…)` ``.
 *
 * Saved sermon highlights index the raw paragraph, so they move through `mapSermonRangesToPlain`
 * to be shown and back through `mapSermonRangeToRaw` to be saved.
 */
export type SermonMarkupSegment = MarkupSegment;

const INSERTION_OPEN = '~[';
const INSERTION_CLOSE = ']~';
const BACKTICK = '`';
const NOTE_START = /^[[(]/;
const NOTE_END = /[\])][.,;:!?…]{0,3}$/;

function findBalancedInsertions(text: string, from = 0): MarkupInsertion[] {
    const insertions: MarkupInsertion[] = [];
    let depth = 0;
    let start = -1;
    for (let index = from; index < text.length - 1; index++) {
        if (text.startsWith(INSERTION_OPEN, index)) {
            if (depth === 0) start = index;
            depth++;
            index++;
        } else if (depth > 0 && text.startsWith(INSERTION_CLOSE, index)) {
            depth--;
            index++;
            if (depth === 0) {
                insertions.push({
                    start,
                    end: index + 1,
                    innerStart: start + 2,
                    inner: text.slice(start + 2, index - 1),
                });
            }
        }
    }
    if (depth > 0) insertions.push(...findBalancedInsertions(text, start + 2));
    return insertions;
}

function isUnmatchedInsertionTilde(text: string, index: number): boolean {
    return text[index] === '~' && (text[index + 1] === '[' || text[index - 1] === ']');
}

function isNoteBacktick(text: string, index: number): boolean {
    if (text[index] !== BACKTICK) return false;
    return (
        NOTE_START.test(text.slice(index + 1, index + 2)) ||
        NOTE_END.test(text.slice(Math.max(0, index - 4), index))
    );
}

const SERMON_DIALECT: MarkupDialect = {
    findInsertions: findBalancedInsertions,
    markupInsideInsertions: true,
    isDroppedCharacter: (text, index) =>
        isScriptureOrEmphasisMarker(text[index]) ||
        isUnmatchedInsertionTilde(text, index) ||
        isNoteBacktick(text, index),
};

function scanSermonMarkup(text: string) {
    return scanMarkup(text, SERMON_DIALECT);
}

export function parseSermonMarkup(text: string): SermonMarkupSegment[] {
    return scanSermonMarkup(text).segments;
}

/** The paragraph as it reads, also for any fragment of it such as a saved snippet. */
export function sermonMarkupToPlainText(text: string): string {
    return markupSegmentsToPlainText(parseSermonMarkup(text));
}

/** Maps ranges measured on the raw paragraph onto `sermonMarkupToPlainText(text)`. */
export function mapSermonRangesToPlain(text: string, ranges: HighlightRange[]): HighlightRange[] {
    return mapRawRangesToPlain(scanSermonMarkup(text).plainOffsets, ranges);
}

/** Maps a range of `sermonMarkupToPlainText(text)` onto the raw paragraph. */
export function mapSermonRangeToRaw(text: string, range: HighlightRange): HighlightRange {
    return mapPlainRangeToRaw(text, scanSermonMarkup(text).plainOffsets, range);
}
