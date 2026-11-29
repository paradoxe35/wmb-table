/**
 * Sermon search highlights on a real French sermon index. Skipped unless
 * TANTIVY_TEST_INDEXES names a directory holding an "fr" index, as tantivy.service.test does.
 */
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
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

    it.each<[string, SearchMode]>([
        ['sanctifcation', 'all'],
        ['nicolaïsme', 'all'],
        ['pergamme laodicée', 'any'],
        ['baptême sanctifcation', 'all'],
    ])('gives every paragraph found for "%s" (%s) a highlight', async (query, mode) => {
        const snippets = await markedSnippets(query, mode);
        expect(snippets.length).toBeGreaterThan(0);
        expect(snippets.filter((snippet) => snippet.marked.length === 0)).toEqual([]);
    });

    it('marks "sanctification" for the misspelt "sanctifcation"', async () => {
        const snippets = await markedSnippets('sanctifcation', 'all');
        for (const snippet of snippets) {
            expect(snippet.marked.map((word) => word.toLowerCase())).toContain('sanctification');
        }
    });
});
