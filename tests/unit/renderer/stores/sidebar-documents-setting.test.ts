// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    LEGACY_SIDEBAR_STORAGE_KEY,
    SIDEBAR_PANEL_TABS,
    useSidebarDocumentsStore,
} from '@renderer/stores/sidebar-documents.store';

let saved: boolean | null;
let api: {
    getShowMyDocumentsTab: ReturnType<typeof vi.fn>;
    setShowMyDocumentsTab: ReturnType<typeof vi.fn>;
};

const store = () => useSidebarDocumentsStore.getState();

function leaveLegacyValue(showMyDocumentsTab: unknown): void {
    localStorage.setItem(
        LEGACY_SIDEBAR_STORAGE_KEY,
        JSON.stringify({ state: { showMyDocumentsTab }, version: 0 }),
    );
}

beforeEach(() => {
    saved = null;
    api = {
        getShowMyDocumentsTab: vi.fn(async () => saved),
        setShowMyDocumentsTab: vi.fn(async (show: boolean) => {
            saved = show;
        }),
    };
    (window as unknown as { api: unknown }).api = { app: api };
    useSidebarDocumentsStore.setState({
        panelTab: SIDEBAR_PANEL_TABS.sermons,
        showMyDocumentsTab: false,
    });
});

afterEach(() => localStorage.clear());

describe('loading the "Mes documents" tab setting', () => {
    it('uses the value saved in the main config', async () => {
        saved = true;
        await store().loadShowMyDocumentsTab();
        expect(store().showMyDocumentsTab).toBe(true);
        expect(api.setShowMyDocumentsTab).not.toHaveBeenCalled();
    });

    it('moves a value left in localStorage into the main config, once', async () => {
        leaveLegacyValue(true);

        await store().loadShowMyDocumentsTab();

        expect(store().showMyDocumentsTab).toBe(true);
        expect(api.setShowMyDocumentsTab).toHaveBeenCalledWith(true);
        expect(localStorage.getItem(LEGACY_SIDEBAR_STORAGE_KEY)).toBeNull();

        await store().loadShowMyDocumentsTab();
        expect(api.setShowMyDocumentsTab).toHaveBeenCalledTimes(1);
        expect(store().showMyDocumentsTab).toBe(true);
    });

    it('moves a legacy "off" too', async () => {
        leaveLegacyValue(false);
        await store().loadShowMyDocumentsTab();
        expect(saved).toBe(false);
        expect(store().showMyDocumentsTab).toBe(false);
    });

    it('stays off by default when nothing was ever saved', async () => {
        await store().loadShowMyDocumentsTab();
        expect(store().showMyDocumentsTab).toBe(false);
        expect(saved).toBe(false);
    });

    it('ignores a broken legacy value', async () => {
        localStorage.setItem(LEGACY_SIDEBAR_STORAGE_KEY, '{not json');
        await store().loadShowMyDocumentsTab();
        expect(store().showMyDocumentsTab).toBe(false);

        localStorage.clear();
        saved = null;
        leaveLegacyValue('yes');
        await store().loadShowMyDocumentsTab();
        expect(store().showMyDocumentsTab).toBe(false);
        expect(localStorage.getItem(LEGACY_SIDEBAR_STORAGE_KEY)).toBeNull();
    });

    it('prefers the main config over a stale legacy value, and drops the legacy one', async () => {
        saved = false;
        leaveLegacyValue(true);
        await store().loadShowMyDocumentsTab();
        expect(store().showMyDocumentsTab).toBe(false);
        expect(localStorage.getItem(LEGACY_SIDEBAR_STORAGE_KEY)).toBeNull();
    });

    it('keeps the legacy value for the next start when main cannot save it', async () => {
        leaveLegacyValue(true);
        api.setShowMyDocumentsTab.mockRejectedValueOnce(new Error('db locked'));

        await expect(store().loadShowMyDocumentsTab()).rejects.toThrow('db locked');

        expect(store().showMyDocumentsTab).toBe(true);
        expect(localStorage.getItem(LEGACY_SIDEBAR_STORAGE_KEY)).not.toBeNull();
    });
});

describe('saving the setting', () => {
    it('saves it in main, then shows or hides the tab', async () => {
        await store().saveShowMyDocumentsTab(true);
        expect(saved).toBe(true);
        expect(store().showMyDocumentsTab).toBe(true);

        store().setPanelTab(SIDEBAR_PANEL_TABS.myDocuments);
        await store().saveShowMyDocumentsTab(false);
        expect(saved).toBe(false);
        expect(store().panelTab).toBe(SIDEBAR_PANEL_TABS.sermons);
    });

    it('changes nothing when main refuses it', async () => {
        api.setShowMyDocumentsTab.mockRejectedValueOnce(new Error('db locked'));
        await expect(store().saveShowMyDocumentsTab(true)).rejects.toThrow('db locked');
        expect(store().showMyDocumentsTab).toBe(false);
    });
});
