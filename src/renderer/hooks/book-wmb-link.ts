import { message } from 'antd';
import type { BookChapterSummary, BookInfo } from '@shared/books.types';
import {
    buildBookDocumentIdentity,
    buildParagraphReference,
    type BookDocumentIdentity,
    type DocumentReference,
} from '@shared/types';
import type { BookWmbRef } from '@shared/wmb-link';
import { buildBookChapterTabTitle, formatBookChapterShortLabel } from '@renderer/lib/book-display';
import i18n from '@renderer/i18n';

const MISSING_BOOK_PASSAGE_MESSAGE_KEY = 'missing-book-passage';

export interface BookChapterHeading {
    bookTitle: string;
    /** "Chapter 3", "Stone 12", or the chapter title for an unnumbered chapter. */
    chapterHeading: string;
    chapterTitle: string;
    tabTitle: string;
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
    return formatBookChapterShortLabel(book, chapter);
}

type BookChapterLookup = BookChapterHeading | 'missing' | 'unreadable';

async function lookUpBookChapter(ref: BookWmbRef): Promise<BookChapterLookup> {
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
        if (!chapter) return 'missing';
        return {
            bookTitle: book?.title ?? '',
            chapterHeading: formatBookChapterHeading(book, chapter),
            chapterTitle: chapter.title,
            tabTitle: buildBookChapterTabTitle(book, chapter),
            textInstalled: book?.pack.installed ?? false,
        };
    } catch {
        return 'unreadable';
    }
}

/** Null when the book or chapter is unknown in that language, or the catalogue cannot be read. */
export async function fetchBookChapterHeading(ref: BookWmbRef): Promise<BookChapterHeading | null> {
    const lookup = await lookUpBookChapter(ref);
    return typeof lookup === 'string' ? null : lookup;
}

function notifyMissingBookPassage(): void {
    void message.warning({
        key: MISSING_BOOK_PASSAGE_MESSAGE_KEY,
        content: i18n.t('Ce passage du livre est introuvable dans la bibliothèque.'),
    });
}

/**
 * Opens the chapter as a book tab and, when the link names a line, scrolls to it like a sermon
 * paragraph. A chapter the catalogue does not have is reported instead of opening an empty tab.
 */
export async function openBookWmbLink(ref: BookWmbRef, deps: OpenBookWmbLinkDeps): Promise<void> {
    const identity = buildBookDocumentIdentity(ref.bookId, ref.chapter, ref.languageCode);
    const heading = await lookUpBookChapter(ref);
    if (heading === 'missing') {
        notifyMissingBookPassage();
        return;
    }
    const title = heading === 'unreadable' ? `${ref.bookId}:${ref.chapter}` : heading.tabTitle;
    const request: BookOpenRequest = { title, ...identity };

    if (ref.line != null) {
        deps.setPendingNavigation({
            target: identity,
            documentReference: buildParagraphReference(identity, ref.line, ref.languageCode),
        });
    }
    await deps.openDocumentRequest(request);
}
