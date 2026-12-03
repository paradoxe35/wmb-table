import { useCallback, useEffect, useState } from 'react';
import type { BookSummary } from '@shared/books.types';
import { useAppStore, useBooksStore } from '@renderer/stores';

export interface SidebarBooksState {
    status: 'loading' | 'ready' | 'error';
    books: BookSummary[];
}

/** The books for the library language, asked again when it changes or a pack is installed. */
export function useSidebarBooks() {
    const contentLanguage = useAppStore((s) => s.contentLanguage);
    const installedRevision = useBooksStore((s) => s.installedRevision);
    const [state, setState] = useState<SidebarBooksState>({ status: 'loading', books: [] });
    const [attempt, setAttempt] = useState(0);

    useEffect(() => {
        let cancelled = false;
        setState((previous) => ({ status: 'loading', books: previous.books }));
        window.api.books
            .getBooks(contentLanguage)
            .then((books) => {
                if (!cancelled) setState({ status: 'ready', books });
            })
            .catch(() => {
                if (!cancelled) setState({ status: 'error', books: [] });
            });
        return () => {
            cancelled = true;
        };
    }, [contentLanguage, installedRevision, attempt]);

    const retry = useCallback(() => setAttempt((value) => value + 1), []);
    return { ...state, contentLanguage, retry };
}
