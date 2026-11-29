import type { BookChapterSummary, BookInfo } from '@shared/books.types';
import {
    buildBookDocumentIdentity,
    buildParagraphReference,
    type BookDocumentIdentity,
    type DocumentReference,
} from '@shared/types';
import type { BookWmbRef } from '@shared/wmb-link';

export interface BookChapterHeading {
    bookTitle: string;
    /** "Chapter 3", "Stone 12", or the chapter title for an unnumbered chapter. */
    chapterHeading: string;
    chapterTitle: string;
    textInstalled: boolean;
}

type BookOpenRequest = { title: string } & BookDocumentIdentity;

export interface OpenBookWmbLinkDeps {
    openDocumentRequest: (request: BookOpenRequest) => unknown;
    setPendingNavigation: (navigation: {
        target: BookDocumentIdentity;
        documentReference: DocumentReference;
    }) => void;
}

export function formatBookChapterHeading(
    book: Pick<BookInfo, 'chapterName' | 'shortChapterName'> | undefined,
    chapter: Pick<BookChapterSummary, 'label' | 'title'>,
): string {
    const chapterName = book?.shortChapterName || book?.chapterName;
    if (!chapter.label || !chapterName) return chapter.label || chapter.title;
    return `${chapterName} ${chapter.label}`;
}

/** Null when the book or chapter is unknown in that language, or the catalogue cannot be read. */
export async function fetchBookChapterHeading(ref: BookWmbRef): Promise<BookChapterHeading | null> {
    try {
        const [books, chapters] = await Promise.all([
            window.api.books.getBooks(ref.languageCode),
            window.api.books.getChapters(ref.bookId, ref.languageCode),
        ]);
        const book = books.find(
            (candidate) =>
                candidate.bookId === ref.bookId && candidate.languageCode === ref.languageCode,
        );
        const chapter = chapters.find((candidate) => candidate.chapter === ref.chapter);
        if (!chapter) return null;
        return {
            bookTitle: book?.title ?? '',
            chapterHeading: formatBookChapterHeading(book, chapter),
            chapterTitle: chapter.title,
            textInstalled: book?.pack.installed ?? false,
        };
    } catch {
        return null;
    }
}

function buildBookTabTitle(ref: BookWmbRef, heading: BookChapterHeading | null): string {
    if (!heading) return `${ref.bookId}:${ref.chapter}`;
    return [heading.bookTitle, heading.chapterHeading].filter(Boolean).join(' — ');
}

/** Opens the chapter as a book tab and, when the link names a line, scrolls to it like a sermon paragraph. */
export async function openBookWmbLink(ref: BookWmbRef, deps: OpenBookWmbLinkDeps): Promise<void> {
    const identity = buildBookDocumentIdentity(ref.bookId, ref.chapter, ref.languageCode);
    const title = buildBookTabTitle(ref, await fetchBookChapterHeading(ref));
    const request: BookOpenRequest = { title, ...identity };

    if (ref.line != null) {
        deps.setPendingNavigation({
            target: identity,
            documentReference: buildParagraphReference(identity, ref.line, ref.languageCode),
        });
    }
    await deps.openDocumentRequest(request);
}
