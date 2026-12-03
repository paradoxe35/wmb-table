/**
 * Sermon search highlights on a real French sermon index. Skipped unless
 * TANTIVY_TEST_INDEXES names a directory holding an "fr" index, as tantivy.service.test does.
 */
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { findExactPhraseRanges } from '@shared/searchable';
import type { SearchMode } from '@shared/types';

const INDEXES_DIR = process.env.TANTIVY_TEST_INDEXES ?? '';
const hasFrenchIndex = INDEXES_DIR !== '' && existsSync(join(INDEXES_DIR, 'fr', 'meta.json'));

vi.mock('node:worker_threads', async () => ({
    Worker: (await import('../../../helpers/fake-tantivy-worker')).FakeTantivyWorker,
    parentPort: null,
}));
vi.mock('electron', () => ({ app: { isPackaged: false } }));
vi.mock('electron-log', () => ({ default: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock('@main/lib/app-paths', () => ({
    getIndexesDir: () => INDEXES_DIR,
    getBooksDir: () => join(INDEXES_DIR, 'no-books'),
}));
vi.mock('@main/database/repositories/reference.repository', () => ({
    getAllLanguages: () => [{ code: 'fr', title: 'French' }],
    getLanguageByCode: () => ({ code: 'fr', title: 'French' }),
    tantivyDatesToSermonIds: (dates: number[]) =>
        new Map(dates.map((date) => [date, [`sermon-${date}`]])),
}));
vi.mock('@main/services/reference-data.service', () => ({
    getSermonMeta: () => null,
}));

const tantivy = await import('@main/services/tantivy.service');
const { searchSermons } = await import('@main/services/search.service');

async function markedSnippets(query: string, mode: SearchMode) {
    const result = await searchSermons({ langCode: 'fr', query, mode, limit: 20, offset: 0 });
    return result.matches.flatMap((match) =>
        match.snippets.map((snippet) => ({
            text: snippet.snippet,
            marked: snippet.highlights.map((range) =>
                snippet.snippet.slice(range.start, range.end),
            ),
        })),
    );
}

describe.skipIf(!hasFrenchIndex)('sermon search highlights on the real French index', () => {
    beforeAll(async () => {
        await tantivy.initializeTantivy();
    });

    afterAll(async () => {
        await tantivy.terminateWorker();
    });

    it.each(['agneau de dieu', 'saint esprit', 'l’église', "l'église primitive", 'jésus christ'])(
        'marks only "%s" itself wherever its words are adjacent',
        async (query) => {
            const snippets = await markedSnippets(query, 'exact');
            const adjacent = snippets.filter(
                (snippet) =>
                    findExactPhraseRanges(snippet.text, query, 'exact', 'lowercase').length > 0,
            );
            expect(adjacent.length).toBeGreaterThan(0);
            const words = (text: string) =>
                text
                    .toLowerCase()
                    .split(/[^\p{Alphabetic}\p{N}]+/u)
                    .filter(Boolean)
                    .join(' ');
            for (const snippet of adjacent) {
                expect(new Set(snippet.marked.map(words))).toEqual(new Set([words(query)]));
            }
        },
    );

    it.each<[string, SearchMode]>([
        ['grâce de dieu', 'exact'],
        ['agneau de dieu', 'exact'],
        ['sanctifcation', 'all'],
        ['nicolaïsme', 'all'],
        ['pergamme laodicée', 'any'],
        ['baptême sanctifcation', 'all'],
    ])('gives every paragraph found for "%s" (%s) a highlight', async (query, mode) => {
        const snippets = await markedSnippets(query, mode);
        expect(snippets.length).toBeGreaterThan(0);
        expect(snippets.filter((snippet) => snippet.marked.length === 0)).toEqual([]);
    });

    it.each<[string, SearchMode]>([
        ['ferme assurance', 'exact'],
        ['assemblée amen', 'all'],
        ['crois seulement', 'exact'],
    ])('shows paragraphs found for "%s" without markup, marking the words', async (query, mode) => {
        const snippets = await markedSnippets(query, mode);
        expect(snippets.length).toBeGreaterThan(0);
        for (const snippet of snippets) {
            expect(snippet.text).not.toMatch(/[\^*]|~\[|\]~/);
            expect(snippet.marked.length).toBeGreaterThan(0);
            for (const marked of snippet.marked) {
                expect(marked.trim()).not.toBe('');
            }
        }
    });

    it('marks "sanctification" for the misspelt "sanctifcation"', async () => {
        const snippets = await markedSnippets('sanctifcation', 'all');
        for (const snippet of snippets) {
            expect(snippet.marked.map((word) => word.toLowerCase())).toContain('sanctification');
        }
    });
});
