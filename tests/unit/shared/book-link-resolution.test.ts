import { describe, expect, it, vi } from 'vitest';
import type { BookChapterContent } from '@shared/books.types';
import { parseCitedPages, resolveBookLink, type BookCatalogue } from '@shared/book-link-resolution';
import { CHURCH_AGES_FR, CHURCH_AGES_CHAPTERS, CHAPTER_THREE } from '../../helpers/renderer-books';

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
