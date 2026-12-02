import { describe, expect, it, vi } from 'vitest';
import type { BookChapterContent, BookChapterSummary, BookSummary } from '@shared/books.types';
import { parseCitedPages, resolveBookLink, type BookCatalogue } from '@shared/book-link-resolution';
import {
    CHURCH_AGES_FR,
    CHURCH_AGES_CHAPTERS,
    CHAPTER_THREE,
    STONES_EN_FALLBACK,
} from '../../helpers/renderer-books';

const CHAPTERS = CHURCH_AGES_CHAPTERS.filter((chapter) => chapter.chapter !== 13);

function catalogue(overrides: Partial<BookCatalogue> = {}): BookCatalogue {
    return {
        getBooks: vi.fn(async () => [CHURCH_AGES_FR]),
        getChapters: vi.fn(async () => CHAPTERS),
        getChapterContent: vi.fn(async (): Promise<BookChapterContent> => CHAPTER_THREE),
        ...overrides,
    };
}

const ref = (chapter: number, line?: number) => ({
    type: 'book' as const,
    bookId: 1,
    languageCode: 'fr',
    chapter,
    ...(line != null && { line }),
});

describe('parseCitedPages', () => {
    it.each([
        ['Exposé, p. 235', { first: '235', last: '235' }],
        ['An Exposition, « L’Âge de l’Église de SARDES », p. 89-90', { first: '89', last: '90' }],
        ['Exposé, pp. 135–136', { first: '135', last: '136' }],
        ['Una Exposición, ¶ 88 (p. 21)', { first: '21', last: '21' }],
        ['Darlegung, S. 12–13', { first: '12', last: '13' }],
        ['Exposé, Chapitre 7', null],
        ['', null],
    ])('reads %j', (label, expected) => {
        expect(parseCitedPages(label)).toEqual(expected);
    });
});

describe('resolveBookLink', () => {
    it('cites the chapter when the edition has no page data for the line', async () => {
        await expect(
            resolveBookLink(ref(3, 5), 'Exposé, p. 70', 'fr', catalogue()),
        ).resolves.toEqual({
            status: 'resolved',
            href: 'wmb://book/1/fr/3/5',
            label: 'Exposé Des Sept Âges De L’Église, Chapitre 3',
        });
    });

    it('opens a chapter whose text is not downloaded without reading it, keeping the line', async () => {
        const notInstalled = catalogue({
            getBooks: vi.fn(async () => [
                { ...CHURCH_AGES_FR, pack: { ...CHURCH_AGES_FR.pack, installed: false } },
            ]),
        });

        await expect(resolveBookLink(ref(3, 4), 'p. 66', 'fr', notInstalled)).resolves.toEqual({
            status: 'resolved',
            href: 'wmb://book/1/fr/3/4',
            label: 'Exposé Des Sept Âges De L’Église, Chapitre 3',
        });
        expect(notInstalled.getChapterContent).not.toHaveBeenCalled();
    });

    it('drops a line key the chapter does not have', async () => {
        await expect(resolveBookLink(ref(3, 99), 'Exposé', 'fr', catalogue())).resolves.toEqual({
            status: 'resolved',
            href: 'wmb://book/1/fr/3',
            label: 'Exposé Des Sept Âges De L’Église, Chapitre 3',
        });
    });

    it('cites the Introduction by its title', async () => {
        await expect(resolveBookLink(ref(0), '', 'fr', catalogue())).resolves.toMatchObject({
            href: 'wmb://book/1/fr/0',
            label: 'Exposé Des Sept Âges De L’Église, Introduction',
        });
    });

    it('cannot place a book the library does not have', async () => {
        await expect(
            resolveBookLink({ ...ref(3), bookId: 9 }, 'Exposé', 'fr', catalogue()),
        ).resolves.toEqual({ status: 'unresolved', reason: 'book' });
    });

    it('cannot place an unknown chapter whose label names none', async () => {
        await expect(
            resolveBookLink(ref(13), 'Exposé Des Sept Âges De L’Église, p. 91', 'fr', catalogue()),
        ).resolves.toEqual({ status: 'unresolved', reason: 'page-only' });
    });

    it('says the chapter is unknown when the label cites no page either', async () => {
        await expect(
            resolveBookLink(ref(13), 'Exposé Des Sept Âges De L’Église', 'fr', catalogue()),
        ).resolves.toEqual({ status: 'unresolved', reason: 'chapter' });
    });

    it('leaves the link alone when the catalogue cannot be read', async () => {
        const broken = catalogue({ getBooks: vi.fn(async () => Promise.reject(new Error('ipc'))) });

        await expect(resolveBookLink(ref(3, 4), 'p. 66', 'fr', broken)).resolves.toEqual({
            status: 'unverified',
        });
    });
});

describe('resolveBookLink for Building Stones of another edition', () => {
    const stoneBook = (languageCode: string, installed: boolean): BookSummary => ({
        ...STONES_EN_FALLBACK,
        languageCode,
        isFallback: false,
        pack: { ...STONES_EN_FALLBACK.pack, languageCode, installed },
    });
    const stone = (chapter: number, label: string, sermonDates: string[]): BookChapterSummary => ({
        chapter,
        label,
        title: `Stone ${label}`,
        sections: [],
        sermonDates,
    });
    const STONES: Record<string, BookChapterSummary[]> = {
        fr: [stone(10, '38A', ['63-0324', '65-0725']), stone(11, '38B', ['56-0408', '64-0802'])],
        en: [stone(37, '38B', ['56-0408', '64-0802']), stone(38, '38A', ['52-0725', '62-1230'])],
    };
    const stones = (englishInstalled: boolean): BookCatalogue => ({
        getBooks: vi.fn(async (language: string | null) => [
            stoneBook(language === 'en' ? 'en' : 'fr', language === 'en' ? englishInstalled : true),
        ]),
        getChapters: vi.fn(async (_bookId: number, language: string) => STONES[language] ?? []),
        getChapterContent: vi.fn(async (_bookId: number, language: string, chapter: number) => ({
            book: stoneBook(language, true),
            chapter: STONES[language].find((candidate) => candidate.chapter === chapter)!,
            paragraphs: [{ lineIndex: 4, kind: 'text' as const, content: 'Texte' }],
        })),
    });
    const stoneRef = (languageCode: string, chapter: number, line?: number) => ({
        type: 'book' as const,
        bookId: 2,
        languageCode,
        chapter,
        ...(line != null && { line }),
    });

    it('opens the French Stone citing the same sermons, whatever its number or place', async () => {
        await expect(
            resolveBookLink(stoneRef('en', 37, 4), 'Stone 38', 'fr', stones(true)),
        ).resolves.toMatchObject({ status: 'resolved', href: 'wmb://book/2/fr/11' });
    });

    it('opens a Stone with no provable French twin in English when that text is downloaded', async () => {
        await expect(
            resolveBookLink(stoneRef('en', 38, 4), 'Stone 38', 'fr', stones(true)),
        ).resolves.toMatchObject({ status: 'resolved', href: 'wmb://book/2/en/38/4' });
    });

    it('disables it when the English text is not downloaded either', async () => {
        await expect(
            resolveBookLink(stoneRef('en', 38, 4), 'Stone 38', 'fr', stones(false)),
        ).resolves.toEqual({ status: 'unresolved', reason: 'other-edition' });
    });

    it('keeps a French Stone link as it is, even when another Stone prints its number', async () => {
        await expect(
            resolveBookLink(stoneRef('fr', 11, 2), 'n° 38', 'fr', stones(true)),
        ).resolves.toMatchObject({ status: 'resolved', href: 'wmb://book/2/fr/11' });
    });
});
