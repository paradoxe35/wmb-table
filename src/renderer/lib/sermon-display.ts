import {
    mapSermonRangeToRaw,
    mapSermonRangesToPlain,
    parseSermonMarkup,
    type SermonMarkupSegment,
} from '@shared/sermon-markup';
import { markupSegmentsToPlainText } from '@shared/text-markup';
import type { HighlightItem, HighlightParagraphRange, SermonParagraph } from '@shared/types';

export interface SermonDocumentParagraph {
    paragraphIndex: number;
    /** Plain text: what is shown, and what search, copy and read-aloud offsets index into. */
    content: string;
    segments: SermonMarkupSegment[];
    /** The paragraph as the pack stores it: saved highlights index into it. */
    markup: string;
}

export function toSermonDocumentParagraphs(
    paragraphs: readonly SermonParagraph[],
): SermonDocumentParagraph[] {
    return paragraphs.map((paragraph) => {
        const segments = parseSermonMarkup(paragraph.content);
        return {
            paragraphIndex: paragraph.paragraphIndex,
            content: markupSegmentsToPlainText(segments),
            segments,
            markup: paragraph.content,
        };
    });
}

function indexByParagraph(
    paragraphs: readonly SermonDocumentParagraph[],
): Map<number, SermonDocumentParagraph> {
    return new Map(paragraphs.map((paragraph) => [paragraph.paragraphIndex, paragraph]));
}

/** Moves saved highlights, which index the stored paragraph, onto the shown text. */
export function toShownSermonHighlights(
    paragraphs: readonly SermonDocumentParagraph[],
    highlightsByParagraph: ReadonlyMap<number, HighlightItem[]>,
): Map<number, HighlightItem[]> {
    const byIndex = indexByParagraph(paragraphs);
    const shown = new Map<number, HighlightItem[]>();
    for (const [paragraphIndex, highlights] of highlightsByParagraph) {
        const paragraph = byIndex.get(paragraphIndex);
        if (!paragraph) continue;
        const items = highlights.flatMap((highlight) => {
            const [range] = mapSermonRangesToPlain(paragraph.markup, [
                { start: highlight.startOffset, end: highlight.endOffset },
            ]);
            return range ? [{ ...highlight, startOffset: range.start, endOffset: range.end }] : [];
        });
        if (items.length > 0) shown.set(paragraphIndex, items);
    }
    return shown;
}

/** Moves ranges selected on the shown text onto the stored paragraph, where highlights are saved. */
export function toSavedSermonRanges(
    paragraphs: readonly SermonDocumentParagraph[],
    ranges: readonly HighlightParagraphRange[],
): HighlightParagraphRange[] {
    const byIndex = indexByParagraph(paragraphs);
    return ranges.map((range) => {
        const paragraph = byIndex.get(range.paragraphIndex);
        if (!paragraph) return range;
        const saved = mapSermonRangeToRaw(paragraph.markup, {
            start: range.startOffset,
            end: range.endOffset,
        });
        return { ...range, startOffset: saved.start, endOffset: saved.end };
    });
}
