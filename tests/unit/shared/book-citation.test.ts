import { describe, expect, it } from 'vitest';
import {
    buildBookCitation,
    formatBookCitation,
    formatBookPages,
    formatBookSource,
    formatListedParagraph,
    formatStoneNumber,
    getBookCitationStyle,
} from '@shared/book-citation';
import type { BookLineReference } from '@shared/books.types';

const reference = (overrides: Partial<BookLineReference> = {}): BookLineReference => ({
    page: '135',
    pageStart: false,
    pageBreaks: [],
    footnotes: [],
    ...overrides,
});

const names = {
    bookTitle: 'Exposé Des Sept Âges De L’Église',
    chapterName: 'Chapitre',
    chapterHeading: 'Chapitre 3',
};

describe('book citations', () => {
    it('cites the Church Ages by page and the Building Stones by number', () => {
        expect(getBookCitationStyle(1)).toBe('page');
        expect(getBookCitationStyle(2)).toBe('stone');
    });

    it.each([
        ['en', 'p. 135', 'pp. 135–136', 'No. 62'],
        ['fr', 'p. 135', 'pp. 135–136', 'n° 62'],
        ['es', 'p. 135', 'pp. 135–136', 'n.º 62'],
        ['de', 'S. 135', 'S. 135–136', 'Nr. 62'],
        ['sw', 'p. 135', 'pp. 135–136', 'No. 62'],
    ])('writes pages and Stone numbers the way the %s edition does', (lang, page, pages, stone) => {
        expect(formatBookPages(lang, '135')).toBe(page);
        expect(formatBookPages(lang, '135', '135')).toBe(page);
        expect(formatBookPages(lang, '135', '136')).toBe(pages);
        expect(formatStoneNumber(lang, null, '62')).toBe(stone);
    });

    it('names the Stone with its chapter name: « Pierre de Construction Spirituelle n° 38A »', () => {
        expect(formatStoneNumber('fr', 'Pierre de Construction Spirituelle', '38A')).toBe(
            'Pierre de Construction Spirituelle n° 38A',
        );
    });

    it('cites the page a line starts on, or the pages it runs across', () => {
        const line = reference({ pageBreaks: [{ offset: 40, page: '136' }] });
        const whole = buildBookCitation(1, 'fr', '3', line);
        expect(formatBookCitation(whole)).toBe('pp. 135–136');
        expect(
            formatBookCitation(buildBookCitation(1, 'fr', '3', line, { start: 0, end: 20 })),
        ).toBe('p. 135');
        expect(
            formatBookCitation(buildBookCitation(1, 'fr', '3', line, { start: 45, end: 60 })),
        ).toBe('p. 136');
    });

    it('gives the printed paragraph number first in the Spanish edition', () => {
        const line = reference({ page: '21', paragraphNumber: '88' });
        expect(formatBookCitation(buildBookCitation(1, 'es', '1', line))).toBe('¶ 88 (p. 21)');
        expect(
            formatBookSource(buildBookCitation(1, 'es', '1', line), {
                ...names,
                bookTitle: 'Una Exposición de las Siete Edades de la Iglesia',
            }),
        ).toBe('Una Exposición de las Siete Edades de la Iglesia, ¶ 88 (p. 21)');
    });

    it('cites a Stone line by number and the footnotes in the cited part', () => {
        const line = reference({
            footnotes: [
                { n: 3, start: 10, end: 30 },
                { n: 4, start: 80, end: 80 },
            ],
        });
        expect(formatBookCitation(buildBookCitation(2, 'en', '62', line))).toBe('No. 62 · [3][4]');
        expect(
            formatBookCitation(buildBookCitation(2, 'en', '62', line, { start: 50, end: 90 })),
        ).toBe('No. 62 · [4]');
        expect(
            formatBookSource(buildBookCitation(2, 'en', '62', line, { start: 50, end: 90 }), {
                bookTitle: 'Spiritual Building Stones',
                chapterName: 'Spiritual Building Stone',
                chapterHeading: 'Stone 62',
            }),
        ).toBe('Spiritual Building Stone No. 62, [4]');
    });

    it('falls back to the title and chapter without the edition’s data', () => {
        const citation = buildBookCitation(1, 'fr', '3', undefined);
        expect(formatBookCitation(citation)).toBe('');
        expect(formatBookSource(citation, names)).toBe(
            'Exposé Des Sept Âges De L’Église, Chapitre 3',
        );
    });

    it('labels listed highlights and references', () => {
        expect(formatListedParagraph('sermon', 45, undefined)).toBe('45');
        expect(formatListedParagraph('book', 19, undefined)).toBeNull();
        expect(
            formatListedParagraph('book', 19, buildBookCitation(1, 'en', '3', reference())),
        ).toBe('p. 135');
    });
});
