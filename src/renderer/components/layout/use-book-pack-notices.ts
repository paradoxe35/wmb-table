import { useEffect, useRef, useState } from 'react';
import type { BookPackInfo, BookSummary } from '@shared/books.types';
import type { BookPackNoticeKind } from '@renderer/components/book-pack-download';
import { useBooksStore, type BookPackStatus } from '@renderer/stores/books.store';

export interface BookPackNoticeItem {
    pack: BookPackInfo;
    kind: BookPackNoticeKind;
    finished: boolean;
}

const FINISHED_NOTICE_MS = 4000;

/** One notice per pack the books need: a download when it is missing, else its update. */
export function listBookPackNotices(books: BookSummary[]): BookPackNoticeItem[] {
    const notices = new Map<string, BookPackNoticeItem>();
    for (const { pack } of books) {
        if (notices.has(pack.languageCode)) continue;
        if (!pack.installed)
            notices.set(pack.languageCode, { pack, kind: 'download', finished: false });
        else if (pack.updateAvailable) {
            notices.set(pack.languageCode, { pack, kind: 'update', finished: false });
        }
    }
    return [...notices.values()];
}

function languagesJustInstalled(
    current: Record<string, BookPackStatus>,
    previous: Record<string, BookPackStatus>,
): string[] {
    return Object.keys(previous).filter(
        (languageCode) =>
            previous[languageCode].state === 'downloading' && !(languageCode in current),
    );
}

/** The pack notices of the book list, each kept a moment after its pack is installed to say so. */
export function useBookPackNotices(books: BookSummary[]): BookPackNoticeItem[] {
    const pending = listBookPackNotices(books);
    const pendingRef = useRef(pending);
    pendingRef.current = pending;
    const [finished, setFinished] = useState<BookPackNoticeItem[]>([]);

    useEffect(
        () =>
            useBooksStore.subscribe((state, previous) => {
                const installed = languagesJustInstalled(state.packStatus, previous.packStatus);
                const notices = pendingRef.current.filter((notice) =>
                    installed.includes(notice.pack.languageCode),
                );
                if (notices.length === 0) return;
                setFinished((list) => [
                    ...list.filter((notice) => !installed.includes(notice.pack.languageCode)),
                    ...notices.map((notice) => ({ ...notice, finished: true })),
                ]);
            }),
        [],
    );

    useEffect(() => {
        if (finished.length === 0) return;
        const id = window.setTimeout(() => setFinished([]), FINISHED_NOTICE_MS);
        return () => window.clearTimeout(id);
    }, [finished]);

    const finishedLanguages = new Set(finished.map((notice) => notice.pack.languageCode));
    return [
        ...pending.filter((notice) => !finishedLanguages.has(notice.pack.languageCode)),
        ...finished,
    ];
}
