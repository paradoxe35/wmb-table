import { describe, expect, it } from 'vitest';
import type { TFunction } from 'i18next';
import {
    bookChapterMarker,
    buildBookChapterTabTitle,
    buildBookSourceTitle,
    buildBookTabTitle,
    filterBookChapters,
    formatBookChapterCount,
    formatBookChapterHeading,
    formatBookChapterShortLabel,
    toBookDocumentParagraphs,
} from '@renderer/lib/book-display';
import {
    CHAPTER_THREE,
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
    it('titles a tab with the chapter first, then the book, so open tabs differ when cut short', () => {
        expect(buildBookChapterTabTitle(CHURCH_AGES_FR, CHURCH_AGES_CHAPTERS[3])).toBe(
            'L’Âge De L’Église D’Éphèse — Exposé Des Sept Âges De L’Église',
        );
        expect(buildBookChapterTabTitle(CHURCH_AGES_FR, CHURCH_AGES_CHAPTERS[0])).toBe(
            'Introduction — Exposé Des Sept Âges De L’Église',
        );
        expect(
            buildBookChapterTabTitle(
                {
                    title: 'Pierres De Construction Spirituelle',
                    chapterName: 'Pierre De Construction Spirituelle',
                    shortChapterName: 'Pierre',
                },
                { label: '5', title: 'La Pluie De L’Arrière-Saison' },
            ),
        ).toBe('La Pluie De L’Arrière-Saison — Pierres De Construction Spirituelle');
    });

    it('falls back to the chapter label when a chapter has no title, and to either part alone', () => {
        expect(buildBookChapterTabTitle(STONES_EN_FALLBACK, { label: '6', title: '' })).toBe(
            'Stone 6 — Spiritual Building Stones',
        );
        expect(buildBookChapterTabTitle(undefined, CHURCH_AGES_CHAPTERS[3])).toBe(
            'L’Âge De L’Église D’Éphèse',
        );
        expect(buildBookTabTitle('', 'Stone 6')).toBe('Stone 6');
        expect(buildBookTabTitle('Spiritual Building Stones', '')).toBe(
            'Spiritual Building Stones',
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
    const paragraphs = toBookDocumentParagraphs(CHAPTER_THREE.paragraphs);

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
