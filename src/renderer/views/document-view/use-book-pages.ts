import { useCallback, useEffect, useMemo, useState, type RefObject } from 'react';
import type { BookChapterContent, BookChapterSummary, BookPageStop } from '@shared/books.types';
import { buildBookDocumentIdentity, buildParagraphReference, type BookTab } from '@shared/types';
import { useDocumentTabsStore } from '@renderer/stores';
import {
    findBookPageChapter,
    findBookPageStop,
    getBookPageRange,
    listChapterPageStops,
    type BookPageRange,
} from './book-pages';
import { readCurrentBookPage, scrollToBookPage } from './book-page-jump';
import { readBookChapter } from './hooks';

export interface BookPages {
    languageCode: string;
    range: BookPageRange;
    /** The printed pages of the open chapter, in reading order. */
    stops: BookPageStop[];
    currentPage: string | null;
    goToPage: (page: number) => void;
}

function useCurrentBookPage(
    containerRef: RefObject<HTMLDivElement | null>,
    stops: BookPageStop[],
): string | null {
    const [current, setCurrent] = useState<string | null>(null);

    useEffect(() => {
        const container = containerRef.current;
        if (!container || stops.length === 0) {
            setCurrent(null);
            return;
        }
        let frame = 0;
        const update = () => {
            frame = 0;
            setCurrent(readCurrentBookPage(container, stops));
        };
        const schedule = () => {
            if (!frame) frame = requestAnimationFrame(update);
        };
        schedule();
        container.addEventListener('scroll', schedule, { passive: true });
        return () => {
            container.removeEventListener('scroll', schedule);
            cancelAnimationFrame(frame);
        };
    }, [containerRef, stops]);

    return current;
}

/** The printed pages of the book: where the reader is, and a jump to any page, in any chapter. */
export function useBookPages(
    containerRef: RefObject<HTMLDivElement | null>,
    tab: BookTab | null,
    content: BookChapterContent | null,
    chapters: BookChapterSummary[],
    goToChapter: (chapter: number) => void,
): BookPages | null {
    const setPendingNavigation = useDocumentTabsStore((s) => s.setPendingNavigation);
    const range = useMemo(
        () => (content ? getBookPageRange(content.book.bookId, chapters) : null),
        [content, chapters],
    );
    const stops = useMemo(
        () => (content && range ? listChapterPageStops(content.paragraphs) : []),
        [content, range],
    );
    const currentPage = useCurrentBookPage(containerRef, stops);

    const goToPage = useCallback(
        async (page: number) => {
            if (!tab || !content) return;
            const { bookId, bookLanguageCode } = tab;
            const chapter = findBookPageChapter(chapters, page);
            if (chapter == null) return;
            if (chapter === content.chapter.chapter) {
                const stop = findBookPageStop(stops, page);
                if (stop) scrollToBookPage(containerRef.current, stop);
                return;
            }
            const target = await readBookChapter(bookId, bookLanguageCode, chapter).catch(
                () => null,
            );
            const stop = target && findBookPageStop(listChapterPageStops(target.paragraphs), page);
            if (stop) {
                const identity = buildBookDocumentIdentity(bookId, chapter, bookLanguageCode);
                setPendingNavigation({
                    target: identity,
                    documentReference: buildParagraphReference(
                        identity,
                        stop.lineIndex,
                        bookLanguageCode,
                    ),
                    bookPage: stop,
                });
            }
            goToChapter(chapter);
        },
        [tab, content, chapters, stops, containerRef, goToChapter, setPendingNavigation],
    );

    return useMemo(
        () =>
            content && range
                ? {
                      languageCode: content.book.languageCode,
                      range,
                      stops,
                      currentPage,
                      goToPage: (page: number) => void goToPage(page),
                  }
                : null,
        [content, range, stops, currentPage, goToPage],
    );
}
