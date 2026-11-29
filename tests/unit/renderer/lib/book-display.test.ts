import { describe, expect, it } from 'vitest';
import type { TFunction } from 'i18next';
import {
    bookChapterMarker,
    buildBookChapterFullTitle,
    buildBookChapterTabTitle,
    buildBookSourceTitle,
    filterBookChapters,
    formatBookChapterCount,
    formatBookChapterHeading,
    formatBookChapterShortLabel,
    describeBookSelection,
    formatBookChapterDisplayHeading,
    toBookDocumentParagraphs,
} from '@renderer/lib/book-display';
import {
    CHAPTER_THREE,
    CHAPTER_THREE_PRINTED,
    STONE_62,
    CHURCH_AGES_CHAPTERS,
    CHURCH_AGES_FR,
    STONES_EN_FALLBACK,
} from '../../../helpers/renderer-books';

const t = ((key: string, options?: { count?: number }) =>
    key.replace('{{count}}', String(options?.count ?? ''))) as unknown as TFunction;

const titles = (query: string) =>
    filterBookChapters(CHURCH_AGES_CHAPTERS, query).map((chapter) => chapter.title);

describe('chapter labels', () => {
    it('names a numbered chapter with the catalogue chapter name', () => {
        expect(formatBookChapterHeading('Chapitre', '3')).toBe('Chapitre 3');
        expect(formatBookChapterHeading(null, '3')).toBe('3');
    });

    it('gives no heading to the unnumbered Introduction', () => {
        expect(formatBookChapterHeading('Chapitre', '')).toBeNull();
    });

    it('uses the short chapter name where space is tight', () => {
        expect(formatBookChapterShortLabel(STONES_EN_FALLBACK, { label: '12', title: 'X' })).toBe(
            'Stone 12',
        );
        expect(formatBookChapterShortLabel(CHURCH_AGES_FR, { label: '3', title: 'X' })).toBe(
            'Chapitre 3',
        );
        expect(
            formatBookChapterShortLabel(CHURCH_AGES_FR, { label: '', title: 'Introduction' }),
        ).toBe('Introduction');
        expect(formatBookChapterShortLabel(undefined, { label: '4', title: 'X' })).toBe('4');
    });

    it('marks the unnumbered chapter with a bullet', () => {
        expect(bookChapterMarker('')).toBe('•');
        expect(bookChapterMarker('221')).toBe('221');
    });

    it('counts stones for Building Stones and chapters otherwise', () => {
        expect(formatBookChapterCount(t, CHURCH_AGES_FR)).toBe('11 chapitres');
        expect(formatBookChapterCount(t, STONES_EN_FALLBACK)).toBe('221 pierres');
        expect(formatBookChapterCount(t, { ...STONES_EN_FALLBACK, chapterCount: 1 })).toBe(
            '1 pierre',
        );
        expect(formatBookChapterCount(t, { ...CHURCH_AGES_FR, chapterCount: 1 })).toBe(
            '1 chapitre',
        );
    });
});

describe('book titles', () => {
    it('titles a tab with the chapter title alone, the marker carrying the number', () => {
        expect(buildBookChapterTabTitle(CHURCH_AGES_FR, CHURCH_AGES_CHAPTERS[3])).toBe(
            'L’Âge De L’Église D’Éphèse',
        );
        expect(buildBookChapterTabTitle(CHURCH_AGES_FR, CHURCH_AGES_CHAPTERS[0])).toBe(
            'Introduction',
        );
        expect(buildBookChapterTabTitle(undefined, CHURCH_AGES_CHAPTERS[3])).toBe(
            'L’Âge De L’Église D’Éphèse',
        );
    });

    it('titles a chapter with no title by its short label', () => {
        expect(buildBookChapterTabTitle(STONES_EN_FALLBACK, { label: '6', title: '' })).toBe(
            'Stone 6',
        );
        expect(buildBookChapterTabTitle(undefined, { label: '6', title: '' })).toBe('6');
    });

    it('gives the full title with the chapter label and the book for tooltips and history', () => {
        expect(buildBookChapterFullTitle(CHURCH_AGES_FR, CHURCH_AGES_CHAPTERS[3])).toBe(
            'Chapitre 3 · L’Âge De L’Église D’Éphèse — Exposé Des Sept Âges De L’Église',
        );
        expect(
            buildBookChapterFullTitle(
                {
                    title: 'Pierres De Construction Spirituelle',
                    chapterName: 'Pierre De Construction Spirituelle',
                    shortChapterName: 'Pierre',
                },
                { label: '6', title: 'La Pluie De L’Arrière-Saison' },
            ),
        ).toBe('Pierre 6 · La Pluie De L’Arrière-Saison — Pierres De Construction Spirituelle');
        expect(buildBookChapterFullTitle(CHURCH_AGES_FR, CHURCH_AGES_CHAPTERS[0])).toBe(
            'Introduction — Exposé Des Sept Âges De L’Église',
        );
    });

    it('falls back to the bare label without chapter names, and leaves out a missing book', () => {
        const noNames = { title: 'Livre', chapterName: null, shortChapterName: null };
        expect(buildBookChapterFullTitle(noNames, CHURCH_AGES_CHAPTERS[3])).toBe(
            '3 · L’Âge De L’Église D’Éphèse — Livre',
        );
        expect(buildBookChapterFullTitle(undefined, CHURCH_AGES_CHAPTERS[3])).toBe(
            '3 · L’Âge De L’Église D’Éphèse',
        );
        expect(buildBookChapterFullTitle(STONES_EN_FALLBACK, { label: '6', title: '' })).toBe(
            'Stone 6 — Spiritual Building Stones',
        );
    });

    it('cites the book with its full chapter name', () => {
        expect(buildBookSourceTitle(STONES_EN_FALLBACK, { label: '6', title: 'Latter Rain' })).toBe(
            'Spiritual Building Stones, Spiritual Building Stone 6',
        );
        expect(buildBookSourceTitle(CHURCH_AGES_FR, CHURCH_AGES_CHAPTERS[0])).toBe(
            'Exposé Des Sept Âges De L’Église, Introduction',
        );
    });
});

describe('filterBookChapters', () => {
    it('keeps every chapter in book order for an empty or blank query', () => {
        expect(titles('')).toEqual(CHURCH_AGES_CHAPTERS.map((chapter) => chapter.title));
        expect(titles('   ')).toHaveLength(CHURCH_AGES_CHAPTERS.length);
    });

    it('ignores accents, case and the kind of apostrophe', () => {
        expect(titles('eglise d’ephese')).toEqual(['L’Âge De L’Église D’Éphèse']);
        expect(titles("L'EGLISE D'EPHESE")).toEqual(['L’Âge De L’Église D’Éphèse']);
        expect(titles('résumé')).toEqual(['Résumé Des Âges']);
    });

    it('finds a chapter by number, the exact number first', () => {
        expect(titles('3')[0]).toBe('L’Âge De L’Église D’Éphèse');
        expect(titles('3')).toContain('Chapitre Treize');
        expect(titles('10')).toEqual(['Résumé Des Âges']);
    });

    it('returns nothing when no chapter matches', () => {
        expect(titles('apocalypse zzz')).toEqual([]);
    });
});

describe('toBookDocumentParagraphs', () => {
    const paragraphs = toBookDocumentParagraphs(CHAPTER_THREE.paragraphs, 'fr');

    it('keys paragraphs by line index and keeps only the plain text', () => {
        expect(paragraphs.map((p) => p.paragraphIndex)).toEqual([1, 2, 3, 4, 5]);
        expect(paragraphs[0].content).toBe('Une vraie Église et une fausse Église.');
        expect(paragraphs[0].segments.map((s) => s.text).join('')).toBe(paragraphs[0].content);
    });

    it('marks headings and epigraphs, and leaves text lines plain', () => {
        expect(paragraphs.map((p) => p.variant)).toEqual([
            undefined,
            'heading',
            'epigraph',
            'heading',
            undefined,
        ]);
    });

    it('keeps sermon citations as their own segments', () => {
        const citations = paragraphs[4].segments.filter((s) => s.type === 'citation');
        expect(citations.map((s) => (s.type === 'citation' ? s.sermonId : ''))).toEqual([
            '63-0321',
            '99-0101',
        ]);
    });
});

describe('edition citations in the chapter view', () => {
    const printed = toBookDocumentParagraphs(CHAPTER_THREE_PRINTED.paragraphs, 'fr');
    const plain = toBookDocumentParagraphs(CHAPTER_THREE.paragraphs, 'fr');
    const whole = (paragraphIndex: number, length: number) => ({
        paragraphIndex,
        startOffset: 0,
        endOffset: length,
    });

    it('shows no number unless the edition prints one, and keeps each line’s marks', () => {
        expect(printed.map((p) => p.displayNumber)).toEqual([null, null, null, null, null]);
        expect(printed[0].book).toMatchObject({ languageCode: 'fr', reference: { page: '66' } });
        expect(plain[0].book.reference).toBeUndefined();
    });

    it('cites a copied passage by the printed pages it covers', () => {
        const chapter = CHAPTER_THREE_PRINTED.chapter;
        const book = CHAPTER_THREE_PRINTED.book;
        expect(describeBookSelection(book, chapter, printed, [whole(1, 10)])).toBe(
            'Exposé Des Sept Âges De L’Église, p. 66',
        );
        expect(describeBookSelection(book, chapter, printed, [whole(1, 38), whole(5, 20)])).toBe(
            'Exposé Des Sept Âges De L’Église, pp. 66–67',
        );
        expect(describeBookSelection(book, chapter, plain, [whole(1, 10)])).toBe(
            'Exposé Des Sept Âges De L’Église, Chapitre 3',
        );
    });

    it('cites a copied Stone passage by number and footnote', () => {
        const stone = toBookDocumentParagraphs(
            STONE_62.paragraphs,
            'en',
            STONE_62.references?.notes,
        );
        expect(stone[0].book.notes.get(4)?.paragraph).toBe(23);
        expect(describeBookSelection(STONE_62.book, STONE_62.chapter, stone, [whole(1, 20)])).toBe(
            'Spiritual Building Stone No. 62, [4]',
        );
    });

    it('heads a Stone with its printed number and a chapter with its name', () => {
        expect(formatBookChapterDisplayHeading(STONE_62.book, STONE_62.chapter)).toBe(
            'Spiritual Building Stone No. 62',
        );
        expect(
            formatBookChapterDisplayHeading(
                {
                    ...STONE_62.book,
                    languageCode: 'fr',
                    chapterName: 'Pierre de Construction Spirituelle',
                },
                { label: '38A' },
            ),
        ).toBe('Pierre de Construction Spirituelle n° 38A');
        expect(formatBookChapterDisplayHeading(CHURCH_AGES_FR, { label: '3' })).toBe('Chapitre 3');
    });
});
