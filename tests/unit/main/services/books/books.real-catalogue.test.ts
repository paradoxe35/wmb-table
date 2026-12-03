import { resolve } from 'node:path';
import Database from 'better-sqlite3';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { _setBooksDbForTesting } from '@main/database/books-db';

vi.mock('electron', () => ({ app: { isPackaged: false } }));
vi.mock('electron-log', () => ({ default: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock('@main/services/tantivy.service', () => ({ isBookIndexInstalled: () => false }));

const BOOKS_SQLITE = resolve(__dirname, '../../../../../resources/database/books.sqlite');
const booksService = await import('@main/services/books/books.service');

let db: Database.Database;

beforeAll(() => {
    db = new Database(BOOKS_SQLITE, { readonly: true, fileMustExist: true });
    _setBooksDbForTesting(db);
});

afterAll(() => {
    _setBooksDbForTesting(null);
    db.close();
});

function languagesOf(libraryLang: string | null) {
    return booksService
        .getBooks(libraryLang)
        .map((book) => [book.bookId, book.languageCode, book.isFallback]);
}

describe('books service on the bundled books.sqlite', () => {
    it('shows both books in French', () => {
        expect(languagesOf('fr')).toEqual([
            [1, 'fr', false],
            [2, 'fr', false],
        ]);
        const [churchAges] = booksService.getBooks('fr');
        expect(churchAges.title).toBe('Exposé Des Sept Âges De L’Église');
        expect(churchAges.chapterCount).toBe(11);
    });

    it.each([
        ['fr', 'Chapitre', 'Pierre de Construction Spirituelle', 'Pierre'],
        ['en', 'Chapter', 'Spiritual Building Stone', 'Stone'],
        ['es', 'Capítulo', 'Bloque Espiritual', 'Bloque'],
        ['pt', 'Capítulo', 'Pedra de Construção Espiritual', 'Pedra'],
        ['ru', 'Глава', 'Духовно-созидательный камень', 'Камень'],
        ['sw', 'Sura', 'Jiwe la kiroho la kujengea', 'Jiwe'],
    ])('keeps the %s chapter names as the book writes them', (lang, chapter, stone, short) => {
        const [churchAges, stones] = booksService.getBooks(lang);
        expect([churchAges.chapterName, stones.chapterName, stones.shortChapterName]).toEqual([
            chapter,
            stone,
            short,
        ]);
    });

    it.each([
        ['zh', '属灵建造的石头', '石头'],
        ['hye', 'Հոգևոր շինության քար', 'Քար'],
        ['ar', 'حجر البناء الروحي', 'حجر'],
    ])('keeps the %s Stone name readable', (lang, stone, short) => {
        expect(booksService.getBookInfo(2, lang)).toMatchObject({
            chapterName: stone,
            shortChapterName: short,
        });
    });

    it.each(['af', 'pl', 'bem'])('falls back to English for Building Stones in %s', (lang) => {
        expect(languagesOf(lang)).toEqual([
            [1, lang, false],
            [2, 'en', true],
        ]);
    });

    it.each(['ar', 'sq'])('falls back to English for both books in %s', (lang) => {
        expect(languagesOf(lang)).toEqual([
            [1, 'en', true],
            [2, 'en', true],
        ]);
    });

    it('uses English for a null library language', () => {
        expect(languagesOf(null)).toEqual([
            [1, 'en', false],
            [2, 'en', false],
        ]);
    });

    it('lists the 221 English stones and 174 French ones starting at idx 1', () => {
        expect(booksService.getChapters(2, 'en')).toHaveLength(221);
        const french = booksService.getChapters(2, 'fr');
        expect(french).toHaveLength(174);
        expect(french[0].chapter).toBe(1);
    });

    it('reads the French stones typed with acute accents as apostrophes', () => {
        const titles = new Map(
            booksService.getChapters(2, 'fr').map((chapter) => [chapter.chapter, chapter.title]),
        );
        expect(titles.get(6)).toBe('Tout Ce Que Vous Devez Faire, C’est De l’Accepter Simplement');
        expect(titles.get(8)).toBe('L’Assurance Bénie');
        expect(titles.get(11)).toBe('Revêtez-Vous Donc De Toute l’Armure De Dieu');
        expect(titles.get(176)).toBe('Nous Sommes Dans L’Âge De L’Épouse');
        expect(titles.get(172)).toBe('L’Interieur De L’interieur');
        expect(titles.get(121)).toBe('Il vous faut obéir - C’est tout !');
    });

    it('keeps the book titles, chapter titles and section titles as the book writes them', () => {
        const [, stones] = booksService.getBooks('fr');
        expect(stones.title).toBe('Pierres de Construction Spirituelle');
        const [, , patmos] = booksService.getChapters(1, 'fr');
        expect(patmos.title).toBe('La Vision de Patmos');
        expect(patmos.sections[1].title).toBe('DANS L’ESPRIT AU JOUR DU SEIGNEUR');
        const [churchAges] = booksService.getBooks('af');
        expect(churchAges.title).toBe('’N Eksposisie Van Die Sewe Kerkeeue');
    });

    it('leaves no acute accent, double space or English space before a question mark', () => {
        for (const lang of ['fr', 'en', 'de', 'pt', 'af', 'nya']) {
            const titles = booksService
                .getChapters(2, lang)
                .concat(booksService.getChapters(1, lang))
                .flatMap((chapter) => [
                    chapter.title,
                    ...chapter.sections.map((section) => section.title),
                ]);
            expect(titles.filter((title) => /´|\s{2}|\s,/.test(title))).toEqual([]);
            if (lang !== 'fr') expect(titles.filter((title) => /\s[?!]/.test(title))).toEqual([]);
        }
    });

    it('keeps the Introduction unnumbered and section line indexes', () => {
        const [introduction, first] = booksService.getChapters(1, 'en');
        expect(introduction).toMatchObject({ chapter: 0, label: '', title: 'Introduction' });
        expect(first.sections[0]).toEqual({ lineIndex: 1, title: 'Revelation 1:1-20' });
        expect(first.sections.every((section) => !/[\^*]/.test(section.title))).toBe(true);
    });
});
