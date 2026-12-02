import { useCallback, useEffect, useState } from 'react';
import type { BookChapterContent } from '@shared/books.types';
import type { BookTab } from '@shared/types';
import { useBooksStore } from '@renderer/stores';
import { buildReadingPositionKey } from './document-content-hooks';

const MAX_CACHE_ENTRIES = 50;

const chapterContentCache = new Map<string, BookChapterContent>();
let cachedInstallRevision = 0;

/** An installed or updated pack may change the text, so its chapters are read again. */
function forgetChaptersOfOlderPacks(installedRevision: number): void {
    if (installedRevision === cachedInstallRevision) return;
    chapterContentCache.clear();
    cachedInstallRevision = installedRevision;
}

function remember(key: string, value: BookChapterContent): void {
    chapterContentCache.delete(key);
    chapterContentCache.set(key, value);
    if (chapterContentCache.size > MAX_CACHE_ENTRIES) {
        chapterContentCache.delete(chapterContentCache.keys().next().value!);
    }
}

export function buildBookChapterKey(languageCode: string, bookId: number, chapter: number) {
    return `${languageCode}:${bookId}:${chapter}`;
}

/** Reads a chapter once: the view and a jump into it share what was read. */
export async function readBookChapter(
    bookId: number,
    languageCode: string,
    chapter: number,
): Promise<BookChapterContent | null> {
    forgetChaptersOfOlderPacks(useBooksStore.getState().installedRevision);
    const key = buildBookChapterKey(languageCode, bookId, chapter);
    const cached = chapterContentCache.get(key);
    if (cached) return cached;
    const content = await window.api.books.getChapterContent(bookId, languageCode, chapter);
    if (content) remember(key, content);
    return content;
}

type BookTabLocation = Pick<BookTab, 'bookId' | 'bookChapter' | 'bookLanguageCode'>;

/** The reading position key equals the book's identity key: `book:<lang>:<bookId>:<chapter>`. */
export function resolveBookScrollPersistence(
    tab: BookTabLocation | null,
    loadedChapterKey: string | null,
) {
    if (!tab) return { restoreIdentity: null, readingPositionKey: null };
    const chapterKey = buildBookChapterKey(tab.bookLanguageCode, tab.bookId, tab.bookChapter);
    return {
        restoreIdentity: loadedChapterKey === chapterKey ? chapterKey : null,
        readingPositionKey: buildReadingPositionKey('book', chapterKey),
    };
}

export type BookChapterError = 'pack-missing' | 'not-found' | 'failed';

async function isPackInstalled(languageCode: string): Promise<boolean> {
    const packs = await window.api.books.getInstalledPacks();
    return packs.some((pack) => pack.languageCode === languageCode);
}

export function useBookChapterContent(tab: BookTabLocation | null) {
    const installedRevision = useBooksStore((s) => s.installedRevision);
    const [content, setContent] = useState<BookChapterContent | null>(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<BookChapterError | null>(null);
    const [attempt, setAttempt] = useState(0);
    const bookId = tab?.bookId;
    const chapter = tab?.bookChapter;
    const languageCode = tab?.bookLanguageCode;

    useEffect(() => {
        if (bookId == null || chapter == null || !languageCode) {
            setContent(null);
            setLoading(false);
            setError(null);
            return;
        }

        forgetChaptersOfOlderPacks(installedRevision);
        const key = buildBookChapterKey(languageCode, bookId, chapter);
        const cached = chapterContentCache.get(key);
        setError(null);
        if (cached) {
            setContent(cached);
            setLoading(false);
            return;
        }

        let cancelled = false;
        setContent(null);
        setLoading(true);
        readBookChapter(bookId, languageCode, chapter)
            .then((next) => {
                if (cancelled) return;
                if (!next) {
                    setError('not-found');
                    return;
                }
                setContent(next);
            })
            .catch(async () => {
                const installed = await isPackInstalled(languageCode).catch(() => true);
                if (!cancelled) setError(installed ? 'failed' : 'pack-missing');
            })
            .finally(() => {
                if (!cancelled) setLoading(false);
            });

        return () => {
            cancelled = true;
        };
    }, [bookId, chapter, languageCode, installedRevision, attempt]);

    const retry = useCallback(() => setAttempt((value) => value + 1), []);
    return { content, loading, error, retry };
}
