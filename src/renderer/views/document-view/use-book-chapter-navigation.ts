import { useCallback } from 'react';
import type { BookTab } from '@shared/types';
import { buildBookDocumentId, getTabKey } from '@shared/types';
import { useBookChapters } from '@renderer/hooks/use-book-chapters';
import { usePrepareTabIdentityChange } from '@renderer/hooks';
import { useDocumentTabsStore, selectActiveTabKey } from '@renderer/stores';
import { buildBookChapterTabTitle } from '@renderer/lib/book-display';
import type { BookInfo } from '@shared/books.types';

/** Previous and next chapter reuse the open tab, like the Bible's chapter arrows. */
export function useBookChapterNavigation(activeTab: BookTab | null, book: BookInfo | undefined) {
    const updateBookTab = useDocumentTabsStore((s) => s.updateBookTab);
    const activateTab = useDocumentTabsStore((s) => s.activateTab);
    const activeTabKey = useDocumentTabsStore(selectActiveTabKey);
    const prepareTabIdentityChange = usePrepareTabIdentityChange();
    const { chapters } = useBookChapters(activeTab?.bookId, activeTab?.bookLanguageCode);

    const currentIndex = chapters.findIndex(
        (chapter) => chapter.chapter === activeTab?.bookChapter,
    );
    const previous = currentIndex > 0 ? chapters[currentIndex - 1] : null;
    const next =
        currentIndex >= 0 && currentIndex < chapters.length - 1 ? chapters[currentIndex + 1] : null;

    const navigateTo = useCallback(
        (target: (typeof chapters)[number] | null) => {
            if (!target || !activeTab || !activeTabKey) return;
            const targetKey = getTabKey({
                type: 'book',
                documentId: buildBookDocumentId(activeTab.bookId, target.chapter),
                bookLanguageCode: activeTab.bookLanguageCode,
            });
            const alreadyOpen = useDocumentTabsStore
                .getState()
                .tabs.some((tab) => getTabKey(tab) === targetKey);
            if (alreadyOpen) {
                activateTab(targetKey);
                return;
            }
            prepareTabIdentityChange(activeTabKey, { stopTts: true });
            updateBookTab(activeTabKey, {
                title: buildBookChapterTabTitle(book, target),
                bookChapter: target.chapter,
            });
        },
        [activeTab, activeTabKey, activateTab, book, prepareTabIdentityChange, updateBookTab],
    );

    const goPrev = useCallback(() => navigateTo(previous), [navigateTo, previous]);
    const goNext = useCallback(() => navigateTo(next), [navigateTo, next]);
    const goToChapter = useCallback(
        (chapter: number) => navigateTo(chapters.find((item) => item.chapter === chapter) ?? null),
        [navigateTo, chapters],
    );

    return { chapters, hasPrev: !!previous, hasNext: !!next, goPrev, goNext, goToChapter };
}
