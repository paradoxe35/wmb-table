import { describe, expect, it } from 'vitest';
import type { BookChapterSummary, BookLineReference, BookParagraph } from '@shared/books.types';
import {
    findBookPageChapter,
    findBookPageStop,
    getBookPageRange,
    listChapterPageStops,
    parseBookPageInput,
} from '@renderer/views/document-view/book-pages';

const reference = (overrides: Partial<BookLineReference> = {}): BookLineReference => ({
    page: '66',
    pageStart: false,
    pageBreaks: [],
    footnotes: [],
    ...overrides,
});

const line = (lineIndex: number, ref?: Partial<BookLineReference>): BookParagraph => ({
    lineIndex,
    kind: 'text',
    content: `Line ${lineIndex}`,
    ...(ref ? { reference: reference(ref) } : {}),
});

const chapter = (idx: number, startPage?: string, endPage?: string): BookChapterSummary => ({
    chapter: idx,
    label: idx ? String(idx) : '',
    title: `Chapter ${idx}`,
    sections: [],
    ...(startPage || endPage ? { pdf: { displayNumber: String(idx), startPage, endPage } } : {}),
});

const CHURCH_AGES_FR = [
    chapter(0, '9', '11'),
    chapter(1, '11', '40'),
    chapter(3, '63', '103'),
    chapter(4, '105', '150'),
];

describe('listChapterPageStops', () => {
    it('lists the pages that start a line and those that turn inside one, in reading order', () => {
        const stops = listChapterPageStops([
            line(1, { page: '66', pageStart: true, pageBreaks: [{ offset: 24, page: '67' }] }),
            line(2, { page: '67' }),
            line(3, { page: '68', pageStart: true }),
            line(4, {
                page: '68',
                pageBreaks: [
                    { offset: 10, page: '69' },
                    { offset: 80, page: '70' },
                ],
            }),
        ]);
        expect(stops).toEqual([
            { page: '66', lineIndex: 1, offset: null },
            { page: '67', lineIndex: 1, offset: 24 },
            { page: '68', lineIndex: 3, offset: null },
            { page: '69', lineIndex: 4, offset: 10 },
            { page: '70', lineIndex: 4, offset: 80 },
        ]);
    });

    it('starts at the chapter top when the first page is carried, not marked, on the first line', () => {
        const stops = listChapterPageStops([
            line(4, { page: '66' }),
            line(1, { page: '66', pageBreaks: [{ offset: 5, page: '67' }] }),
        ]);
        expect(stops).toEqual([
            { page: '66', lineIndex: 4, offset: null },
            { page: '67', lineIndex: 1, offset: 5 },
        ]);
    });

    it('keeps the first place of a page printed twice', () => {
        const stops = listChapterPageStops([
            line(1, { page: '66', pageStart: true }),
            line(2, { page: '66', pageStart: true }),
        ]);
        expect(stops).toEqual([{ page: '66', lineIndex: 1, offset: null }]);
    });

    it('is empty for a chapter without printed pages', () => {
        expect(listChapterPageStops([])).toEqual([]);
        expect(listChapterPageStops([line(1), line(2)])).toEqual([]);
        expect(listChapterPageStops([line(1, { page: undefined, footnotes: [] })])).toEqual([]);
    });
});

describe('getBookPageRange', () => {
    it('spans the printed pages of the whole book', () => {
        expect(getBookPageRange(1, CHURCH_AGES_FR)).toEqual({ first: 9, last: 150 });
    });

    it('skips chapters the edition leaves without pages, like the Spanish Introduction', () => {
        expect(
            getBookPageRange(1, [chapter(0), chapter(1, '1', '33'), chapter(2, '35', '60')]),
        ).toEqual({ first: 1, last: 60 });
    });

    it('has no pages for the Building Stones, which restart them in every stone', () => {
        expect(getBookPageRange(2, [chapter(60, '1', '4'), chapter(61, '1', '6')])).toBeNull();
    });

    it('has no pages without the edition data, or before the chapters load', () => {
        expect(getBookPageRange(1, [chapter(0), chapter(1), chapter(2)])).toBeNull();
        expect(getBookPageRange(1, [])).toBeNull();
    });
});

describe('findBookPageChapter', () => {
    it('finds the chapter a page is printed in', () => {
        expect(findBookPageChapter(CHURCH_AGES_FR, 9)).toBe(0);
        expect(findBookPageChapter(CHURCH_AGES_FR, 40)).toBe(1);
        expect(findBookPageChapter(CHURCH_AGES_FR, 63)).toBe(3);
        expect(findBookPageChapter(CHURCH_AGES_FR, 150)).toBe(4);
    });

    it('gives a page two chapters share to the one it starts in', () => {
        expect(findBookPageChapter(CHURCH_AGES_FR, 11)).toBe(0);
    });

    it('takes a blank page between chapters to the next chapter', () => {
        expect(findBookPageChapter(CHURCH_AGES_FR, 104)).toBe(4);
        expect(findBookPageChapter(CHURCH_AGES_FR, 50)).toBe(3);
    });

    it('finds nothing outside the book', () => {
        expect(findBookPageChapter(CHURCH_AGES_FR, 151)).toBeNull();
        expect(findBookPageChapter(CHURCH_AGES_FR, 8)).toBeNull();
        expect(findBookPageChapter([], 10)).toBeNull();
    });
});

describe('findBookPageStop', () => {
    const stops = [
        { page: '105', lineIndex: 1, offset: null },
        { page: '106', lineIndex: 1, offset: 40 },
        { page: '108', lineIndex: 7, offset: null },
    ];

    it('lands on the page itself', () => {
        expect(findBookPageStop(stops, 106)).toEqual(stops[1]);
        expect(findBookPageStop(stops, 108)).toEqual(stops[2]);
    });

    it('lands on the page before when the page is not marked', () => {
        expect(findBookPageStop(stops, 107)).toEqual(stops[1]);
        expect(findBookPageStop(stops, 120)).toEqual(stops[2]);
    });

    it('lands on the first page for a page before the chapter, such as a blank one', () => {
        expect(findBookPageStop(stops, 104)).toEqual(stops[0]);
    });

    it('finds nothing in a chapter without pages', () => {
        expect(findBookPageStop([], 5)).toBeNull();
    });
});

describe('parseBookPageInput', () => {
    const range = { first: 9, last: 381 };

    it('accepts a page of the book, with spaces around it', () => {
        expect(parseBookPageInput('135', range)).toEqual({ page: 135 });
        expect(parseBookPageInput(' 9 ', range)).toEqual({ page: 9 });
        expect(parseBookPageInput('381', range)).toEqual({ page: 381 });
    });

    it('accepts the page written the way the edition prints it', () => {
        expect(parseBookPageInput('p. 135', range)).toEqual({ page: 135 });
        expect(parseBookPageInput('S. 12', range)).toEqual({ page: 12 });
    });

    it('asks for a number when there is none', () => {
        for (const text of ['', '   ', 'abc', 'l’amour', '12a', '1.5', '-3', '1 2']) {
            expect(parseBookPageInput(text, range)).toEqual({ error: 'not-a-number' });
        }
    });

    it('refuses a page outside the book', () => {
        expect(parseBookPageInput('8', range)).toEqual({ error: 'out-of-range', page: 8 });
        expect(parseBookPageInput('382', range)).toEqual({ error: 'out-of-range', page: 382 });
        expect(parseBookPageInput('0', range)).toEqual({ error: 'out-of-range', page: 0 });
        expect(parseBookPageInput('99999999999999999999', range)).toEqual({
            error: 'out-of-range',
            page: 1e20,
        });
    });
});
