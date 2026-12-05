// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BibleVersionInfo } from '@shared/types';

vi.mock('antd', () => ({ message: { open: vi.fn() } }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

const LSG: BibleVersionInfo = {
    langCode: 'fr',
    abbreviation: 'lsg',
    name: 'Louis Segond',
    available: false,
};

const bible = {
    refreshIndex: vi.fn(async () => [LSG]),
    getVersions: vi.fn(async () => [LSG]),
    getActiveVersion: vi.fn(async (): Promise<BibleVersionInfo | null> => null),
    claimFirstDownload: vi.fn(async (): Promise<string | null> => null),
    downloadVersion: vi.fn(() => new Promise<void>(() => undefined)),
};
const unsubscribe = () => {};
Object.assign(window, {
    api: {
        bible,
        on: {
            bibleDownloadProgress: () => unsubscribe,
            bibleDownloaded: () => unsubscribe,
            bibleDownloadFailed: () => unsubscribe,
        },
    },
});

const { useAppStore } = await import('@renderer/stores/app.store');
const { useBibleStore } = await import('@renderer/stores/bible.store');
const { useBibleSetup } = await import('@renderer/hooks/use-bible-setup');

function setUp(contentLanguage: string | null) {
    useAppStore.setState({ contentLanguage, activeBibleVersion: null });
    return renderHook(() => useBibleSetup());
}

beforeEach(() => {
    vi.clearAllMocks();
    useBibleStore.setState({ versions: [], downloadProgress: {} });
});

afterEach(() => {
    useAppStore.setState({ contentLanguage: null });
});

describe('the first Bible of a fresh install', () => {
    it('is downloaded with the usual progress once the index is in', async () => {
        bible.claimFirstDownload.mockResolvedValueOnce('lsg');
        setUp('fr');

        await waitFor(() => expect(bible.downloadVersion).toHaveBeenCalledWith('lsg'));
        expect(bible.refreshIndex).toHaveBeenCalled();
        expect(bible.refreshIndex.mock.invocationCallOrder[0]).toBeLessThan(
            bible.claimFirstDownload.mock.invocationCallOrder[0],
        );
        expect(useBibleStore.getState().downloadProgress).toEqual({ lsg: 0 });
        expect(useBibleStore.getState().versions).toEqual([LSG]);
    });

    it('is not downloaded when the main process does not hand one out', async () => {
        setUp('fr');

        await waitFor(() => expect(bible.claimFirstDownload).toHaveBeenCalled());
        expect(bible.downloadVersion).not.toHaveBeenCalled();
        expect(useBibleStore.getState().downloadProgress).toEqual({});
    });

    it('waits for a library language', async () => {
        setUp(null);

        await act(async () => {});
        expect(bible.refreshIndex).not.toHaveBeenCalled();
        expect(bible.claimFirstDownload).not.toHaveBeenCalled();
    });

    it('is asked for again when the network comes back', async () => {
        setUp('fr');
        await waitFor(() => expect(bible.claimFirstDownload).toHaveBeenCalledTimes(1));

        bible.claimFirstDownload.mockResolvedValueOnce('lsg');
        act(() => {
            window.dispatchEvent(new Event('online'));
        });

        await waitFor(() => expect(bible.downloadVersion).toHaveBeenCalledWith('lsg'));
        expect(bible.refreshIndex).toHaveBeenCalledTimes(2);
    });

    it('takes the active Bible the main process opened after the refresh', async () => {
        const active = { ...LSG, available: true };
        bible.getActiveVersion.mockResolvedValueOnce(active);
        setUp('fr');

        await waitFor(() => expect(useAppStore.getState().activeBibleVersion).toEqual(active));
    });
});
