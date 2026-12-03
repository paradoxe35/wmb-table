import { resolve } from 'node:path';
import Database from 'better-sqlite3';
import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import { _setRefDbForTesting } from '@main/database/reference-db';
import { forgetIndexedSermons, setIndexedSermons } from '@main/services/sermon-coverage';
import { createTestDb } from '../database/test-helpers';

const DATA_SQLITE_PATH = resolve(__dirname, '../../../../resources/database/data.sqlite');
const { mockInstalledLanguages, githubHeadMock } = vi.hoisted(() => ({
    mockInstalledLanguages: vi.fn<() => string[]>(() => ['en', 'fr']),
    githubHeadMock: vi.fn(),
}));

let db: Database.Database;

beforeAll(() => {
    db = new Database(DATA_SQLITE_PATH, { readonly: true });
    _setRefDbForTesting(db);
});

afterAll(() => {
    db.close();
});

vi.mock('electron', () => ({
    app: {
        getPath: () => '/tmp/test-wmb-table',
        isPackaged: false,
    },
}));

vi.mock('electron-log', () => ({
    default: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

vi.mock('@main/services/tantivy.service', () => ({
    getInstalledLanguages: mockInstalledLanguages,
    openIndex: vi.fn(),
    replaceIndex: vi.fn(),
    closeAllIndexes: vi.fn(),
    initializeTantivy: vi.fn(),
}));

vi.mock('@main/lib/github', () => ({
    githubDownload: vi.fn(),
    githubHead: githubHeadMock,
    getGitHubReleaseAssetUrl: vi.fn(
        (fileName: string) => `https://github.test/releases/${fileName}`,
    ),
}));

describe('language-pack.service', () => {
    beforeEach(() => {
        createTestDb();
        vi.clearAllMocks();
        mockInstalledLanguages.mockReturnValue(['en', 'fr']);
        githubHeadMock.mockReset();
        globalThis.fetch = vi.fn() as typeof fetch;
        forgetIndexedSermons();
    });

    it('getInstalledLanguages returns expected data', async () => {
        const { getInstalledLanguages } = await import('@main/services/language-pack.service');
        const installed = await getInstalledLanguages();

        expect(installed).toHaveLength(2);
        expect(installed.map((l) => l.code).sort()).toEqual(['en', 'fr']);
        expect(installed.find((l) => l.code === 'en')!.sermonsCount).toBeGreaterThan(0);
        expect(installed.find((l) => l.code === 'fr')!.sermonsCount).toBeGreaterThan(0);
        expect(installed.every((language) => language.updateAvailable === false)).toBe(true);
    });

    it('getInstalledLanguages uses deduplicated sermon count for French', async () => {
        const refRepo = await import('@main/database/repositories/reference.repository');
        const { getInstalledLanguages } = await import('@main/services/language-pack.service');
        const installed = await getInstalledLanguages();
        const fr = installed.find((l) => l.code === 'fr')!;

        const uniqueCount = refRepo.getUniqueSermonCountForLanguage('fr');
        const totalCount = refRepo.getTranslationCountForLanguage('fr');

        expect(fr.sermonsCount).toBe(uniqueCount);
        if (uniqueCount < totalCount) {
            expect(fr.sermonsCount).toBeLessThan(totalCount);
        }
    });

    it('getInstalledLanguages can skip stats for startup calls', async () => {
        const refRepo = await import('@main/database/repositories/reference.repository');
        const { getInstalledLanguages } = await import('@main/services/language-pack.service');
        const allSermonsSpy = vi.spyOn(refRepo, 'getAllSermons');
        const uniqueCountSpy = vi.spyOn(refRepo, 'getUniqueSermonCountForLanguage');

        const installed = await getInstalledLanguages({ includeStats: false });

        expect(installed).toHaveLength(2);
        expect(installed.every((language) => language.sermonsCount === 0)).toBe(true);
        expect(installed.every((language) => language.sizeOnDisk === 0)).toBe(true);
        expect(allSermonsSpy).not.toHaveBeenCalled();
        expect(uniqueCountSpy).not.toHaveBeenCalled();
    });

    it('getDownloadableLanguages returns all languages from data.sqlite', async () => {
        const { getDownloadableLanguages } = await import('@main/services/language-pack.service');
        const downloadable = await getDownloadableLanguages();

        expect(downloadable.length).toBeGreaterThan(10);

        const en = downloadable.find((l) => l.code === 'en')!;
        expect(en).toBeDefined();
        expect(en.installed).toBe(true);

        const de = downloadable.find((l) => l.code === 'de')!;
        expect(de).toBeDefined();
        expect(de.installed).toBe(false);
        expect(de.filesize).toBeGreaterThan(0);
    });

    it('includes persisted updateAvailable state for installed languages', async () => {
        const languageSourcesRepo =
            await import('@main/database/repositories/language-sources.repository');
        const { getInstalledLanguages } = await import('@main/services/language-pack.service');

        languageSourcesRepo.upsertInstalledLanguageSource({
            langCode: 'en',
            sourceType: 'primary',
            sourceUrl: 'https://example.test/index-en.zip',
            fileName: 'index-en.zip',
            etag: 'etag-1',
            lastModified: null,
            contentLength: 123,
            versionId: null,
            updateAvailable: true,
        });

        const installed = await getInstalledLanguages();
        expect(installed.find((language) => language.code === 'en')?.updateAvailable).toBe(true);
    });

    it('checks primary sources with HEAD and marks updates when the ETag changes', async () => {
        const refRepo = await import('@main/database/repositories/reference.repository');
        const languageSourcesRepo =
            await import('@main/database/repositories/language-sources.repository');
        const { getInstalledLanguages } = await import('@main/services/language-pack.service');

        mockInstalledLanguages.mockReturnValue(['en']);
        languageSourcesRepo.upsertInstalledLanguageSource({
            langCode: 'en',
            sourceType: 'primary',
            sourceUrl: 'https://example.test/index-en.zip',
            fileName: 'index-en.zip',
            etag: 'etag-old',
            lastModified: null,
            contentLength: 123,
            versionId: null,
            updateAvailable: false,
        });

        globalThis.fetch = vi.fn().mockResolvedValue(
            new Response(null, {
                status: 200,
                headers: { ETag: 'etag-new', 'Content-Length': '123' },
            }),
        ) as typeof fetch;

        const installed = await getInstalledLanguages({ checkForUpdates: true, force: true });
        expect(globalThis.fetch).toHaveBeenCalledWith(refRepo.getLanguageByCode('en')?.url, {
            method: 'HEAD',
        });
        expect(installed.find((language) => language.code === 'en')?.updateAvailable).toBe(true);
        expect(languageSourcesRepo.getInstalledLanguageSource('en')?.updateAvailable).toBe(true);
    });

    it('falls back to the stored primary source URL when the current reference URL fails', async () => {
        const refRepo = await import('@main/database/repositories/reference.repository');
        const languageSourcesRepo =
            await import('@main/database/repositories/language-sources.repository');
        const { getInstalledLanguages } = await import('@main/services/language-pack.service');

        mockInstalledLanguages.mockReturnValue(['en']);
        languageSourcesRepo.upsertInstalledLanguageSource({
            langCode: 'en',
            sourceType: 'primary',
            sourceUrl: 'https://fallback.example.test/index-en.zip',
            fileName: 'index-en.zip',
            etag: 'etag-old',
            lastModified: null,
            contentLength: 123,
            versionId: null,
            updateAvailable: false,
        });

        globalThis.fetch = vi
            .fn()
            .mockResolvedValueOnce(new Response(null, { status: 404 }))
            .mockResolvedValueOnce(
                new Response(null, {
                    status: 200,
                    headers: { ETag: 'etag-new' },
                }),
            ) as typeof fetch;

        const installed = await getInstalledLanguages({ checkForUpdates: true, force: true });

        expect(globalThis.fetch).toHaveBeenNthCalledWith(1, refRepo.getLanguageByCode('en')?.url, {
            method: 'HEAD',
        });
        expect(globalThis.fetch).toHaveBeenNthCalledWith(
            2,
            'https://fallback.example.test/index-en.zip',
            { method: 'HEAD' },
        );
        expect(installed.find((language) => language.code === 'en')?.updateAvailable).toBe(true);
    });

    it('uses github HEAD checks for languages installed from GitHub fallback', async () => {
        const languageSourcesRepo =
            await import('@main/database/repositories/language-sources.repository');
        const { getInstalledLanguages } = await import('@main/services/language-pack.service');

        mockInstalledLanguages.mockReturnValue(['en']);
        languageSourcesRepo.upsertInstalledLanguageSource({
            langCode: 'en',
            sourceType: 'github',
            sourceUrl: 'https://github.test/releases/index-en.zip',
            fileName: 'index-en.zip',
            etag: 'etag-old',
            lastModified: null,
            contentLength: 123,
            versionId: null,
            updateAvailable: false,
        });

        githubHeadMock.mockResolvedValue(
            new Response(null, {
                status: 200,
                headers: { ETag: 'etag-new' },
            }),
        );

        const installed = await getInstalledLanguages({ checkForUpdates: true, force: true });
        expect(githubHeadMock).toHaveBeenCalledWith('index-en.zip');
        expect(installed.find((language) => language.code === 'en')?.updateAvailable).toBe(true);
    });

    it('bootstraps tracking metadata for legacy installs without stored source data', async () => {
        const languageSourcesRepo =
            await import('@main/database/repositories/language-sources.repository');
        const { getInstalledLanguages } = await import('@main/services/language-pack.service');

        mockInstalledLanguages.mockReturnValue(['en']);
        globalThis.fetch = vi.fn().mockResolvedValue(
            new Response(null, {
                status: 200,
                headers: {
                    ETag: 'etag-current',
                    'Content-Length': '321',
                    'Last-Modified': 'Tue, 07 Apr 2026 12:00:00 GMT',
                },
            }),
        ) as typeof fetch;

        const installed = await getInstalledLanguages({ checkForUpdates: true, force: true });
        const stored = languageSourcesRepo.getInstalledLanguageSource('en');

        expect(installed.find((language) => language.code === 'en')?.updateAvailable).toBe(false);
        expect(stored).toMatchObject({
            langCode: 'en',
            sourceType: 'primary',
            fileName: 'index-en.zip',
            etag: 'etag-current',
            contentLength: 321,
        });
    });

    describe('when data.sqlite lists sermons the installed index lacks', () => {
        const FR_CATALOG_PACK_BYTES = 191909715;
        const FR_OLDER_PACK_BYTES = 176511072;

        async function installIndex(langCode: string, missingTranslationId: number | null) {
            const refRepo = await import('@main/database/repositories/reference.repository');
            const byTranslation = new Map<number, number[]>();
            for (const row of refRepo.getTranslationsForLanguage(langCode)) {
                if (row.translator_id === missingTranslationId) continue;
                byTranslation.set(row.translator_id, [
                    ...(byTranslation.get(row.translator_id) ?? []),
                    row.sermon_date_ms,
                ]);
            }
            setIndexedSermons(
                langCode,
                [...byTranslation].map(([translationId, sermonDates]) => ({
                    translationId,
                    sermonDates,
                })),
            );
        }

        function remotePack(contentLength: number, etag = 'etag-remote') {
            globalThis.fetch = vi.fn().mockResolvedValue(
                new Response(null, {
                    status: 200,
                    headers: { ETag: etag, 'Content-Length': String(contentLength) },
                }),
            ) as typeof fetch;
        }

        async function storeSource(
            langCode: string,
            contentLength: number,
            options: { etag?: string; lastCheckedAt?: string; verifiedDownload?: boolean } = {},
        ) {
            const languageSourcesRepo =
                await import('@main/database/repositories/language-sources.repository');
            languageSourcesRepo.upsertInstalledLanguageSource({
                langCode,
                sourceType: 'primary',
                sourceUrl: `https://example.test/index-${langCode}.zip`,
                fileName: `index-${langCode}.zip`,
                etag: options.etag ?? 'etag-remote',
                lastModified: null,
                contentLength,
                versionId: null,
                updateAvailable: false,
                verifiedDownload: options.verifiedDownload,
                lastCheckedAt: options.lastCheckedAt,
            });
        }

        async function frenchUpdateAvailable(force = true): Promise<boolean | undefined> {
            const { getInstalledLanguages } = await import('@main/services/language-pack.service');
            const installed = await getInstalledLanguages({ checkForUpdates: true, force });
            return installed.find((language) => language.code === 'fr')?.updateAvailable;
        }

        beforeEach(() => {
            mockInstalledLanguages.mockReturnValue(['fr']);
        });

        it('offers the catalogue pack to an install that has no stored source', async () => {
            const languageSourcesRepo =
                await import('@main/database/repositories/language-sources.repository');
            await installIndex('fr', 4);
            remotePack(FR_CATALOG_PACK_BYTES);

            expect(await frenchUpdateAvailable()).toBe(true);
            expect(languageSourcesRepo.getInstalledLanguageSource('fr')).toMatchObject({
                contentLength: FR_CATALOG_PACK_BYTES,
                updateAvailable: true,
                verifiedDownload: false,
            });
            expect(await frenchUpdateAvailable()).toBe(true);
        });

        it('offers the catalogue pack to a row bootstrapped by v2.2.0 with its headers', async () => {
            await installIndex('fr', 4);
            await storeSource('fr', FR_CATALOG_PACK_BYTES);
            remotePack(FR_CATALOG_PACK_BYTES);

            expect(await frenchUpdateAvailable()).toBe(true);
            expect(await frenchUpdateAvailable()).toBe(true);
        });

        it('offers nothing again after downloading that same pack when it is still behind', async () => {
            await installIndex('fr', 4);
            await storeSource('fr', FR_CATALOG_PACK_BYTES, { verifiedDownload: true });
            remotePack(FR_CATALOG_PACK_BYTES);

            expect(await frenchUpdateAvailable()).toBe(false);
        });

        it('offers a new remote pack after a download that was still behind', async () => {
            await installIndex('fr', 4);
            await storeSource('fr', FR_CATALOG_PACK_BYTES, {
                etag: 'etag-installed',
                verifiedDownload: true,
            });
            remotePack(FR_CATALOG_PACK_BYTES, 'etag-republished');

            expect(await frenchUpdateAvailable()).toBe(true);
        });

        it('offers the catalogue pack over a stored source of an older pack', async () => {
            await installIndex('fr', 4);
            await storeSource('fr', FR_OLDER_PACK_BYTES, { etag: 'etag-remote' });
            remotePack(FR_CATALOG_PACK_BYTES);

            expect(await frenchUpdateAvailable()).toBe(true);
        });

        it('remembers whether the index is behind until it is scanned again', async () => {
            const refRepo = await import('@main/database/repositories/reference.repository');
            const { isIndexBehindCatalog } = await import('@main/services/reference-data.service');
            await installIndex('fr', 4);
            const catalogueReads = vi.spyOn(refRepo, 'getTranslationsForLanguage');

            expect(isIndexBehindCatalog('fr')).toBe(true);
            expect(isIndexBehindCatalog('fr')).toBe(true);
            expect(catalogueReads).toHaveBeenCalledTimes(1);

            await installIndex('fr', null);
            catalogueReads.mockClear();
            expect(isIndexBehindCatalog('fr')).toBe(false);
            expect(catalogueReads).toHaveBeenCalledTimes(1);
            catalogueReads.mockRestore();
        });

        it('offers nothing while the remote pack is older than the catalogue', async () => {
            await installIndex('fr', 4);
            remotePack(FR_OLDER_PACK_BYTES);

            expect(await frenchUpdateAvailable()).toBe(false);

            await storeSource('fr', FR_OLDER_PACK_BYTES);
            expect(await frenchUpdateAvailable()).toBe(false);
        });

        it('offers nothing when the remote size is unknown', async () => {
            await installIndex('fr', 4);
            globalThis.fetch = vi
                .fn()
                .mockResolvedValue(
                    new Response(null, { status: 200, headers: { ETag: 'etag-remote' } }),
                ) as typeof fetch;

            expect(await frenchUpdateAvailable()).toBe(false);
        });

        it('offers nothing once the installed index has every catalogue sermon', async () => {
            await installIndex('fr', null);
            await storeSource('fr', FR_CATALOG_PACK_BYTES);
            remotePack(FR_CATALOG_PACK_BYTES);

            expect(await frenchUpdateAvailable()).toBe(false);
        });

        it('still reports a changed remote pack for a complete index', async () => {
            await installIndex('fr', null);
            await storeSource('fr', FR_CATALOG_PACK_BYTES, { etag: 'etag-installed' });
            remotePack(FR_CATALOG_PACK_BYTES, 'etag-newer');

            expect(await frenchUpdateAvailable()).toBe(true);
        });

        it('checks a stale index at the first check of a launch, even if checked recently', async () => {
            const { getInstalledLanguages } = await import('@main/services/language-pack.service');
            mockInstalledLanguages.mockReturnValue(['es']);
            await installIndex('es', 2);
            await storeSource('es', 1, { lastCheckedAt: new Date().toISOString() });
            globalThis.fetch = vi.fn().mockResolvedValue(
                new Response(null, {
                    status: 200,
                    headers: { ETag: 'etag-remote', 'Content-Length': '171495154' },
                }),
            ) as typeof fetch;

            const first = await getInstalledLanguages({ checkForUpdates: true });
            expect(globalThis.fetch).toHaveBeenCalledTimes(1);
            expect(first[0].updateAvailable).toBe(true);

            await getInstalledLanguages({ checkForUpdates: true });
            expect(globalThis.fetch).toHaveBeenCalledTimes(1);
        });

        it('keeps the check interval for a complete index', async () => {
            const { getInstalledLanguages } = await import('@main/services/language-pack.service');
            await installIndex('fr', null);
            await storeSource('fr', FR_CATALOG_PACK_BYTES, {
                lastCheckedAt: new Date().toISOString(),
            });

            await getInstalledLanguages({ checkForUpdates: true });
            expect(globalThis.fetch).not.toHaveBeenCalled();
        });
    });
});
