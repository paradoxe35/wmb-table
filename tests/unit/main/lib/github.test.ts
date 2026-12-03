import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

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
