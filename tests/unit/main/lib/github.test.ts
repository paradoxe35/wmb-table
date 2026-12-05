import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const warnMock = vi.hoisted(() => vi.fn());
vi.mock('electron-log', () => ({ default: { warn: warnMock } }));

const PUBLIC_URL =
    'https://github.com/paradoxe35/wmb-table/releases/download/v1.0.0/bible-index.json';

describe('githubHead', () => {
    let fetchMock: ReturnType<typeof vi.fn>;

    beforeEach(() => {
        vi.useFakeTimers();
        vi.resetModules();
        let assetId = 0;
        fetchMock = vi.fn(async (input: string | URL) => {
            const url = String(input);
            if (url.includes('/releases/tags/')) {
                assetId++;
                return Response.json({
                    assets: [
                        {
                            id: assetId,
                            name: 'index-fr.zip',
                            url: `https://api.github.test/assets/${assetId}`,
                        },
                    ],
                });
            }
            return new Response(null, { status: 200, headers: { ETag: url } });
        });
        globalThis.fetch = fetchMock as typeof fetch;
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    function listingCalls(): number {
        return fetchMock.mock.calls.filter(([url]) => String(url).includes('/releases/tags/'))
            .length;
    }

    it('reuses the release listing for a while', async () => {
        const { githubHead } = await import('@main/lib/github');

        await githubHead('index-fr.zip');
        vi.advanceTimersByTime(60_000);
        await githubHead('index-fr.zip');

        expect(listingCalls()).toBe(1);
    });

    it('shares one release listing between concurrent checks', async () => {
        const { githubHead } = await import('@main/lib/github');

        await Promise.all(['index-fr.zip', 'index-fr.zip', 'index-fr.zip'].map(githubHead));

        expect(listingCalls()).toBe(1);
    });

    it('does not keep a failed listing', async () => {
        const { githubHead } = await import('@main/lib/github');
        fetchMock.mockImplementationOnce(async () => new Response(null, { status: 502 }));

        await expect(githubHead('index-fr.zip')).rejects.toThrow('Failed to fetch release');
        const response = await githubHead('index-fr.zip');

        expect(response.ok).toBe(true);
        expect(listingCalls()).toBe(2);
    });

    it('lists the release again, so a replaced mirror asset is seen without a restart', async () => {
        const { githubHead } = await import('@main/lib/github');

        const before = await githubHead('index-fr.zip');
        vi.advanceTimersByTime(11 * 60_000);
        const after = await githubHead('index-fr.zip');

        expect(listingCalls()).toBe(2);
        expect(before.headers.get('etag')).toBe('https://api.github.test/assets/1');
        expect(after.headers.get('etag')).toBe('https://api.github.test/assets/2');
    });
});

describe('githubDownload', () => {
    let fetchMock: ReturnType<typeof vi.fn>;

    beforeEach(() => {
        vi.resetModules();
        fetchMock = vi.fn(async (input: string | URL) => {
            const url = String(input);
            if (url.includes('/releases/tags/')) {
                return Response.json({
                    assets: [
                        {
                            id: 7,
                            name: 'bible-index.json',
                            url: 'https://api.github.test/assets/7',
                        },
                    ],
                });
            }
            if (url === 'https://api.github.test/assets/7') {
                return new Response(null, {
                    status: 302,
                    headers: { Location: 'https://objects.github.test/bible-index.json' },
                });
            }
            return Response.json([{ abbreviation: 'lsg' }]);
        });
        globalThis.fetch = fetchMock as typeof fetch;
    });

    afterEach(() => {
        vi.unstubAllEnvs();
    });

    function requestedUrls(): string[] {
        return fetchMock.mock.calls.map(([url]) => String(url));
    }

    function requestHeaders(call: number): Headers {
        return new Headers((fetchMock.mock.calls[call][1] as RequestInit | undefined)?.headers);
    }

    it('fetches the public release file without a token, so no API rate limit applies', async () => {
        vi.stubEnv('MAIN_VITE_GITHUB_TOKEN', '');
        const { githubDownload } = await import('@main/lib/github');

        const response = await githubDownload('bible-index.json');

        expect(await response.json()).toEqual([{ abbreviation: 'lsg' }]);
        expect(requestedUrls()).toEqual([PUBLIC_URL]);
        expect(requestHeaders(0).has('Authorization')).toBe(false);
    });

    it('goes through the API with a token, for a private repository', async () => {
        vi.stubEnv('MAIN_VITE_GITHUB_TOKEN', 'secret');
        const { githubDownload } = await import('@main/lib/github');

        const response = await githubDownload('bible-index.json');

        expect(await response.json()).toEqual([{ abbreviation: 'lsg' }]);
        expect(requestedUrls()).toEqual([
            'https://api.github.com/repos/paradoxe35/wmb-table/releases/tags/v1.0.0',
            'https://api.github.test/assets/7',
            'https://objects.github.test/bible-index.json',
        ]);
        expect(requestHeaders(1).get('Authorization')).toBe('Bearer secret');
        expect(requestHeaders(2).has('Authorization')).toBe(false);
    });
});

describe('a token GitHub rejects', () => {
    let listingResponse: () => Response;
    let fetchMock: ReturnType<typeof vi.fn>;

    beforeEach(() => {
        vi.resetModules();
        warnMock.mockClear();
        vi.stubEnv('MAIN_VITE_GITHUB_TOKEN', 'expired');
        fetchMock = vi.fn(async (input: string | URL) => {
            const url = String(input);
            if (url.includes('/releases/tags/')) return listingResponse();
            if (url === PUBLIC_URL) return Response.json([{ abbreviation: 'lsg' }]);
            return new Response(null, { status: 500 });
        });
        globalThis.fetch = fetchMock as typeof fetch;
    });

    afterEach(() => {
        vi.unstubAllEnvs();
    });

    function requestedUrls(): string[] {
        return fetchMock.mock.calls.map(([url]) => String(url));
    }

    it('falls back to the public release URL and warns once', async () => {
        listingResponse = () => Response.json({ message: 'Bad credentials' }, { status: 401 });
        const github = await import('@main/lib/github');

        const download = await github.githubDownload('bible-index.json');
        const head = await github.githubHead('bible-index.json');
        const request = await github.resolveGitHubDownloadRequest('bible-index.json');

        expect(await download.json()).toEqual([{ abbreviation: 'lsg' }]);
        expect(head.ok).toBe(true);
        expect(request).toEqual({ url: PUBLIC_URL });
        expect(requestedUrls()).toEqual([
            'https://api.github.com/repos/paradoxe35/wmb-table/releases/tags/v1.0.0',
            PUBLIC_URL,
            PUBLIC_URL,
        ]);
        expect(fetchMock.mock.calls[2][1]).toMatchObject({ method: 'HEAD' });
        expect(new Headers(fetchMock.mock.calls[1][1]?.headers).has('Authorization')).toBe(false);
        expect(warnMock).toHaveBeenCalledTimes(1);
    });

    it('falls back on a 403 that is not a rate limit', async () => {
        listingResponse = () => new Response(null, { status: 403 });
        const { resolveGitHubDownloadRequest } = await import('@main/lib/github');

        expect(await resolveGitHubDownloadRequest('bible-index.json')).toEqual({ url: PUBLIC_URL });
        expect(warnMock).toHaveBeenCalledTimes(1);
    });

    it('does not fall back on a rate limit, since the token is still good', async () => {
        listingResponse = () =>
            new Response(null, { status: 403, headers: { 'x-ratelimit-remaining': '0' } });
        const { githubDownload } = await import('@main/lib/github');

        await expect(githubDownload('bible-index.json')).rejects.toThrow(
            'Failed to fetch release: 403',
        );
        expect(requestedUrls()).not.toContain(PUBLIC_URL);
        expect(warnMock).not.toHaveBeenCalled();
    });
});

describe('resolveGitHubDownloadRequest', () => {
    beforeEach(() => {
        vi.resetModules();
        warnMock.mockClear();
        globalThis.fetch = vi.fn(async (input: string | URL) => {
            const url = String(input);
            if (url.includes('/releases/tags/')) {
                return Response.json({
                    assets: [
                        {
                            id: 7,
                            name: 'bible-index.json',
                            url: 'https://api.github.test/assets/7',
                        },
                    ],
                });
            }
            return new Response(null, {
                status: 302,
                headers: { Location: 'https://objects.github.test/bible-index.json' },
            });
        }) as typeof fetch;
    });

    afterEach(() => {
        vi.unstubAllEnvs();
    });

    it('returns the public release URL without a token', async () => {
        vi.stubEnv('MAIN_VITE_GITHUB_TOKEN', '');
        const { resolveGitHubDownloadRequest } = await import('@main/lib/github');

        expect(await resolveGitHubDownloadRequest('bible-index.json')).toEqual({ url: PUBLIC_URL });
        expect(globalThis.fetch).not.toHaveBeenCalled();
    });

    it('returns the signed URL GitHub redirects to with a valid token', async () => {
        vi.stubEnv('MAIN_VITE_GITHUB_TOKEN', 'secret');
        const { resolveGitHubDownloadRequest } = await import('@main/lib/github');

        expect(await resolveGitHubDownloadRequest('bible-index.json')).toEqual({
            url: 'https://objects.github.test/bible-index.json',
        });
        expect(warnMock).not.toHaveBeenCalled();
    });
});
