import { useEffect, useState } from 'react';
import { parseWmbLink, type BookWmbRef } from '@shared/wmb-link';
import { useAppStore } from '@renderer/stores';
import {
    resolveBookLink,
    type BookCatalogue,
    type ResolvedBookLink,
} from '@shared/book-link-resolution';

const MAX_CACHED_LINKS = 500;
const resolutions = new Map<string, Promise<ResolvedBookLink>>();

function windowCatalogue(): BookCatalogue {
    return {
        getBooks: (libraryLanguage) => window.api.books.getBooks(libraryLanguage),
        getChapters: (bookId, languageCode) => window.api.books.getChapters(bookId, languageCode),
        getChapterContent: (bookId, languageCode, chapter) =>
            window.api.books.getChapterContent(bookId, languageCode, chapter),
    };
}

function resolveOnce(
    ref: BookWmbRef,
    href: string,
    label: string,
    libraryLanguage: string | null,
): Promise<ResolvedBookLink> {
    const key = JSON.stringify([href, label, libraryLanguage]);
    const cached = resolutions.get(key);
    if (cached) return cached;
    if (resolutions.size >= MAX_CACHED_LINKS) resolutions.clear();
    const pending = resolveBookLink(ref, label, libraryLanguage, windowCatalogue());
    resolutions.set(key, pending);
    void pending.then((result) => {
        if (result.status === 'unverified') resolutions.delete(key);
    });
    return pending;
}

/** Null while the catalogue is read, and for a link that is not a book link. */
export function useResolvedBookLink(
    href: string | undefined,
    label: string,
): ResolvedBookLink | null {
    const libraryLanguage = useAppStore((s) => s.contentLanguage);
    const [resolved, setResolved] = useState<{ key: string; link: ResolvedBookLink } | null>(null);
    const key = JSON.stringify([href, label, libraryLanguage]);

    useEffect(() => {
        const ref = href ? parseWmbLink(href) : null;
        if (!href || ref?.type !== 'book') return;
        let current = true;
        void resolveOnce(ref, href, label, libraryLanguage).then((link) => {
            if (current) setResolved({ key, link });
        });
        return () => {
            current = false;
        };
    }, [href, key, label, libraryLanguage]);

    return resolved?.key === key ? resolved.link : null;
}

export function clearResolvedBookLinksForTesting(): void {
    resolutions.clear();
}
