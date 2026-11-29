import { useEffect, useState } from 'react';
import type { BookSummary } from '@shared/books.types';
import type { DocumentTab } from '@shared/types';
import { buildBookChapterFullTitle } from '@renderer/lib/book-display';
import { useBookChapters } from './use-book-chapters';

/** The catalogue is bundled and never changes while the app runs. */
const booksByLanguage = new Map<string, Promise<BookSummary[]>>();

function loadBooks(languageCode: string): Promise<BookSummary[]> {
    let books = booksByLanguage.get(languageCode);
    if (!books) {
        books = window.api.books.getBooks(languageCode);
        booksByLanguage.set(languageCode, books);
        books.catch(() => booksByLanguage.delete(languageCode));
    }
    return books;
}

function useBookSummary(bookId: number | undefined, languageCode: string | undefined) {
    const [book, setBook] = useState<BookSummary | undefined>();

    useEffect(() => {
        if (bookId == null || !languageCode) return;
        let cancelled = false;
        loadBooks(languageCode)
            .then((books) => {
                if (!cancelled) setBook(books.find((item) => item.bookId === bookId));
            })
            .catch(() => undefined);
        return () => {
            cancelled = true;
        };
    }, [bookId, languageCode]);

    return book?.bookId === bookId ? book : undefined;
}

export interface BookTabDetails {
    /** The chapter label shown in the tab's round marker; '' for the Introduction. */
    chapterLabel: string;
    /** "Chapitre 3 · L’Âge De L’Église D’Éphèse — Exposé Des Sept Âges De L’Église" */
    fullTitle: string;
}

/** Null for other tabs, and until the chapter list of the book has loaded. */
export function useBookTabDetails(tab: DocumentTab | null | undefined): BookTabDetails | null {
    const bookTab = tab?.type === 'book' ? tab : null;
    const { chapters } = useBookChapters(bookTab?.bookId, bookTab?.bookLanguageCode);
    const book = useBookSummary(bookTab?.bookId, bookTab?.bookLanguageCode);
    const chapter = bookTab && chapters.find((item) => item.chapter === bookTab.bookChapter);
    if (!chapter) return null;
    return { chapterLabel: chapter.label, fullTitle: buildBookChapterFullTitle(book, chapter) };
}
