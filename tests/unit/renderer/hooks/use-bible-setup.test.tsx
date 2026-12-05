// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BibleVersionInfo } from '@shared/types';

vi.mock('antd', () => ({ message: { open: vi.fn() } }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

const LSG: BibleVersionInfo = {
    langCode: 'fr',
    abbreviation: 'lsg',
    name: 'Louis Segond',
    available: true,
};
const DARBY: BibleVersionInfo = { ...LSG, abbreviation: 'darby', name: 'Bible Darby' };

const bible = {
    refreshIndex: vi.fn(async () => [LSG]),
    getVersions: vi.fn(async () => [LSG]),
    isIndexCurrent: vi.fn(async () => true),
    getActiveVersion: vi.fn(async (): Promise<BibleVersionInfo | null> => null),
    downloadVersion: vi.fn(),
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

function setUp() {
    useAppStore.setState({ contentLanguage: 'fr', activeBibleVersion: null });
    return renderHook(() => useBibleSetup());
}

beforeEach(() => {
    vi.clearAllMocks();
    bible.isIndexCurrent.mockResolvedValue(true);
    useBibleStore.setState({ versions: [], indexCurrent: false, downloadProgress: {} });
});

describe('the Bible setup', () => {
    it('downloads nothing on its own', async () => {
        setUp();

        await waitFor(() => expect(bible.refreshIndex).toHaveBeenCalled());
        await waitFor(() => expect(useBibleStore.getState().versions).toEqual([LSG]));
        expect(bible.downloadVersion).not.toHaveBeenCalled();
    });

    it('keeps whether the versions come from a fresh index', async () => {
        setUp();
        await waitFor(() => expect(useBibleStore.getState().indexCurrent).toBe(true));

        bible.isIndexCurrent.mockResolvedValue(false);
        act(() => {
            window.dispatchEvent(new Event('online'));
        });

        await waitFor(() => expect(useBibleStore.getState().indexCurrent).toBe(false));
    });

    it('fetches the index again when the network comes back', async () => {
        setUp();
        await waitFor(() => expect(bible.refreshIndex).toHaveBeenCalledTimes(1));

        act(() => {
            window.dispatchEvent(new Event('online'));
        });

        await waitFor(() => expect(bible.refreshIndex).toHaveBeenCalledTimes(2));
    });

    it('takes the Bible the main process opened after the refresh', async () => {
        bible.getActiveVersion.mockResolvedValue(LSG);
        setUp();

        await waitFor(() => expect(useAppStore.getState().activeBibleVersion).toEqual(LSG));
    });

    it('does not undo a version chosen while it was asking for the active one', async () => {
        let answer: (version: BibleVersionInfo | null) => void = () => {};
        bible.getActiveVersion.mockImplementationOnce(
            () => new Promise((resolve) => (answer = resolve)),
        );
        setUp();
        await waitFor(() => expect(bible.getActiveVersion).toHaveBeenCalled());

        act(() => useAppStore.setState({ activeBibleVersion: DARBY }));
        await act(async () => answer(null));

        expect(useAppStore.getState().activeBibleVersion).toEqual(DARBY);
    });
});
