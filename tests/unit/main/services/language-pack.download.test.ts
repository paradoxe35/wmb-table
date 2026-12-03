import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import Database from 'better-sqlite3';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { _setRefDbForTesting } from '@main/database/reference-db';
import { createTempDir } from '../../../helpers/books-fixture';
import { createTestDb } from '../database/test-helpers';

const DATA_SQLITE_PATH = resolve(__dirname, '../../../../resources/database/data.sqlite');
const { dirs, replaceIndexMock } = vi.hoisted(() => ({
    dirs: { indexes: '' },
    replaceIndexMock: vi.fn(async (_langCode: string, swap: () => Promise<void>) => swap()),
}));

vi.mock('electron', () => ({ app: { getPath: () => '/tmp/test-wmb-table', isPackaged: false } }));
vi.mock('electron-log', () => ({ default: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock('@main/lib/app-paths', () => ({ getIndexesDir: () => dirs.indexes }));
vi.mock('@main/services/tantivy.service', () => ({
    getInstalledLanguages: () => ['fr'],
    replaceIndex: replaceIndexMock,
}));
vi.mock('@main/lib/github', () => ({
    githubHead: vi.fn(),
    getGitHubReleaseAssetUrl: (fileName: string) => `https://github.test/${fileName}`,
}));
vi.mock('@main/lib/pack-archive', async (importOriginal) => ({
    ...(await importOriginal<typeof import('@main/lib/pack-archive')>()),
    downloadPackArchive: vi.fn(async () => {
        const archivePath = join(dirs.indexes, 'pack.zip');
        writeFileSync(archivePath, '');
        return {
            archivePath,
            sourceType: 'primary',
            sourceUrl: 'https://example.test/index-fr.zip',
        };
    }),
    extractZip: vi.fn(async (_archive: string, target: string) => {
        writeFileSync(join(target, 'meta.json'), '{}');
    }),
}));

let db: Database.Database;
let temp: ReturnType<typeof createTempDir>;

beforeAll(() => {
    db = new Database(DATA_SQLITE_PATH, { readonly: true });
    _setRefDbForTesting(db);
    temp = createTempDir('wmb-language-download-');
});

afterAll(() => {
    db.close();
    temp.cleanup();
});

beforeEach(() => {
    createTestDb();
    dirs.indexes = join(temp.path, `indexes-${Date.now()}`);
    mkdirSync(dirs.indexes, { recursive: true });
    globalThis.fetch = vi.fn().mockResolvedValue(
        new Response(null, {
            status: 200,
            headers: { ETag: 'etag-catalogue', 'Content-Length': '191909715' },
        }),
    ) as typeof fetch;
});

describe('downloadLanguagePack', () => {
    it('marks the source as a verified download of the pack it installed', async () => {
        const languageSourcesRepo =
            await import('@main/database/repositories/language-sources.repository');
        const { downloadLanguagePack } = await import('@main/services/language-pack.service');

        await downloadLanguagePack('fr', () => {});

        expect(replaceIndexMock).toHaveBeenCalledWith('fr', expect.any(Function));
        expect(existsSync(join(dirs.indexes, 'fr', 'meta.json'))).toBe(true);
        expect(languageSourcesRepo.getInstalledLanguageSource('fr')).toMatchObject({
            verifiedDownload: true,
            contentLength: 191909715,
            etag: 'etag-catalogue',
            updateAvailable: false,
        });
    });

    it('never marks a source recorded by an update check', async () => {
        const languageSourcesRepo =
            await import('@main/database/repositories/language-sources.repository');
        const { getInstalledLanguages } = await import('@main/services/language-pack.service');

        await getInstalledLanguages({ checkForUpdates: true, force: true });

        expect(languageSourcesRepo.getInstalledLanguageSource('fr')?.verifiedDownload).toBe(false);
    });
});
