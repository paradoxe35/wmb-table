import { getBookCitationStyle } from '@shared/book-citation';
import type { BookChapterSummary, BookPageStop, BookParagraph } from '@shared/books.types';

export interface BookPageRange {
    first: number;
    last: number;
}

export type BookPageInput =
    { page: number } | { error: 'not-a-number' } | { error: 'out-of-range'; page: number };

/** The printed pages of a chapter, in reading order. */
export function listChapterPageStops(
    paragraphs: Pick<BookParagraph, 'lineIndex' | 'reference'>[],
): BookPageStop[] {
    const stops: BookPageStop[] = [];
    const seen = new Set<string>();
    const add = (stop: BookPageStop) => {
        if (seen.has(stop.page)) return;
        seen.add(stop.page);
        stops.push(stop);
    };

    paragraphs.forEach(({ lineIndex, reference }, index) => {
        if (!reference) return;
        if (reference.page && (reference.pageStart || index === 0)) {
            add({ page: reference.page, lineIndex, offset: null });
        }
        for (const { offset, page } of reference.pageBreaks) add({ page, lineIndex, offset });
    });
    return stops;
}

function pageNumber(page: string | undefined): number | null {
    const value = Number(page);
    return page && Number.isInteger(value) ? value : null;
}

function chapterPageSpan(chapter: BookChapterSummary): BookPageRange | null {
    const first = pageNumber(chapter.pdf?.startPage);
    const last = pageNumber(chapter.pdf?.endPage) ?? first;
    return first != null && last != null ? { first, last } : null;
}

/** Null when the book is not cited by page or the installed text has no printed pages. */
export function getBookPageRange(
    bookId: number,
    chapters: BookChapterSummary[],
): BookPageRange | null {
    if (getBookCitationStyle(bookId) !== 'page') return null;
    const spans = chapters.map(chapterPageSpan).filter((span) => span !== null);
    if (spans.length === 0) return null;
    return {
        first: Math.min(...spans.map((span) => span.first)),
        last: Math.max(...spans.map((span) => span.last)),
    };
}

/** A blank page between two chapters belongs to the one that follows it. */
export function findBookPageChapter(chapters: BookChapterSummary[], page: number): number | null {
    const spans = chapters.flatMap((chapter) => {
        const span = chapterPageSpan(chapter);
        return span ? [{ chapter: chapter.chapter, ...span }] : [];
    });
    if (spans.length === 0 || page < Math.min(...spans.map((span) => span.first))) return null;
    const holder =
        spans.find((span) => span.first <= page && page <= span.last) ??
        spans.find((span) => span.first > page);
    return holder?.chapter ?? null;
}

/** The page itself, or the closest page before it that the chapter marks. */
export function findBookPageStop(stops: BookPageStop[], page: number): BookPageStop | null {
    let found: BookPageStop | null = null;
    for (const stop of stops) {
        const value = pageNumber(stop.page);
        if (value === page) return stop;
        if (value != null && value < page) found = stop;
    }
    return found ?? stops[0] ?? null;
}

/** "135", or "p. 135" as the edition prints it. */
const PAGE_INPUT = /^(?:\p{L}{1,3}\.?\s*)?(\d+)$/u;

export function parseBookPageInput(text: string, range: BookPageRange): BookPageInput {
    const match = text.trim().match(PAGE_INPUT);
    if (!match) return { error: 'not-a-number' };
    const page = Number(match[1]);
    if (page < range.first || page > range.last) return { error: 'out-of-range', page };
    return { page };
}
