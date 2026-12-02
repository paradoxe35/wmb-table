import type { BookChapterContent } from '@shared/books.types';
import { useBooksStore } from '@renderer/stores/books.store';

const MAX_CACHE_ENTRIES = 50;

const chapterContentCache = new Map<string, BookChapterContent>();
const pendingReads = new Map<string, Promise<BookChapterContent | null>>();
let cachedInstallRevision = 0;

/** An installed or updated pack may change the text, so its chapters are read again. */
export function forgetChaptersOfOlderPacks(installedRevision: number): void {
    if (installedRevision === cachedInstallRevision) return;
    chapterContentCache.clear();
    pendingReads.clear();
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

export function cachedBookChapter(key: string): BookChapterContent | undefined {
    return chapterContentCache.get(key);
}

/** Reads a chapter once: the view, a jump into it and the chat's links share one request. */
export function readBookChapter(
    bookId: number,
    languageCode: string,
    chapter: number,
): Promise<BookChapterContent | null> {
    forgetChaptersOfOlderPacks(useBooksStore.getState().installedRevision);
    const key = buildBookChapterKey(languageCode, bookId, chapter);
    const cached = chapterContentCache.get(key);
    if (cached) return Promise.resolve(cached);
    const pending = pendingReads.get(key);
    if (pending) return pending;

    const read = window.api.books
        .getChapterContent(bookId, languageCode, chapter)
        .then((content) => {
            if (content && pendingReads.get(key) === read) remember(key, content);
            return content;
        })
        .finally(() => {
            if (pendingReads.get(key) === read) pendingReads.delete(key);
        });
    pendingReads.set(key, read);
    return read;
}
