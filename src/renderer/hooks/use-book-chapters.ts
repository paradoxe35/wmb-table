import { useCallback, useEffect, useState } from 'react';
import type { BookChapterSummary } from '@shared/books.types';
import { useBooksStore } from '@renderer/stores';

/**
 * Chapter lists come from the bundled catalogue, but their printed start pages exist only for
 * the installed pack, so a list is cached per pack install.
 */
const chapterListCache = new Map<string, BookChapterSummary[]>();

export type BookChaptersStatus = 'idle' | 'loading' | 'ready' | 'error';

export function useBookChapters(bookId: number | undefined, languageCode: string | undefined) {
    const installedRevision = useBooksStore((s) => s.installedRevision);
    const key =
        bookId != null && languageCode ? `${languageCode}:${bookId}:${installedRevision}` : null;
    const cached = key ? chapterListCache.get(key) : undefined;
    const [loaded, setLoaded] = useState<{ key: string; chapters: BookChapterSummary[] } | null>(
        null,
    );
    const [failedKey, setFailedKey] = useState<string | null>(null);
    const [attempt, setAttempt] = useState(0);

    useEffect(() => {
        if (!key || bookId == null || !languageCode || chapterListCache.has(key)) return;

        let cancelled = false;
        setFailedKey(null);
        window.api.books
            .getChapters(bookId, languageCode)
            .then((chapters) => {
                if (cancelled) return;
                chapterListCache.set(key, chapters);
                setLoaded({ key, chapters });
            })
            .catch(() => {
                if (!cancelled) setFailedKey(key);
            });
        return () => {
            cancelled = true;
        };
    }, [key, bookId, languageCode, attempt]);

    const retry = useCallback(() => setAttempt((value) => value + 1), []);
    const chapters = cached ?? (loaded?.key === key ? loaded.chapters : []);
    const status: BookChaptersStatus = !key
        ? 'idle'
        : cached || loaded?.key === key
          ? 'ready'
          : failedKey === key
            ? 'error'
            : 'loading';

    return { chapters, status, retry };
}
