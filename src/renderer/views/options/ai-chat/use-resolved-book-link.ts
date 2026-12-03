import { useEffect, useState } from 'react';
import type { BookChapterSummary, BookSummary } from '@shared/books.types';
import {
    resolveBookLink,
    type BookCatalogue,
    type ResolvedBookLink,
} from '@shared/book-link-resolution';
import { parseWmbLink } from '@shared/wmb-link';
import { readBookChapter } from '@renderer/lib/book-chapter-cache';
import { useAppStore, useBooksStore } from '@renderer/stores';

const MAX_CACHED_LINKS = 500;

const settled = new Map<string, ResolvedBookLink>();
const pending = new Map<string, Promise<ResolvedBookLink>>();
const catalogueReads = new Map<string, Promise<unknown>>();
let cachedInstallRevision = 0;

/** A downloaded or updated pack changes what a link can open, so links are checked again. */
function forgetOlderPacks(installedRevision: number): void {
    if (installedRevision === cachedInstallRevision) return;
    settled.clear();
    pending.clear();
    catalogueReads.clear();
    cachedInstallRevision = installedRevision;
}

function readOnce<T>(key: string, read: () => Promise<T>): Promise<T> {
    const existing = catalogueReads.get(key) as Promise<T> | undefined;
    if (existing) return existing;
    const next = read();
    catalogueReads.set(key, next);
    next.catch(() => catalogueReads.delete(key));
    return next;
}

const windowCatalogue: BookCatalogue = {
    getBooks: (libraryLanguage) =>
        readOnce<BookSummary[]>(`books:${libraryLanguage}`, () =>
            window.api.books.getBooks(libraryLanguage),
        ),
    getChapters: (bookId, languageCode) =>
        readOnce<BookChapterSummary[]>(`chapters:${languageCode}:${bookId}`, () =>
            window.api.books.getChapters(bookId, languageCode),
        ),
    getChapterContent: readBookChapter,
};

function linkKey(href: string, label: string, libraryLanguage: string | null): string {
    return JSON.stringify([href, label, libraryLanguage]);
}

function resolveOnce(href: string, label: string, libraryLanguage: string | null) {
    const key = linkKey(href, label, libraryLanguage);
    const existing = pending.get(key);
    if (existing) return existing;
    const ref = parseWmbLink(href);
    if (ref?.type !== 'book') return Promise.resolve<ResolvedBookLink>({ status: 'unverified' });
    if (settled.size >= MAX_CACHED_LINKS) settled.clear();
    const resolution = resolveBookLink(ref, label, libraryLanguage, windowCatalogue).then(
        (link) => {
            if (pending.get(key) === resolution && link.status !== 'unverified') {
                settled.set(key, link);
            }
            pending.delete(key);
            return link;
        },
    );
    pending.set(key, resolution);
    return resolution;
}

/**
 * What a book link of an answer opens and how it is cited; null while it is being checked and
 * for a link that is not a book link. A link checked before is known on the first render.
 */
export function useResolvedBookLink(
    href: string | undefined,
    label: string,
): ResolvedBookLink | null {
    const libraryLanguage = useAppStore((s) => s.contentLanguage);
    const installedRevision = useBooksStore((s) => s.installedRevision);
    forgetOlderPacks(installedRevision);
    const key = href ? `${installedRevision}:${linkKey(href, label, libraryLanguage)}` : null;
    const known = href ? settled.get(linkKey(href, label, libraryLanguage)) : undefined;
    const [resolved, setResolved] = useState<{ key: string; link: ResolvedBookLink } | null>(null);

    useEffect(() => {
        if (!href || !key || known) return;
        let current = true;
        void resolveOnce(href, label, libraryLanguage).then((link) => {
            if (current) setResolved({ key, link });
        });
        return () => {
            current = false;
        };
    }, [href, key, known, label, libraryLanguage]);

    if (!href) return null;
    return known ?? (resolved?.key === key ? resolved.link : null);
}

export function clearResolvedBookLinksForTesting(): void {
    settled.clear();
    pending.clear();
    catalogueReads.clear();
}
