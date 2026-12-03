import { parentPort } from 'node:worker_threads';
import {
    closeBookIndexEntry,
    closeIndexEntry,
    closeAllIndexes,
    getInstalledLanguages,
    getLoadedBookLanguages,
    initializeIndexes,
    openBookIndexEntry,
    openIndexEntry,
} from './tantivy-worker/shared';
import {
    getMatchingParagraphs,
    getSearchSnippet,
    getSermonParagraphs,
    listIndexedSermons,
    searchSermons,
} from './tantivy-worker/search-reads';
import { findSimilarSermons } from './tantivy-worker/similarity';
import {
    getBookChapterLines,
    getBookChapterMatches,
    searchBookChapters,
} from './tantivy-worker/book-reads';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface WorkerRequest {
    id: number;
    method: string;
    args: unknown[];
}

interface WorkerResponse {
    id: number;
    result?: unknown;
    error?: string;
}

// ---------------------------------------------------------------------------
// Methods exposed to main process
// ---------------------------------------------------------------------------

function initialize(
    indexesDir: string,
    langTitles: Record<string, string>,
    preloadLangCodes: string[] = [],
): void {
    initializeIndexes(indexesDir, langTitles, preloadLangCodes);
}

function openIndex(indexesDir: string, langCode: string, langEnglishTitle: string | null): void {
    openIndexEntry(indexesDir, langCode, langEnglishTitle);
}

function closeIndex(langCode: string): void {
    closeIndexEntry(langCode);
}

// ---------------------------------------------------------------------------
// Method dispatch
// ---------------------------------------------------------------------------

export const workerMethods: Record<string, (...args: never[]) => unknown> = {
    initialize,
    openIndex,
    closeIndex,
    closeAllIndexes,
    getInstalledLanguages,
    getSermonParagraphs,
    listIndexedSermons,
    searchSermons,
    getSearchSnippet,
    getMatchingParagraphs,
    findSimilarSermons,
    openBookIndex: openBookIndexEntry,
    closeBookIndex: closeBookIndexEntry,
    getLoadedBookLanguages,
    getBookChapterLines,
    searchBookChapters,
    getBookChapterMatches,
};

parentPort?.on('message', (msg: WorkerRequest) => {
    const { id, method, args } = msg;
    try {
        const fn = workerMethods[method];
        if (!fn) throw new Error(`Unknown worker method: ${method}`);
        const result = fn(...(args as never[]));
        const response: WorkerResponse = { id, result };
        parentPort!.postMessage(response);
    } catch (err) {
        const response: WorkerResponse = {
            id,
            error: err instanceof Error ? err.message : String(err),
        };
        parentPort!.postMessage(response);
    }
});
