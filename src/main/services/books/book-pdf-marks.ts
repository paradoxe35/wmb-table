import type { BookPdfMarkRow } from '@main/database/repositories/books.repository';
import { createBookPlainOffsetMapper, findBookInsertionRange } from '@shared/book-markup';
import type { BookFootnote, BookLineReference, BookParagraphKind } from '@shared/books.types';

export interface PdfMarkedLine {
    lineIndex: number;
    kind: BookParagraphKind;
    /** The pack line as stored, markup included: mark offsets index into it. */
    rawContent: string;
}

export interface AppliedPdfMarks {
    references: Map<number, BookLineReference>;
    /** Line indexes in the printed order. */
    order: number[];
}

/** The prototype layer writes "-1", "0" or "None" for a page the edition leaves unnumbered. */
export function toPrintedPage(value: string | null | undefined): string | undefined {
    const page = value?.trim();
    if (!page || page === 'None' || page.startsWith('-') || /^0+$/.test(page)) return undefined;
    return page;
}

function groupByLine(marks: BookPdfMarkRow[]): Map<number, BookPdfMarkRow[]> {
    const byLine = new Map<number, BookPdfMarkRow[]>();
    for (const mark of marks) {
        const lineMarks = byLine.get(mark.line_index) ?? [];
        lineMarks.push(mark);
        byLine.set(mark.line_index, lineMarks);
    }
    return byLine;
}

function toFootnote(line: PdfMarkedLine, mark: BookPdfMarkRow, toPlain: (raw: number) => number) {
    const n = Number(mark.value);
    if (!Number.isInteger(n)) return null;
    const citation =
        mark.cite_ordinal === null
            ? null
            : findBookInsertionRange(line.rawContent, mark.cite_ordinal);
    if (citation) return { n, start: citation.start, end: citation.end };
    const point = toPlain(mark.char_offset);
    return { n, start: point, end: point };
}

function referenceLine(
    line: PdfMarkedLine,
    marks: BookPdfMarkRow[],
    carriedPage: string | undefined,
): BookLineReference {
    const toPlain = createBookPlainOffsetMapper(line.rawContent);
    const reference: BookLineReference = {
        page: carriedPage,
        pageStart: false,
        pageBreaks: [],
        footnotes: [],
    };
    const footnotes: BookFootnote[] = [];
    for (const mark of marks) {
        if (mark.mark === 'page') {
            const page = toPrintedPage(mark.value);
            if (!page) continue;
            const offset = toPlain(mark.char_offset);
            if (offset === 0) {
                reference.page = page;
                reference.pageStart = true;
            } else {
                reference.pageBreaks.push({ offset, page });
            }
        } else if (mark.mark === 'paragraph_number' && mark.value) {
            reference.paragraphNumber = mark.value;
        } else if (mark.mark === 'footnote') {
            const footnote = toFootnote(line, mark, toPlain);
            if (footnote) footnotes.push(footnote);
        }
    }
    reference.pageBreaks.sort((a, b) => a.offset - b.offset);
    reference.footnotes = footnotes.sort((a, b) => a.start - b.start || a.n - b.n);
    return reference;
}

/** Each moved heading goes just before the line the edition prints it in front of. */
function printedOrder(lines: PdfMarkedLine[], moves: Map<number, number>): number[] {
    const present = new Set(lines.map((line) => line.lineIndex));
    const movedBefore = new Map<number, number[]>();
    for (const line of lines) {
        const target = moves.get(line.lineIndex);
        if (target === undefined || !present.has(target) || target === line.lineIndex) continue;
        movedBefore.set(target, [...(movedBefore.get(target) ?? []), line.lineIndex]);
    }
    const moved = new Set([...movedBefore.values()].flat());
    return lines.flatMap((line) =>
        moved.has(line.lineIndex)
            ? []
            : [...(movedBefore.get(line.lineIndex) ?? []), line.lineIndex],
    );
}

/** The page a line starts on before its own marks: the last page mark of an earlier line. */
function createPageCarrier(marks: BookPdfMarkRow[], chapterStartPage: string | undefined) {
    const pageMarks = marks
        .filter((mark) => mark.mark === 'page' && toPrintedPage(mark.value))
        .sort((a, b) => a.line_index - b.line_index || a.char_offset - b.char_offset);
    const startPage = toPrintedPage(chapterStartPage);
    return (lineIndex: number): string | undefined => {
        let page = startPage;
        for (const mark of pageMarks) {
            if (mark.line_index >= lineIndex) break;
            page = toPrintedPage(mark.value);
        }
        return page;
    };
}

/** Works on any subset of a chapter's lines, such as search hits: pages carry over from the marks. */
export function applyPdfMarks(
    lines: PdfMarkedLine[],
    marks: BookPdfMarkRow[],
    chapterStartPage?: string,
): AppliedPdfMarks {
    const marksByLine = groupByLine(marks);
    const pageBefore = createPageCarrier(marks, chapterStartPage);
    const references = new Map<number, BookLineReference>();
    const moves = new Map<number, number>();

    for (const line of lines) {
        const lineMarks = marksByLine.get(line.lineIndex) ?? [];
        const heading = lineMarks.find((mark) => mark.mark === 'heading');
        const target = Number(heading?.value);
        if (line.kind === 'heading' && Number.isInteger(target)) moves.set(line.lineIndex, target);
        references.set(line.lineIndex, referenceLine(line, lineMarks, pageBefore(line.lineIndex)));
    }

    for (const [heading, target] of moves) {
        const reference = references.get(heading);
        const targetPage = references.get(target)?.page;
        if (reference && targetPage) {
            reference.page = targetPage;
            reference.pageStart = false;
        }
    }

    return { references, order: printedOrder(lines, moves) };
}
