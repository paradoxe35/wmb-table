import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BibleChannels, PushChannels } from '@shared/ipc.types';
import type { BibleVersionInfo } from '@shared/types';
import { ENGLISH_VERSES, FRENCH_VERSES, writeBible } from '../../../helpers/bible-fixture';

type Handler = (event: { sender: object }, ...args: unknown[]) => Promise<unknown>;

const handlers = new Map<string, Handler>();
const sendToRendererMock = vi.fn();
const cacheEntries = new Map<string, unknown>();
const githubDownloadMock = vi.fn();
const config = {
    contentLanguage: null as string | null,
    selection: null as string | null,
};
let dataDir = '';

vi.mock('electron', () => ({
    app: { isPackaged: false, getPath: () => tmpdir(), getAppPath: () => tmpdir() },
    BrowserWindow: { fromWebContents: () => ({ isDestroyed: () => false }) },
}));

vi.mock('electron-log', () => ({
    default: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

vi.mock('@main/ipc/ipc-bridge', () => ({
    registerHandler: (channel: string, handler: Handler) => handlers.set(channel, handler),
    sendToRenderer: sendToRendererMock,
}));

vi.mock('@main/lib/app-paths', () => ({ getDatabaseDir: () => dataDir }));

vi.mock('@main/database/repositories/config.repository', () => ({
    getContentLanguage: () => config.contentLanguage,
    getActiveBibleVersionAbbreviation: () => config.selection,
    setActiveBibleVersionAbbreviation: (abbreviation: string | null) => {
        config.selection = abbreviation?.toLowerCase() ?? null;
    },
}));

vi.mock('@main/database/repositories/kv-cache.repository', () => ({
    get: (key: string) => cacheEntries.get(key) ?? null,
    getStale: (key: string) => cacheEntries.get(key) ?? null,
    set: (key: string, value: unknown) => cacheEntries.set(key, value),
    remove: (key: string) => cacheEntries.delete(key),
}));

vi.mock('@main/lib/github', () => ({
    githubDownload: githubDownloadMock,
    resolveGitHubDownloadRequest: async (fileName: string) => ({
        url: `https://release.test/${fileName}`,
    }),
}));

vi.mock('@main/lib/resumable-download', async () => {
    const { renameSync } = await import('node:fs');
    return {
        downloadResumableFile: async ({ url, destinationPath }: Record<string, string>) => {
            writeBible(destinationPath, url.includes('.fr-') ? FRENCH_VERSES : ENGLISH_VERSES);
            return { downloadedBytes: 1024 };
        },
        replaceFileAtomically: async (source: string, target: string) => renameSync(source, target),
    };
});

const RELEASE_INDEX = [
    ['en', 'kjv', 'King James Version', 'bible.en-kjv.sqlite'],
    ['en', 'asv', 'American Standard Version', 'bible.en-asv.sqlite'],
    ['es', 'rv1909', 'Reina-Valera 1909', 'bible.es-rv1909.sqlite'],
    ['fr', 'lsg', 'Louis Segond', 'bible.fr-lsg.sqlite'],
    ['fr', 'darby', 'Bible Darby', 'bible.fr-darby.sqlite'],
].map(([langCode, abbreviation, name, fileName]) => ({
    langCode,
    abbreviation,
    name,
    fileName,
    type: 'remote',
}));

const event = { sender: {} };

function call<T>(channel: string, ...args: unknown[]): Promise<T> {
    const handler = handlers.get(channel);
    if (!handler) throw new Error(`no handler for ${channel}`);
    return handler(event, ...args) as Promise<T>;
}

function placeBible(fileName: string, verses = FRENCH_VERSES): void {
    mkdirSync(join(dataDir, 'bibles'), { recursive: true });
    writeBible(join(dataDir, 'bibles', fileName), verses);
}

function removeBible(fileName: string): void {
    rmSync(join(dataDir, 'bibles', fileName));
}

async function setUp(options: { language: string; selection?: string | null; online?: boolean }) {
    config.contentLanguage = options.language;
    config.selection = options.selection ?? null;
    githubDownloadMock.mockImplementation(async () =>
        options.online === false
            ? Promise.reject(new TypeError('fetch failed'))
            : Response.json(RELEASE_INDEX),
    );
    const database = await import('@main/database/index');
    const bibleService = await import('@main/services/bible.service');
    const { registerBibleHandlers } = await import('@main/ipc/bible.ipc');
    registerBibleHandlers();
    return { database, bibleService };
}

async function launch(options: { language: string; selection?: string | null; online?: boolean }) {
    const modules = await setUp(options);
    modules.database.switchBibleLanguage(options.language);
    await call(BibleChannels.refreshIndex);
    return modules;
}

beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    handlers.clear();
    cacheEntries.clear();
    dataDir = mkdtempSync(join(tmpdir(), 'wmb-bible-flow-'));
});

afterEach(async () => {
    const { closeBibleDb } = await import('@main/services/bible.service');
    closeBibleDb();
    rmSync(dataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

describe('a fresh install', () => {
    it('claims the library language default once, then downloads and activates it', async () => {
        const { bibleService } = await launch({ language: 'fr' });

        expect(await call(BibleChannels.claimFirstDownload)).toBe('lsg');
        expect(config.selection).toBe('lsg');
        expect(await call(BibleChannels.claimFirstDownload)).toBeNull();

        await call(BibleChannels.downloadVersion, 'lsg');

        expect(bibleService.getActiveVersion()?.abbreviation).toBe('lsg');
        expect(sendToRendererMock).toHaveBeenCalledWith(
            expect.anything(),
            PushChannels.bibleDownloaded,
            { abbreviation: 'lsg' },
        );
        expect(await call(BibleChannels.claimFirstDownload)).toBeNull();
    });

    it('claims KJV for English', async () => {
        await launch({ language: 'en' });

        expect(await call(BibleChannels.claimFirstDownload)).toBe('kjv');
    });

    it('claims KJV when the index has no Bible for the library language', async () => {
        await launch({ language: 'sw' });

        expect(await call(BibleChannels.claimFirstDownload)).toBe('kjv');
    });

    it('does not claim again on the next launch when the download never finished', async () => {
        await launch({ language: 'fr' });
        expect(await call(BibleChannels.claimFirstDownload)).toBe('lsg');

        vi.resetModules();
        handlers.clear();
        await launch({ language: 'fr', selection: config.selection });

        expect(await call(BibleChannels.claimFirstDownload)).toBeNull();
        const versions = await call<BibleVersionInfo[]>(BibleChannels.getVersions);
        expect(versions[0]).toMatchObject({ abbreviation: 'lsg', available: false });
    });

    it('does not download again after the user removed the Bible', async () => {
        const { database, bibleService } = await launch({ language: 'fr' });
        await call(BibleChannels.claimFirstDownload);
        await call(BibleChannels.downloadVersion, 'lsg');
        bibleService.closeBibleDb();
        removeBible('bible.fr-lsg.sqlite');

        database.switchBibleLanguage('fr');

        expect(bibleService.getActiveVersion()).toBeNull();
        expect(config.selection).toBe('lsg');
        expect(await call(BibleChannels.claimFirstDownload)).toBeNull();
    });

    it('offline, lists nothing and claims nothing until the index arrives', async () => {
        await launch({ language: 'fr', online: false });

        expect(await call(BibleChannels.getVersions)).toEqual([]);
        expect(await call(BibleChannels.claimFirstDownload)).toBeNull();

        githubDownloadMock.mockImplementation(async () => Response.json(RELEASE_INDEX));
        await call(BibleChannels.refreshIndex);

        expect(await call(BibleChannels.claimFirstDownload)).toBe('lsg');
    });
});

describe('a user of the bundled Bibles', () => {
    it('keeps LSG selected and is offered LSG first when its file is gone', async () => {
        const { bibleService } = await launch({ language: 'fr', selection: 'lsg' });

        expect(bibleService.getActiveVersion()).toBeNull();
        expect(config.selection).toBe('lsg');
        expect(await call(BibleChannels.claimFirstDownload)).toBeNull();
        const versions = await call<BibleVersionInfo[]>(BibleChannels.getVersions);
        expect(versions.map((version) => [version.abbreviation, version.available])).toEqual([
            ['lsg', false],
            ['darby', false],
        ]);
        expect(versions[0]).not.toHaveProperty('type');
    });

    it('gets LSG back as the active Bible once downloaded', async () => {
        const { bibleService } = await launch({ language: 'fr', selection: 'lsg' });

        await call(BibleChannels.downloadVersion, 'lsg');

        expect(bibleService.getActiveVersion()?.abbreviation).toBe('lsg');
        expect(config.selection).toBe('lsg');
    });

    it('keeps reading another downloaded version of the language', async () => {
        placeBible('bible.fr-darby.sqlite');
        cacheEntries.set('bible-index', RELEASE_INDEX);
        const { database, bibleService } = await setUp({ language: 'fr', selection: 'lsg' });

        database.switchBibleLanguage('fr');

        expect(bibleService.getActiveVersion()?.abbreviation).toBe('darby');
        expect(config.selection).toBe('darby');
    });

    it('is offered its library language, not KJV, when KJV was only a fallback', async () => {
        const { bibleService } = await launch({ language: 'es', selection: 'kjv' });

        expect(bibleService.getActiveVersion()).toBeNull();
        expect(await call(BibleChannels.claimFirstDownload)).toBeNull();
        const versions = await call<BibleVersionInfo[]>(BibleChannels.getVersions);
        expect(versions.map((version) => version.abbreviation)).toEqual(['rv1909']);
    });

    it('does not read a downloaded Bible of another language', async () => {
        placeBible('bible.en-kjv.sqlite', ENGLISH_VERSES);
        const { bibleService } = await launch({ language: 'fr', selection: 'kjv' });

        expect(bibleService.getActiveVersion()).toBeNull();
        expect(await call(BibleChannels.getIndexes)).toEqual({});
    });

    it('opens a downloaded Bible once the index arrives after an offline start', async () => {
        placeBible('bible.fr-lsg.sqlite');
        const { bibleService } = await launch({ language: 'fr', selection: 'lsg', online: false });
        expect(bibleService.getActiveVersion()).toBeNull();

        githubDownloadMock.mockImplementation(async () => Response.json(RELEASE_INDEX));
        await call(BibleChannels.refreshIndex);

        expect(bibleService.getActiveVersion()?.abbreviation).toBe('lsg');
    });
});
