import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import type Database from 'better-sqlite3';
import { _setBooksDbForTesting } from '@main/database/books-db';
import { createTestDb } from '../unit/main/database/test-helpers';
import {
    EN_BOOK_LINES,
    FR_BOOK_LINES,
    createBooksFixtureDb,
    createTempDir,
    writeBookIndex,
} from '../helpers/books-fixture';
import { freeLoopbackPort } from '../helpers/free-port';

const { dirs, contentLanguage } = vi.hoisted(() => ({
    dirs: { root: '' },
    contentLanguage: { code: 'fr' },
}));

vi.mock('node:worker_threads', async () => ({
    Worker: (await import('../helpers/fake-tantivy-worker')).FakeTantivyWorker,
    parentPort: null,
}));
vi.mock('electron', () => ({ app: { isPackaged: false, getVersion: () => '0.0.0' } }));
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
vi.mock('@main/services/bible.service', () => ({
    getResolvedBibleVersionForLanguage: () => null,
}));
vi.mock('@main/database/repositories/config.repository', () => ({
    getContentLanguage: () => contentLanguage.code,
    getActiveBibleVersionAbbreviation: () => null,
}));

const tantivy = await import('@main/services/tantivy.service');
const { startMcpHttpServer } = await import('@main/services/mcp/mcp-http-server');
const { createLibraryMcpServer } = await import('@main/services/mcp/library-mcp-server');

const BOOK_TOOLS = ['getBookChapters', 'getBookContent', 'getBooks', 'searchBooks'];

let temp: ReturnType<typeof createTempDir>;
let db: Database.Database;
let server: Awaited<ReturnType<typeof startMcpHttpServer>> | null = null;
let client: Client | null = null;

async function connect(): Promise<Client> {
    server = await startMcpHttpServer({
        firstPort: await freeLoopbackPort(),
        createServer: () => createLibraryMcpServer({ allowWrites: false, version: '0.0.0-test' }),
    });
    client = new Client({ name: 'wmb-table-test', version: '1.0.0' });
    await client.connect(new StreamableHTTPClientTransport(new URL(server.url)));
    return client;
}

function textOf(result: { content?: unknown }): string {
    const [first] = (result.content ?? []) as { type: string; text?: string }[];
    return first?.text ?? '';
}

beforeAll(async () => {
    createTestDb();
    temp = createTempDir('wmb-mcp-books-');
    dirs.root = temp.path;
    mkdirSync(join(temp.path, 'indexes'), { recursive: true });
    writeBookIndex(join(temp.path, 'books', 'en'), 'en', 'english', EN_BOOK_LINES);
    writeBookIndex(join(temp.path, 'books', 'fr'), 'fr', 'french', FR_BOOK_LINES);
    db = createBooksFixtureDb();
    _setBooksDbForTesting(db);
    await tantivy.initializeTantivy();
});

afterEach(async () => {
    await client?.close();
    await server?.close();
    client = null;
    server = null;
    contentLanguage.code = 'fr';
});

afterAll(async () => {
    await tantivy.terminateWorker();
    _setBooksDbForTesting(null);
    db.close();
    temp.cleanup();
});

describe('MCP book tools', () => {
    it('exposes the book tools as read-only and names the books in the instructions', async () => {
        const mcp = await connect();
        const { tools } = await mcp.listTools();
        const bookTools = tools.filter((tool) => BOOK_TOOLS.includes(tool.name));

        expect(bookTools.map((tool) => tool.name).sort()).toEqual(BOOK_TOOLS);
        expect(bookTools.every((tool) => tool.annotations?.readOnlyHint === true)).toBe(true);
        expect(mcp.getInstructions()).toContain('Spiritual Building Stones');
        expect(mcp.getInstructions()).toContain('compiled from his sermons');
        expect(mcp.getInstructions()).toContain(
            'cite the Church Ages by printed page and a Building Stone by its number and footnote',
        );
        expect(mcp.getInstructions()).toContain('Livres');
    });

    it('searches and reads a book in the app content language', async () => {
        const mcp = await connect();
        const search = await mcp.callTool({
            name: 'searchBooks',
            arguments: { query: 'Saint-Esprit' },
        });
        expect(search.isError).toBeFalsy();
        const [hit] = JSON.parse(textOf(search)).results;
        expect(hit.matches[0].wmbUrl).toBe('wmb://book/1/fr/2/4');

        const read = await mcp.callTool({
            name: 'getBookContent',
            arguments: { bookId: hit.bookId, chapter: hit.chapter, startLine: 4, maxLines: 1 },
        });
        expect(read.isError).toBeFalsy();
        expect(JSON.parse(textOf(read)).lines[0].content).toBe(
            'Le Saint-Esprit révèle l’Église, à 30 milles [50 kilomètres—N.D.T.] des côtes.',
        );
    });

    it('returns a missing pack as a tool error', async () => {
        contentLanguage.code = 'af';
        const mcp = await connect();
        const result = await mcp.callTool({
            name: 'getBookContent',
            arguments: { bookId: 1, chapter: 0 },
        });

        expect(result.isError).toBe(true);
        expect(JSON.parse(textOf(result))).toMatchObject({ packMissing: true, languageCode: 'af' });
    });
});
