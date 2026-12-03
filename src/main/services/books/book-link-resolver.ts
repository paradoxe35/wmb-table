import type { BookLinkResolver } from '@main/lib/ai-chat-export';
import { resolveBookLink, type BookCatalogue } from '@shared/book-link-resolution';
import { parseWmbLink } from '@shared/wmb-link';
import * as booksService from './books.service';

const libraryCatalogue: BookCatalogue = {
    getBooks: async (libraryLanguage) => booksService.getBooks(libraryLanguage),
    getChapters: async (bookId, languageCode) => booksService.getChapters(bookId, languageCode),
    getChapterContent: (bookId, languageCode, chapter) =>
        booksService.getChapterContent(bookId, languageCode, chapter),
};

/** Checks book links against the library the same way the chat's chips do. */
export function createBookLinkResolver(libraryLanguage: string | null): BookLinkResolver {
    return async (href, label) => {
        const ref = parseWmbLink(href);
        if (ref?.type !== 'book') return { status: 'unverified' };
        return resolveBookLink(ref, label, libraryLanguage, libraryCatalogue);
    };
}
