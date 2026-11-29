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

    it('keeps the Introduction unnumbered and section line indexes', () => {
        const [introduction, first] = booksService.getChapters(1, 'en');
        expect(introduction).toMatchObject({ chapter: 0, label: '', title: 'Introduction' });
        expect(first.sections[0]).toEqual({ lineIndex: 1, title: 'Revelation 1:1-20' });
        expect(first.sections.every((section) => !/[\^*]/.test(section.title))).toBe(true);
    });
});
