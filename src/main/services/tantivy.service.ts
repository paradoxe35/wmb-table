import { Worker } from 'node:worker_threads';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import log from 'electron-log';
import type {
    SermonParagraph,
    MatchingParagraphSnippet,
    SimilarParagraph,
    SearchMode,
} from '@shared/types';
import * as refRepo from '@main/database/repositories/reference.repository';
import * as booksRepo from '@main/database/repositories/books.repository';
import { getBooksDir, getIndexesDir } from '@main/lib/app-paths';
import * as sermonCoverage from './sermon-coverage';
import type { IndexedTranslation } from './sermon-coverage';
import type {
    BookChapterHitResult,
    BookLineResult,
    BookMatchingLineResult,
} from './tantivy-worker/book-reads';
import workerPath from './tantivy.worker?modulePath';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type { SermonParagraph } from '@shared/types';
export type {
    BookChapterHitResult,
    BookLineResult,
    BookMatchingLineResult,
} from './tantivy-worker/book-reads';

export interface GroupedSearchHit {
    translationId: number;
    tantivySermonDate: number;
    score: number;
    bestDocAddress: { segmentOrd: number; doc: number };
    bestParagraphIndex: number;
    hitCount: number;
}

export interface SearchSermonResult {
    hits: GroupedSearchHit[];
    total: number;
    totalIsExact: boolean;
}

/** Raw result from the worker before sermon ID/title resolution. */
export interface FindSimilarRawResult {
    hits: Array<{
        translationId: number;
        tantivySermonDate: number;
        score: number;
        paragraphs: SimilarParagraph[];
    }>;
    total: number;
}

// ---------------------------------------------------------------------------
// Worker management
// ---------------------------------------------------------------------------

type IndexKind = 'sermon' | 'book';

interface IndexResidency {
    loaded: string[];
    inFlight: Map<string, number>;
    maxLoaded: number;
    open: (langCode: string) => Promise<void>;
    closeMethod: string;
    listMethod: string;
}

let worker: Worker | null = null;
let requestId = 0;
const pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();
let indexMutationQueue: Promise<void> = Promise.resolve();

// Reads that have their index open and are running in the worker, so a replacement can wait for them.
const runningReads = new Map<string, number>();
const readsFinished = new Map<string, Array<() => void>>();

function readKey(kind: IndexKind, langCode: string): string {
    return `${kind}:${langCode}`;
}

function startRead(kind: IndexKind, langCode: string): void {
    const key = readKey(kind, langCode);
    runningReads.set(key, (runningReads.get(key) ?? 0) + 1);
}

function finishRead(kind: IndexKind, langCode: string): void {
    const key = readKey(kind, langCode);
    const remaining = (runningReads.get(key) ?? 1) - 1;
    if (remaining > 0) {
        runningReads.set(key, remaining);
        return;
    }
    runningReads.delete(key);
    for (const resolve of readsFinished.get(key) ?? []) resolve();
    readsFinished.delete(key);
}

function waitForRunningReads(kind: IndexKind, langCode: string): Promise<void> {
    const key = readKey(kind, langCode);
    if (!runningReads.has(key)) return Promise.resolve();
    return new Promise((resolve) => {
        readsFinished.set(key, [...(readsFinished.get(key) ?? []), resolve]);
    });
}

// Installed sermon languages are discovered from disk. `loaded` tracks worker residency;
// books have their own budget so reading a book never evicts the sermon index, or the reverse.
let installedLanguagesCache: string[] = [];
const residency: Record<IndexKind, IndexResidency> = {
    sermon: {
        loaded: [],
        inFlight: new Map(),
        maxLoaded: 1,
        open: openSermonIndexInWorker,
        closeMethod: 'closeIndex',
        listMethod: 'getInstalledLanguages',
    },
    book: {
        loaded: [],
        inFlight: new Map(),
        maxLoaded: 1,
        open: openBookIndexInWorker,
        closeMethod: 'closeBookIndex',
        listMethod: 'getLoadedBookLanguages',
    },
};

function resetResidency(): void {
    for (const state of Object.values(residency)) {
        state.loaded = [];
        state.inFlight.clear();
    }
}

function getWorker(): Worker {
    if (!worker) throw new Error('Tantivy worker not initialized');
    return worker;
}

function rejectPendingRequests(message: string): void {
    for (const request of pending.values()) {
        request.reject(new Error(message));
    }
    pending.clear();
}

function enqueueIndexMutation<T>(operation: () => Promise<T>): Promise<T> {
    const next = indexMutationQueue.then(operation, operation);
    indexMutationQueue = next.then(
        () => undefined,
        () => undefined,
    );
    return next;
}

function getInstalledLanguageCodesOnDisk(): string[] {
    const indexesDir = getIndexesDir();
    if (!existsSync(indexesDir)) {
        return [];
    }

    try {
        return readdirSync(indexesDir, { withFileTypes: true })
            .filter((entry) => entry.isDirectory())
            .map((entry) => entry.name)
            .filter((langCode) => existsSync(join(indexesDir, langCode, 'meta.json')))
            .sort((left, right) => left.localeCompare(right));
    } catch (error) {
        log.warn('[tantivy] Failed to scan installed indexes:', error);
        return [];
    }
}

function call<T>(method: string, ...args: unknown[]): Promise<T> {
    const id = ++requestId;
    return new Promise<T>((resolve, reject) => {
        pending.set(id, {
            resolve: resolve as (v: unknown) => void,
            reject,
        });
        getWorker().postMessage({ id, method, args });
    });
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Build a map of langCode → English title for all languages in the reference DB */
function getLangTitlesMap(): Record<string, string> {
    const all = refRepo.getAllLanguages();
    const map: Record<string, string> = {};
    for (const lang of all) {
        map[lang.code] = lang.title;
    }
    return map;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

async function syncLoaded(kind: IndexKind): Promise<void> {
    residency[kind].loaded = await call<string[]>(residency[kind].listMethod);
}

async function openSermonIndexInWorker(langCode: string): Promise<void> {
    installedLanguagesCache = getInstalledLanguageCodesOnDisk();
    if (!installedLanguagesCache.includes(langCode)) {
        throw new Error(`No Tantivy index installed for language "${langCode}"`);
    }

    const lang = refRepo.getLanguageByCode(langCode);
    await call('openIndex', getIndexesDir(), langCode, lang?.title ?? null);
    await loadSermonCoverage(langCode);
}

async function loadSermonCoverage(langCode: string): Promise<void> {
    try {
        const indexed = await call<IndexedTranslation[] | null>('listIndexedSermons', langCode);
        sermonCoverage.setIndexedSermons(langCode, indexed);
    } catch (error) {
        sermonCoverage.forgetIndexedSermons(langCode);
        log.warn(`[tantivy] Could not list the sermons of index "${langCode}":`, error);
    }
}

export function getBookIndexPath(langCode: string): string {
    return join(getBooksDir(), langCode);
}

export function isBookIndexInstalled(langCode: string): boolean {
    return existsSync(join(getBookIndexPath(langCode), 'meta.json'));
}

async function openBookIndexInWorker(langCode: string): Promise<void> {
    if (!isBookIndexInstalled(langCode)) {
        throw new Error(`Book pack "${langCode}" is not installed`);
    }

    const language = booksRepo.getBookLanguage(langCode);
    const stemmerLanguage = language?.stemmers_supported ? language.title : null;
    await call('openBookIndex', getBookIndexPath(langCode), langCode, stemmerLanguage);
}

async function closeIndexNoLock(kind: IndexKind, langCode: string): Promise<void> {
    if (!residency[kind].loaded.includes(langCode)) {
        return;
    }

    await call(residency[kind].closeMethod, langCode);
    await syncLoaded(kind);
}

async function evictIdleIndexesNoLock(kind: IndexKind): Promise<void> {
    const state = residency[kind];
    for (const langCode of [...state.loaded]) {
        if (state.loaded.length <= state.maxLoaded) {
            break;
        }
        if ((state.inFlight.get(langCode) ?? 0) > 0) {
            continue;
        }
        await closeIndexNoLock(kind, langCode);
    }
}

async function ensureIndexLoadedNoLock(kind: IndexKind, langCode: string): Promise<void> {
    if (residency[kind].loaded.includes(langCode)) {
        return;
    }

    await residency[kind].open(langCode);
    await syncLoaded(kind);
}

async function loadIndex(kind: IndexKind, langCode: string): Promise<void> {
    await enqueueIndexMutation(async () => {
        await ensureIndexLoadedNoLock(kind, langCode);
        await evictIdleIndexesNoLock(kind);
    });
}

async function runWithLoadedIndex<T>(
    kind: IndexKind,
    langCode: string,
    operation: () => Promise<T>,
): Promise<T> {
    const { inFlight } = residency[kind];
    inFlight.set(langCode, (inFlight.get(langCode) ?? 0) + 1);
    let reading = false;
    try {
        await enqueueIndexMutation(async () => {
            await ensureIndexLoadedNoLock(kind, langCode);
            await evictIdleIndexesNoLock(kind);
            startRead(kind, langCode);
            reading = true;
        });
        return await operation();
    } finally {
        if (reading) finishRead(kind, langCode);
        const nextCount = (inFlight.get(langCode) ?? 1) - 1;
        if (nextCount > 0) {
            inFlight.set(langCode, nextCount);
        } else {
            inFlight.delete(langCode);
        }
        await enqueueIndexMutation(() => evictIdleIndexesNoLock(kind));
    }
}

export async function initializeTantivy(): Promise<void> {
    if (worker) {
        rejectPendingRequests('Tantivy worker restarted');
        await worker.terminate();
        worker = null;
        resetResidency();
        indexMutationQueue = Promise.resolve();
    }

    worker = new Worker(workerPath);
    worker.on('message', (msg: { id: number; result?: unknown; error?: string }) => {
        const p = pending.get(msg.id);
        if (!p) return;
        pending.delete(msg.id);
        if (msg.error) {
            p.reject(new Error(msg.error));
        } else {
            p.resolve(msg.result);
        }
    });
    worker.on('error', (err) => {
        log.error('[tantivy-worker] Worker error:', err);
    });

    const indexesDir = getIndexesDir();
    const langTitles = getLangTitlesMap();
    installedLanguagesCache = getInstalledLanguageCodesOnDisk();
    sermonCoverage.forgetIndexedSermons();
    await call('initialize', indexesDir, langTitles, []);
    await syncLoaded('sermon');
    for (const langCode of residency.sermon.loaded) {
        await loadSermonCoverage(langCode);
    }
    log.info(
        `[tantivy] Worker initialized, ${residency.sermon.loaded.length} index(es) loaded out of ${installedLanguagesCache.length} installed`,
    );
}

export async function openIndex(langCode: string): Promise<void> {
    await loadIndex('sermon', langCode);
}

export async function closeAllIndexes(): Promise<void> {
    await enqueueIndexMutation(async () => {
        await call('closeAllIndexes');
        resetResidency();
        installedLanguagesCache = getInstalledLanguageCodesOnDisk();
    });
}

/**
 * Replaces an installed sermon index. `swap` runs while the index is closed and no read can
 * reopen it; reads resume once the new index is open and its sermons are listed.
 */
export async function replaceIndex(langCode: string, swap: () => Promise<void>): Promise<void> {
    await enqueueIndexMutation(async () => {
        await waitForRunningReads('sermon', langCode);
        await closeIndexNoLock('sermon', langCode);
        await swap();
        await ensureIndexLoadedNoLock('sermon', langCode);
        await evictIdleIndexesNoLock('sermon');
    });
}

/** Unloads a book index so its files can be deleted or replaced. */
export async function closeBookIndex(langCode: string): Promise<void> {
    if (!worker) return;
    await enqueueIndexMutation(() => closeIndexNoLock('book', langCode));
}

export function getInstalledLanguages(): string[] {
    return installedLanguagesCache;
}

export function getLoadedLanguages(): string[] {
    return residency.sermon.loaded;
}

export function getLoadedBookLanguages(): string[] {
    return residency.book.loaded;
}

export async function getSermonParagraphs(
    langCode: string,
    translationId: number,
    sermonId?: number,
): Promise<SermonParagraph[]> {
    return runWithLoadedIndex('sermon', langCode, () =>
        call<SermonParagraph[]>('getSermonParagraphs', langCode, translationId, sermonId),
    );
}

export async function searchSermons(
    langCode: string,
    queryText: string,
    limit: number,
    offset: number,
    mode: 'any' | 'all' | 'exact' = 'all',
): Promise<SearchSermonResult> {
    return runWithLoadedIndex('sermon', langCode, () =>
        call<SearchSermonResult>('searchSermons', langCode, queryText, limit, offset, mode),
    );
}

export async function getSearchSnippet(
    langCode: string,
    queryText: string,
    docAddress: { segmentOrd: number; doc: number },
): Promise<string> {
    return runWithLoadedIndex('sermon', langCode, () =>
        call<string>('getSearchSnippet', langCode, queryText, docAddress),
    );
}

export async function getMatchingParagraphs(
    langCode: string,
    queryText: string,
    translationId: number,
    sermonDate: number,
    mode: 'any' | 'all' | 'exact' = 'all',
): Promise<MatchingParagraphSnippet[]> {
    return runWithLoadedIndex('sermon', langCode, () =>
        call<MatchingParagraphSnippet[]>(
            'getMatchingParagraphs',
            langCode,
            queryText,
            translationId,
            sermonDate,
            mode,
        ),
    );
}

export async function findSimilarSermons(
    langCode: string,
    translationId: number,
    sermonDate: number,
    paragraphIndex: number,
    limit?: number,
): Promise<FindSimilarRawResult> {
    return runWithLoadedIndex('sermon', langCode, () =>
        call<FindSimilarRawResult>(
            'findSimilarSermons',
            langCode,
            translationId,
            sermonDate,
            paragraphIndex,
            limit,
        ),
    );
}

export async function terminateWorker(): Promise<void> {
    if (worker) {
        rejectPendingRequests('Tantivy worker terminated');
        await worker.terminate();
        worker = null;
        installedLanguagesCache = [];
        resetResidency();
        indexMutationQueue = Promise.resolve();
    }
}

export async function getBookChapterLines(
    langCode: string,
    bookId: number,
    chapter: number,
): Promise<BookLineResult[]> {
    return runWithLoadedIndex('book', langCode, () =>
        call<BookLineResult[]>('getBookChapterLines', langCode, bookId, chapter),
    );
}

export async function searchBookChapters(
    langCode: string,
    queryText: string,
    mode: SearchMode,
    bookIds: number[],
): Promise<BookChapterHitResult[]> {
    return runWithLoadedIndex('book', langCode, () =>
        call<BookChapterHitResult[]>('searchBookChapters', langCode, queryText, mode, bookIds),
    );
}

export async function getBookChapterMatches(
    langCode: string,
    queryText: string,
    mode: SearchMode,
    bookId: number,
    chapter: number,
): Promise<BookMatchingLineResult[]> {
    return runWithLoadedIndex('book', langCode, () =>
        call<BookMatchingLineResult[]>(
            'getBookChapterMatches',
            langCode,
            queryText,
            mode,
            bookId,
            chapter,
        ),
    );
}
