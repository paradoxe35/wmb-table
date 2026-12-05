import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BibleVersion } from '@main/services/bible.service';

const BIBLES_DIR = '/data/databases/bibles';

const files = new Set<string>();
const cacheEntries = new Map<string, { value: unknown; fresh: boolean }>();
const githubDownloadMock = vi.fn();
const resolveDownloadRequestMock = vi.fn();
const downloadResumableFileMock = vi.fn();
const replaceFileAtomicallyMock = vi.fn();
const mockDb = { pragma: vi.fn(), close: vi.fn(), prepare: vi.fn() };

vi.mock('electron-log', () => ({
    default: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

vi.mock('better-sqlite3', () => ({
    default: vi.fn(function MockDatabase() {
        return mockDb;
    }),
}));

vi.mock('node:fs', () => ({
    existsSync: (path: string) => files.has(path),
    mkdirSync: vi.fn(),
}));

vi.mock('node:fs/promises', () => ({ rm: vi.fn(async () => {}) }));

vi.mock('@main/lib/app-paths', () => ({ getDatabaseDir: () => '/data/databases' }));

vi.mock('@main/lib/github', () => ({
    githubDownload: githubDownloadMock,
    resolveGitHubDownloadRequest: resolveDownloadRequestMock,
}));

vi.mock('@main/lib/resumable-download', () => ({
    downloadResumableFile: downloadResumableFileMock,
    replaceFileAtomically: replaceFileAtomicallyMock,
}));

vi.mock('@main/database/repositories/kv-cache.repository', () => ({
    get: (key: string) => {
        const entry = cacheEntries.get(key);
        return entry?.fresh ? entry.value : null;
    },
    getStale: (key: string) => cacheEntries.get(key)?.value ?? null,
    set: (key: string, value: unknown) => cacheEntries.set(key, { value, fresh: true }),
    remove: (key: string) => cacheEntries.delete(key),
}));

function version(langCode: string, abbreviation: string): BibleVersion {
    return {
        langCode,
        abbreviation,
        name: abbreviation.toUpperCase(),
        fileName: `bible.${langCode}-${abbreviation}.sqlite`,
    };
}

const KJV = version('en', 'kjv');
const ASV = version('en', 'asv');
const LSG = version('fr', 'lsg');
const DARBY = version('fr', 'darby');
const RV = version('es', 'rv');
const RELEASE_INDEX = [KJV, ASV, RV, LSG, DARBY];

function releaseEntry(entry: BibleVersion) {
    return { ...entry, type: 'remote' };
}

function cacheIndex(key: string, index: BibleVersion[], fresh = true): void {
    cacheEntries.set(key, { value: index, fresh });
}

function download(...versions: BibleVersion[]): void {
    for (const entry of versions) files.add(`${BIBLES_DIR}/${entry.fileName}`);
}

function abbreviations(versions: BibleVersion[]): string[] {
    return versions.map((entry) => entry.abbreviation);
}

async function loadService() {
    return import('@main/services/bible.service');
}

beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    files.clear();
    cacheEntries.clear();
});

describe('the Bible language rule', () => {
    it('shows the library language versions when none of them is downloaded, with no fallback', async () => {
        const { resolveBibleVersionsForDisplay } = await loadService();

        expect(abbreviations(resolveBibleVersionsForDisplay(RELEASE_INDEX, 'fr'))).toEqual([
            'lsg',
            'darby',
        ]);
    });

    it('shows English when the index has no version of the library language', async () => {
        const { resolveBibleVersionsForDisplay } = await loadService();

        expect(abbreviations(resolveBibleVersionsForDisplay(RELEASE_INDEX, 'sw'))).toEqual([
            'kjv',
            'asv',
        ]);
    });

    it('shows nothing when the index is unavailable', async () => {
        const { resolveBibleVersionsForDisplay } = await loadService();

        expect(resolveBibleVersionsForDisplay([], 'fr')).toEqual([]);
    });

    it('shows nothing when the index has neither the library language nor English', async () => {
        const { resolveBibleVersionsForDisplay } = await loadService();

        expect(resolveBibleVersionsForDisplay([RV], 'fr')).toEqual([]);
    });

    it('lists the library language even when only another language is downloaded', async () => {
        cacheIndex('bible-index', RELEASE_INDEX);
        download(KJV);
        const service = await loadService();

        expect(abbreviations(service.getBibleVersionsForResolvedLanguage('es'))).toEqual(['rv']);
        expect(service.getBibleLanguage('es')).toBe('es');
        expect(service.getBibleLanguage('sw')).toBe('en');
    });
});

describe('the remote index', () => {
    it('is empty before it was ever fetched', async () => {
        const { loadBibleIndex } = await loadService();

        expect(loadBibleIndex()).toEqual([]);
    });

    it('fetches the release index, drops the old type field and caches it', async () => {
        githubDownloadMock.mockResolvedValue(Response.json(RELEASE_INDEX.map(releaseEntry)));
        const { refreshRemoteIndex } = await loadService();

        const index = await refreshRemoteIndex();

        expect(githubDownloadMock).toHaveBeenCalledWith('bible-index.json');
        expect(index).toEqual(RELEASE_INDEX);
        expect(cacheEntries.get('bible-index')?.value).toEqual(RELEASE_INDEX);
    });

    it('uses a fresh cached index without fetching', async () => {
        cacheIndex('bible-index', [LSG]);
        const { refreshRemoteIndex } = await loadService();

        expect(await refreshRemoteIndex()).toEqual([LSG]);
        expect(githubDownloadMock).not.toHaveBeenCalled();
    });

    it('keeps the stale index when the fetch fails', async () => {
        cacheIndex('bible-index', [LSG, DARBY], false);
        githubDownloadMock.mockRejectedValue(new TypeError('fetch failed'));
        const { refreshRemoteIndex, loadBibleIndex } = await loadService();

        expect(abbreviations(loadBibleIndex())).toEqual(['lsg', 'darby']);
        expect(abbreviations(await refreshRemoteIndex())).toEqual(['lsg', 'darby']);
    });

    it('refetches a stale index when online', async () => {
        cacheIndex('bible-index', [DARBY], false);
        githubDownloadMock.mockResolvedValue(Response.json([LSG, DARBY]));
        const { refreshRemoteIndex } = await loadService();

        expect(abbreviations(await refreshRemoteIndex())).toEqual(['lsg', 'darby']);
    });

    it('stays empty offline on a first launch', async () => {
        githubDownloadMock.mockRejectedValue(new TypeError('fetch failed'));
        const { refreshRemoteIndex, getBibleVersionsForResolvedLanguage } = await loadService();

        expect(await refreshRemoteIndex()).toEqual([]);
        expect(getBibleVersionsForResolvedLanguage('fr')).toEqual([]);
    });

    it('treats an HTTP error like a failed fetch', async () => {
        githubDownloadMock.mockResolvedValue(new Response(null, { status: 404 }));
        const { refreshRemoteIndex } = await loadService();

        expect(await refreshRemoteIndex()).toEqual([]);
    });

    it('refetches the index cached by older versions, which lacks KJV and LSG', async () => {
        cacheIndex('bible-remote-index', [DARBY]);
        githubDownloadMock.mockResolvedValue(Response.json([LSG, DARBY]));
        const { refreshRemoteIndex } = await loadService();

        expect(abbreviations(await refreshRemoteIndex())).toEqual(['lsg', 'darby']);
        expect(cacheEntries.has('bible-remote-index')).toBe(false);
    });

    it('falls back to the index cached by older versions while offline', async () => {
        cacheIndex('bible-remote-index', [DARBY]);
        githubDownloadMock.mockRejectedValue(new TypeError('fetch failed'));
        const { refreshRemoteIndex, loadBibleIndex } = await loadService();

        expect(abbreviations(loadBibleIndex())).toEqual(['darby']);
        expect(abbreviations(await refreshRemoteIndex())).toEqual(['darby']);
        expect(cacheEntries.has('bible-remote-index')).toBe(true);
    });
});

describe('Bible files', () => {
    it('are all resolved in the downloaded Bibles folder, KJV and LSG included', async () => {
        const { resolveBiblePath } = await loadService();

        expect(resolveBiblePath(KJV)).toBe(`${BIBLES_DIR}/bible.en-kjv.sqlite`);
        expect(resolveBiblePath(LSG)).toBe(`${BIBLES_DIR}/bible.fr-lsg.sqlite`);
    });

    it('downloads KJV from the release like any other version', async () => {
        cacheIndex('bible-index', RELEASE_INDEX);
        resolveDownloadRequestMock.mockResolvedValue({
            url: 'https://release/bible.en-kjv.sqlite',
        });
        downloadResumableFileMock.mockResolvedValue({ downloadedBytes: 1024 });
        mockDb.prepare.mockReturnValue({ pluck: () => ({ get: () => 'ok' }) });
        const { downloadBibleVersion } = await loadService();

        await downloadBibleVersion('KJV');

        expect(resolveDownloadRequestMock).toHaveBeenCalledWith('bible.en-kjv.sqlite');
        expect(replaceFileAtomicallyMock).toHaveBeenCalledWith(
            `${BIBLES_DIR}/bible.en-kjv.sqlite.download`,
            `${BIBLES_DIR}/bible.en-kjv.sqlite`,
        );
    });

    it('refuses a version the index does not list', async () => {
        const { downloadBibleVersion } = await loadService();

        await expect(downloadBibleVersion('kjv')).rejects.toThrow('not found in index');
    });
});

describe('the active Bible', () => {
    beforeEach(() => {
        cacheIndex('bible-index', RELEASE_INDEX);
    });

    it('opens the selected version of the library language', async () => {
        download(LSG, DARBY);
        const { switchBibleForLanguage } = await loadService();

        expect(switchBibleForLanguage('fr', 'darby')?.abbreviation).toBe('darby');
    });

    it('opens another downloaded version of the language when the selected one is gone', async () => {
        download(DARBY);
        const { switchBibleForLanguage } = await loadService();

        expect(switchBibleForLanguage('fr', 'lsg')?.abbreviation).toBe('darby');
    });

    it('opens nothing when only a Bible of another language is downloaded', async () => {
        download(KJV);
        const { switchBibleForLanguage, getActiveVersion } = await loadService();

        expect(switchBibleForLanguage('fr', 'lsg')).toBeNull();
        expect(getActiveVersion()).toBeNull();
    });

    it('closes the previous language Bible when the new language has none downloaded', async () => {
        download(LSG);
        const { switchBibleForLanguage, getActiveVersion, getResolvedBibleVersionForLanguage } =
            await loadService();

        expect(switchBibleForLanguage('fr', 'lsg')?.abbreviation).toBe('lsg');
        expect(switchBibleForLanguage('es', 'lsg')).toBeNull();
        expect(getActiveVersion()).toBeNull();
        expect(getResolvedBibleVersionForLanguage('es', 'lsg')).toBeNull();
    });

    it('opens English when the library language has no Bible in the index', async () => {
        download(ASV);
        const { switchBibleForLanguage } = await loadService();

        expect(switchBibleForLanguage('sw', null)?.abbreviation).toBe('asv');
    });

    it('activates a download that is the only downloaded version of the Bible language', async () => {
        download(LSG);
        const { getBibleVersionToAutoActivateAfterDownload } = await loadService();

        expect(getBibleVersionToAutoActivateAfterDownload('fr', 'lsg')?.abbreviation).toBe('lsg');
    });

    it('leaves the active version alone when another version of the language was downloaded', async () => {
        download(LSG, DARBY);
        const { getBibleVersionToAutoActivateAfterDownload } = await loadService();

        expect(getBibleVersionToAutoActivateAfterDownload('fr', 'darby')).toBeNull();
    });

    it('does not activate a download of another language', async () => {
        download(KJV);
        const { getBibleVersionToAutoActivateAfterDownload } = await loadService();

        expect(getBibleVersionToAutoActivateAfterDownload('fr', 'kjv')).toBeNull();
    });

    it('activates English for a library language without a Bible', async () => {
        download(KJV);
        const { getBibleVersionToAutoActivateAfterDownload } = await loadService();

        expect(getBibleVersionToAutoActivateAfterDownload('sw', 'kjv')?.abbreviation).toBe('kjv');
    });
});

describe('the first Bible download', () => {
    it('is the default version of the library language on a fresh install', async () => {
        cacheIndex('bible-index', RELEASE_INDEX);
        const { getFirstBibleToDownload } = await loadService();

        expect(getFirstBibleToDownload('fr', null)?.abbreviation).toBe('lsg');
        expect(getFirstBibleToDownload('en', null)?.abbreviation).toBe('kjv');
    });

    it('is KJV when the library language has no Bible in the index', async () => {
        cacheIndex('bible-index', RELEASE_INDEX);
        const { getFirstBibleToDownload } = await loadService();

        expect(getFirstBibleToDownload('sw', null)?.abbreviation).toBe('kjv');
    });

    it('is skipped for a user who already selected a Bible', async () => {
        cacheIndex('bible-index', RELEASE_INDEX);
        const { getFirstBibleToDownload } = await loadService();

        expect(getFirstBibleToDownload('fr', 'lsg')).toBeNull();
    });

    it('is skipped when any Bible is downloaded', async () => {
        cacheIndex('bible-index', RELEASE_INDEX);
        download(RV);
        const { getFirstBibleToDownload } = await loadService();

        expect(getFirstBibleToDownload('fr', null)).toBeNull();
    });

    it('waits for the index', async () => {
        const { getFirstBibleToDownload } = await loadService();

        expect(getFirstBibleToDownload('fr', null)).toBeNull();
    });
});
