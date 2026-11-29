import { describe, expect, it } from 'vitest';
import type { BookPdfMarkRow } from '@main/database/repositories/books.repository';
import {
    applyPdfMarks,
    toPrintedPage,
    type PdfMarkedLine,
} from '@main/services/books/book-pdf-marks';
import { bookMarkupToPlainText } from '@shared/book-markup';

const mark = (
    line_index: number,
    kind: string,
    value: string,
    char_offset = 0,
    cite_ordinal: number | null = null,
): BookPdfMarkRow => ({ line_index, mark: kind, char_offset, value, cite_ordinal });

const text = (lineIndex: number, rawContent: string): PdfMarkedLine => ({
    lineIndex,
    kind: 'text',
    rawContent,
});
const heading = (lineIndex: number, rawContent = 'HEADING'): PdfMarkedLine => ({
    lineIndex,
    kind: 'heading',
    rawContent,
});

describe('toPrintedPage', () => {
    it.each([
        ['135', '135'],
        [' 12 ', '12'],
        ['xii', 'xii'],
        ['-1', undefined],
        ['0', undefined],
        ['None', undefined],
        ['', undefined],
        [null, undefined],
    ])('reads %j as %j', (value, expected) => {
        expect(toPrintedPage(value)).toBe(expected);
    });
});

describe('applyPdfMarks', () => {
    it('places a mid-line page turn at its plain-text offset, past the markup', () => {
        const raw = 'Le *Saint-Esprit* parle. ^Jean 3^ et la suite.';
        const turn = raw.indexOf('et la suite');
        const { references } = applyPdfMarks([text(1, raw)], [mark(1, 'page', '136', turn)], '135');
        const plain = bookMarkupToPlainText(raw);

        const reference = references.get(1)!;
        expect(reference.page).toBe('135');
        expect(reference.pageStart).toBe(false);
        expect(reference.pageBreaks).toHaveLength(1);
        expect(plain.slice(reference.pageBreaks[0].offset)).toBe('et la suite.');
    });

    it('maps offsets through acute accents that become apostrophes', () => {
        const raw = 'C´est *là* que tout change.';
        const turn = raw.indexOf('tout');
        const { references } = applyPdfMarks([text(1, raw)], [mark(1, 'page', '9', turn)]);
        const plain = bookMarkupToPlainText(raw);
        expect(plain.slice(references.get(1)!.pageBreaks[0].offset)).toBe('tout change.');
    });

    it('carries the page from earlier lines, even past lines the caller left out', () => {
        const marks = [mark(1, 'page', '11'), mark(3, 'page', '12', 5), mark(6, 'page', '13')];
        const { references } = applyPdfMarks([text(5, 'Cinq.'), text(6, 'Six.')], marks, '11');
        expect(references.get(5)).toMatchObject({ page: '12', pageStart: false });
        expect(references.get(6)).toMatchObject({ page: '13', pageStart: true });
    });

    it('ignores pages the edition leaves unnumbered', () => {
        const { references } = applyPdfMarks([text(1, 'Intro.')], [mark(1, 'page', '-1')], '-1');
        expect(references.get(1)).toMatchObject({ page: undefined, pageStart: false });
    });

    it('keeps the printed paragraph number', () => {
        const { references } = applyPdfMarks(
            [text(1, 'Uno.')],
            [mark(1, 'paragraph_number', '88')],
        );
        expect(references.get(1)?.paragraphNumber).toBe('88');
    });

    it('turns a footnote into the range of the citation it stands for', () => {
        const raw =
            'Love ~[50 km—N.D.T.]~ and joy ~[Desperation - 63-0901E]~ and ~[The Token - 64-0208]~.';
        const marks = [
            mark(1, 'footnote', '2', raw.indexOf('~[The'), 2),
            mark(1, 'footnote', '1', raw.indexOf('~[Desp'), 1),
            mark(1, 'footnote', '3', raw.length, null),
            mark(1, 'footnote', '4', 0, 9),
        ];
        const { references } = applyPdfMarks([text(1, raw)], marks);
        const plain = bookMarkupToPlainText(raw);
        const footnotes = references.get(1)!.footnotes;

        expect(footnotes.map((f) => [f.n, plain.slice(f.start, f.end)])).toEqual([
            [4, ''],
            [1, '[Desperation - 63-0901E]'],
            [2, '[The Token - 64-0208]'],
            [3, ''],
        ]);
        expect(footnotes.at(-1)).toMatchObject({ start: plain.length, end: plain.length });
    });

    it('moves headings before the line the edition prints them in front of', () => {
        const lines = [
            text(1, 'a'),
            text(2, 'b'),
            heading(3),
            heading(4),
            text(5, 'c'),
            text(6, 'd'),
        ];
        const marks = [mark(3, 'heading', '2'), mark(4, 'heading', '2'), mark(2, 'page', '7')];
        const { order, references } = applyPdfMarks(lines, marks, '6');

        expect(order).toEqual([1, 3, 4, 2, 5, 6]);
        expect(references.get(3)).toMatchObject({ page: '7', pageStart: false });
    });

    it('leaves a heading where it is when its target line is missing or not a heading move', () => {
        const lines = [text(1, 'a'), heading(2), text(3, 'b')];
        expect(applyPdfMarks(lines, [mark(2, 'heading', '99')]).order).toEqual([1, 2, 3]);
        expect(applyPdfMarks(lines, [mark(1, 'heading', '3')]).order).toEqual([1, 2, 3]);
    });

    it('ignores mark kinds it does not know, such as the prototype’s paragraph joins', () => {
        const { references } = applyPdfMarks([text(1, 'a')], [mark(1, 'join_prev', '')]);
        expect(references.get(1)).toEqual({
            page: undefined,
            pageStart: false,
            pageBreaks: [],
            footnotes: [],
        });
    });
});
