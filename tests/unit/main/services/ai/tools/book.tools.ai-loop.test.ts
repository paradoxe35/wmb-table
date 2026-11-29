import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { stepCountIs, streamText } from 'ai';
import type Database from 'better-sqlite3';
import { _setBooksDbForTesting } from '@main/database/books-db';
import {
    EN_BOOK_LINES,
    FR_BOOK_LINES,
    createBooksFixtureDb,
    createTempDir,
    writeBookIndex,
} from '../../../../../helpers/books-fixture';
import { addFixturePdfLayer } from '../../../../../helpers/pdf-layer-fixture';
import {
    callTool,
    createScriptedModel,
    promptToolResults,
    say,
    step,
} from '../../../../../helpers/mock-model';

const { dirs } = vi.hoisted(() => ({ dirs: { root: '' } }));

vi.mock('node:worker_threads', async () => ({
    Worker: (await import('../../../../../helpers/fake-tantivy-worker')).FakeTantivyWorker,
    parentPort: null,
}));
vi.mock('electron', () => ({ app: { isPackaged: false } }));
vi.mock('electron-log', () => ({ default: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock('@main/ipc/ipc-bridge', () => ({ sendToRenderer: vi.fn() }));
vi.mock('@main/lib/app-paths', () => ({
    getIndexesDir: () => `${dirs.root}/indexes`,
    getBooksDir: () => `${dirs.root}/books`,
}));
vi.mock('@main/database/repositories/reference.repository', () => ({
    getAllLanguages: () => [],
    getLanguageByCode: () => null,
}));

const tantivy = await import('@main/services/tantivy.service');
const { buildAiTools } = await import('@main/services/ai/tools');
const { summarizeToolResult } = await import('@main/services/ai/tool-result-summary');

let temp: ReturnType<typeof createTempDir>;
let db: Database.Database;

beforeAll(async () => {
    temp = createTempDir('wmb-book-loop-');
    dirs.root = temp.path;
    mkdirSync(join(temp.path, 'indexes'), { recursive: true });
    writeBookIndex(join(temp.path, 'books', 'en'), 'en', 'english', EN_BOOK_LINES);
    writeBookIndex(join(temp.path, 'books', 'fr'), 'fr', 'french', FR_BOOK_LINES);
    db = createBooksFixtureDb();
    addFixturePdfLayer(db);
    _setBooksDbForTesting(db);
    await tantivy.initializeTantivy();
});

afterAll(async () => {
    await tantivy.terminateWorker();
    _setBooksDbForTesting(null);
    db.close();
    temp.cleanup();
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Output = any;

async function chat(contentLanguage: string, calls: Array<[string, unknown]>, answer: string) {
    const scripted = createScriptedModel([
        ...calls.map(([name, input]) => step([callTool(name, input)])),
        step([say(answer)]),
    ]);
    const result = streamText({
        model: scripted.model,
        prompt: 'Que disent les livres ?',
        tools: buildAiTools(contentLanguage),
        stopWhen: stepCountIs(calls.length + 1),
    });
    const text = await result.text;
    const outputs: Output[] = scripted.calls
        .slice(1)
        .map((call) => promptToolResults(call.prompt).at(-1)?.output)
        .map((output) => (output && 'value' in output ? output.value : output));
    return { text, outputs, calls: scripted.calls };
}

describe('book tools driven by a scripted chat model', () => {
    it('searches the books, reads the chapter, and gets both results back', async () => {
        const { text, outputs, calls } = await chat(
            'fr',
            [
                ['searchBooks', { query: 'Saint-Esprit' }],
                ['getBookContent', { bookId: 1, chapter: 2, startLine: 3, maxLines: 2 }],
            ],
            '[Exposé Des Sept Âges De L’Église, ¶ 88 (pp. 41–42)](wmb://book/1/fr/2/4)',
        );

        expect(calls[0].toolNames).toEqual(
            expect.arrayContaining([
                'getBooks',
                'getBookChapters',
                'searchBooks',
                'getBookContent',
            ]),
        );
        const [search, content] = outputs;
        expect(search.results[0].matches[0]).toMatchObject({
            citation: 'Exposé Des Sept Âges De L’Église, ¶ 88 (pp. 41–42)',
            wmbUrl: 'wmb://book/1/fr/2/4',
        });
        expect(
            content.lines.map((line: Output) => [line.lineKey, line.citation, line.wmbUrl]),
        ).toEqual([
            [3, 'Exposé Des Sept Âges De L’Église, p. 41', 'wmb://book/1/fr/2/3'],
            [4, 'Exposé Des Sept Âges De L’Église, ¶ 88 (pp. 41–42)', 'wmb://book/1/fr/2/4'],
        ]);
        expect(content.lines[1].content).toContain('Le Saint-Esprit révèle l’Église');
        expect(text).toContain('wmb://book/1/fr/2/4');

        expect(
            summarizeToolResult({ toolCallId: '1', name: 'searchBooks', output: search }, 600),
        ).toBe(
            '1 book chapter hit(s): Exposé Des Sept Âges De L’Église, Chapitre 2 (Exposé Des Sept Âges De L’Église, ¶ 88 (pp. 41–42))',
        );
        expect(
            summarizeToolResult({ toolCallId: '2', name: 'getBookContent', output: content }, 600),
        ).toBe(
            'Exposé Des Sept Âges De L’Église, Chapitre 2: 2/4 paragraph(s) (Exposé Des Sept Âges De L’Église, p. 41 … Exposé Des Sept Âges De L’Église, ¶ 88 (pp. 41–42))',
        );
    });

    it('returns tool errors to the model and keeps the run going', async () => {
        const { text, outputs } = await chat(
            'af',
            [
                ['getBookContent', { bookId: 1, chapter: 42 }],
                ['getBookContent', { bookId: 1, chapter: 0 }],
                ['searchBooks', { query: 'revelation', mode: 'all' }],
            ],
            'Le texte n’est pas téléchargé.',
        );

        expect(outputs[0].error).toContain('Chapter 42 not found');
        expect(outputs[1]).toMatchObject({ packMissing: true, languageCode: 'af' });
        expect(outputs[2].missingPackLanguages).toEqual(['af']);
        expect(
            summarizeToolResult({ toolCallId: '3', name: 'searchBooks', output: outputs[2] }, 600),
        ).toContain('(not downloaded: af)');
        expect(text).toBe('Le texte n’est pas téléchargé.');
    });

    it('returns a schema error to the model for invalid input', async () => {
        const { outputs } = await chat('en', [['searchBooks', { query: 'x', limit: 99 }]], 'ok');
        expect(JSON.stringify(outputs[0])).toMatch(/limit|query/);
    });
});
