import { useCallback, useEffect, useState } from 'react';
import type { BookChapterSummary } from '@shared/books.types';

/** Chapter lists come from the bundled catalogue and never change while the app runs. */
const chapterListCache = new Map<string, BookChapterSummary[]>();

export type BookChaptersStatus = 'idle' | 'loading' | 'ready' | 'error';

export function useBookChapters(bookId: number | undefined, languageCode: string | undefined) {
    const key = bookId != null && languageCode ? `${languageCode}:${bookId}` : null;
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
