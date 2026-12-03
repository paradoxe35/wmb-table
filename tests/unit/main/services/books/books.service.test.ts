import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type Database from 'better-sqlite3';
import { _setBooksDbForTesting } from '@main/database/books-db';
import { createBooksFixtureDb } from '../../../../helpers/books-fixture';

const { installedPacks, outdatedPacks, getBookChapterLinesMock } = vi.hoisted(() => ({
    installedPacks: new Set<string>(),
    outdatedPacks: new Set<string>(),
    getBookChapterLinesMock: vi.fn(),
}));

vi.mock('electron', () => ({ app: { isPackaged: false } }));
vi.mock('electron-log', () => ({ default: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock('@main/services/tantivy.service', () => ({
    isBookIndexInstalled: (langCode: string) => installedPacks.has(langCode),
    getBookChapterLines: getBookChapterLinesMock,
}));
vi.mock('@main/services/books/book-pack.service', () => ({
    isBookPackUpdateAvailable: (langCode: string) => outdatedPacks.has(langCode),
}));

const booksService = await import('@main/services/books/books.service');

let db: Database.Database;

beforeAll(() => {
    db = createBooksFixtureDb();
    _setBooksDbForTesting(db);
});

afterAll(() => {
    _setBooksDbForTesting(null);
    db.close();
});

beforeEach(() => {
    installedPacks.clear();
    outdatedPacks.clear();
    getBookChapterLinesMock.mockReset();
});

describe('resolveBookLanguage', () => {
    it('uses the library language when it has the text of the book', () => {
        expect(booksService.resolveBookLanguage(1, 'fr')).toEqual({
            languageCode: 'fr',
            isFallback: false,
        });
        expect(booksService.resolveBookLanguage(2, 'fr')).toEqual({
            languageCode: 'fr',
            isFallback: false,
        });
    });

    it('falls back to English per book: Afrikaans has only Church Ages', () => {
        expect(booksService.resolveBookLanguage(1, 'af')).toEqual({
            languageCode: 'af',
            isFallback: false,
        });
        expect(booksService.resolveBookLanguage(2, 'af')).toEqual({
            languageCode: 'en',
            isFallback: true,
        });
    });

    it('falls back when the title is PDF-only or the text pack is "0.00 MB" (ar, sq)', () => {
        for (const lang of ['ar', 'sq']) {
            expect(booksService.resolveBookLanguage(1, lang)).toEqual({
                languageCode: 'en',
                isFallback: true,
            });
            expect(booksService.resolveBookLanguage(2, lang)).toEqual({
                languageCode: 'en',
                isFallback: true,
            });
        }
    });

    it('uses English without a fallback flag for a null or English library language', () => {
        expect(booksService.resolveBookLanguage(1, null)).toEqual({
            languageCode: 'en',
            isFallback: false,
        });
        expect(booksService.resolveBookLanguage(2, 'en')).toEqual({
            languageCode: 'en',
            isFallback: false,
        });
    });

    it('falls back for a language the catalogue does not know', () => {
        expect(booksService.resolveBookLanguage(1, 'zz')).toEqual({
            languageCode: 'en',
            isFallback: true,
        });
    });
});

describe('getBooks', () => {
    it('lists only books 1 and 2, titled as the book writes them, with the pack of the resolved language', () => {
        installedPacks.add('fr');
        const books = booksService.getBooks('fr');

        expect(books.map((book) => book.bookId)).toEqual([1, 2]);
        expect(books[0]).toEqual({
            bookId: 1,
            slug: 'church-ages',
            title: 'Exposé Des Sept Âges De L’Église',
            languageCode: 'fr',
            isFallback: false,
            chapterName: 'Chapitre',
            shortChapterName: null,
            chapterCount: 2,
            pack: {
                languageCode: 'fr',
                fileName: 'index-books-fr.zip',
                fileSize: Math.round(11.68 * 1024 * 1024),
                installed: true,
                updateAvailable: false,
            },
        });
        expect(books[1]).toMatchObject({
            title: 'Pierres de Construction Spirituelle',
            chapterName: 'Pierre de Construction Spirituelle',
            shortChapterName: 'Pierre',
            chapterCount: 1,
        });
    });

    it('keeps the chapter names as the book writes them, in every script', () => {
        const chapterNamesOf = (lang: string) =>
            booksService
                .getBooks(lang)
                .map((book) => [book.languageCode, book.chapterName, book.shortChapterName]);

        expect(chapterNamesOf('fr')).toEqual([
            ['fr', 'Chapitre', null],
            ['fr', 'Pierre de Construction Spirituelle', 'Pierre'],
        ]);
        expect(chapterNamesOf('en')[1]).toEqual(['en', 'Spiritual Building Stone', 'Stone']);
        expect(chapterNamesOf('af')[0]).toEqual(['af', 'Hoofstuk', null]);
        expect(booksService.getBookInfo(2, 'ar')).toMatchObject({
            chapterName: 'حجر البناء الروحي',
            shortChapterName: 'حجر',
        });
        expect(booksService.getBookInfo(2, 'sq')).toMatchObject({
            chapterName: 'Guri i Ndërtimit Frymor',
            shortChapterName: 'Gur',
        });
    });

    it('mixes languages for Afrikaans and reports packs that are not installed', () => {
        const books = booksService.getBooks('af');
        expect(books.map((book) => [book.bookId, book.languageCode, book.isFallback])).toEqual([
            [1, 'af', false],
            [2, 'en', true],
        ]);
        expect(books.every((book) => book.pack.installed === false)).toBe(true);
        expect(books[1].pack.fileName).toBe('index-books-en.zip');
    });

    it('flags the pack of each book whose language has a newer pack', () => {
        installedPacks.add('af').add('en');
        outdatedPacks.add('en');
        const books = booksService.getBooks('af');
        expect(books.map((book) => [book.languageCode, book.pack.updateAvailable])).toEqual([
            ['af', false],
            ['en', true],
        ]);
    });

    it('returns no books when the catalogue is missing', () => {
        _setBooksDbForTesting(null);
        try {
            expect(booksService.getBooks('fr')).toEqual([]);
            expect(booksService.getChapters(1, 'fr')).toEqual([]);
            expect(booksService.resolveBookLanguage(1, 'fr')).toBeNull();
        } finally {
            _setBooksDbForTesting(db);
        }
    });
});

describe('getChapters', () => {
    it('returns chapters in order with labels, titles as written and plain section titles', () => {
        expect(booksService.getChapters(1, 'en')).toEqual([
            { chapter: 0, label: '', title: 'Introduction', sections: [] },
            {
                chapter: 1,
                label: '1',
                title: 'THE REVELATION OF JESUS CHRIST',
                sections: [
                    { lineIndex: 1, title: 'Revelation 1:1-20' },
                    { lineIndex: 3, title: 'THE LORD’S DAY' },
                ],
            },
        ]);
    });

    it('keeps French titles and sections as written', () => {
        const [, patmos] = booksService.getChapters(1, 'fr');
        expect(patmos).toEqual({
            chapter: 2,
            label: '2',
            title: 'La Vision de Patmos',
            sections: [
                { lineIndex: 1, title: 'Apocalypse 1.9-20' },
                { lineIndex: 3, title: 'DANS L’ESPRIT AU JOUR DU SEIGNEUR' },
            ],
        });
        expect(booksService.getChapters(2, 'fr')[0].title).toBe(
            'LE MYSTÈRE DE LA CROIX EST MAINTENANT RÉVÉLÉ - La chrétienté est une abnégation de soi',
        );
    });

    it('returns nothing for an unsupported book or language', () => {
        expect(booksService.getChapters(4, 'en')).toEqual([]);
        expect(booksService.getChapters(1, 'zz')).toEqual([]);
    });
});

describe('getChapterContent', () => {
    it('maps kinds, title-cases headings and keeps text markup', async () => {
        getBookChapterLinesMock.mockResolvedValue([
            { lineIndex: 1, contentKind: 1, content: '^Revelation 1:1-20^' },
            { lineIndex: 2, contentKind: 0, content: 'On *the Lord’s day*.' },
            { lineIndex: 3, contentKind: 1, content: 'THE LORD’S DAY' },
            { lineIndex: 4, contentKind: 2, content: '^Exodus 12:13^' },
            { lineIndex: 5, contentKind: 9, content: 'unknown kind' },
        ]);

        const content = await booksService.getChapterContent(1, 'en', 1);

        expect(getBookChapterLinesMock).toHaveBeenCalledWith('en', 1, 1);
        expect(content?.book).toMatchObject({ bookId: 1, languageCode: 'en', chapterCount: 2 });
        expect(content?.chapter.title).toBe('THE REVELATION OF JESUS CHRIST');
        expect(content?.paragraphs).toEqual([
            { lineIndex: 1, kind: 'heading', content: '^Revelation 1:1-20^' },
            { lineIndex: 2, kind: 'text', content: 'On *the Lord’s day*.' },
            { lineIndex: 3, kind: 'heading', content: 'The Lord’s Day' },
            { lineIndex: 4, kind: 'epigraph', content: '^Exodus 12:13^' },
            { lineIndex: 5, kind: 'text', content: 'unknown kind' },
        ]);
    });

    it('turns acute accents used as apostrophes into apostrophes in every line kind', async () => {
        getBookChapterLinesMock.mockResolvedValue([
            { lineIndex: 1, contentKind: 1, content: 'L ´ÂGE DE L´ÉPOUSE' },
            { lineIndex: 2, contentKind: 0, content: '*C´est* ce qui s ´est passé, dit-il.' },
            { lineIndex: 3, contentKind: 2, content: '^Dans la maison de mon Père´s^' },
            { lineIndex: 4, contentKind: 0, content: 'qu’elle fasse, ´Le toucher`' },
        ]);

        const content = await booksService.getChapterContent(1, 'en', 1);

        expect(content?.paragraphs.map((paragraph) => paragraph.content)).toEqual([
            'L’Âge De L’Épouse',
            '*C’est* ce qui s’est passé, dit-il.',
            '^Dans la maison de mon Père’s^',
            'qu’elle fasse, ´Le toucher`',
        ]);
    });

    it('returns null for an unknown chapter or book without reading the pack', async () => {
        expect(await booksService.getChapterContent(1, 'en', 99)).toBeNull();
        expect(await booksService.getChapterContent(4, 'en', 0)).toBeNull();
        expect(getBookChapterLinesMock).not.toHaveBeenCalled();
    });

    it('passes on the error when the pack is not installed', async () => {
        getBookChapterLinesMock.mockRejectedValue(new Error('Book pack "fr" is not installed'));
        await expect(booksService.getChapterContent(1, 'fr', 2)).rejects.toThrow(
            'Book pack "fr" is not installed',
        );
    });
});
