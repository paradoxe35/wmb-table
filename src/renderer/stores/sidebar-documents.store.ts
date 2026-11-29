import { createStore } from './create-store';

export const SIDEBAR_PANEL_TABS = {
    sermons: 0,
    bible: 1,
    books: 2,
    myDocuments: 3,
} as const;

export type SidebarPanelTab = (typeof SIDEBAR_PANEL_TABS)[keyof typeof SIDEBAR_PANEL_TABS];
export type SermonFilterMode = 'search' | 'years' | 'alphabet';

const ALPHA_FIRST = 'A';

/** Where earlier builds kept the setting, through zustand `persist`. */
export const LEGACY_SIDEBAR_STORAGE_KEY = 'wmb-sidebar-documents';

interface SidebarDocumentsState {
    panelTab: SidebarPanelTab;
    showMyDocumentsTab: boolean;
    sermonFilter: SermonFilterMode;
    sermonSearchQuery: string;
    sermonSelectedYear: string | null;
    sermonAlphabet: string;

    setPanelTab(i: SidebarPanelTab): void;
    setShowMyDocumentsTab(show: boolean): void;
    /** Reads the setting from the main config, moving over a value left in localStorage. */
    loadShowMyDocumentsTab(): Promise<void>;
    saveShowMyDocumentsTab(show: boolean): Promise<void>;
    setSermonFilter(m: SermonFilterMode): void;
    setSermonSearchQuery(q: string): void;
    setSermonSelectedYear(y: string | null): void;
    setSermonAlphabet(a: string): void;
}

function readLegacyShowMyDocumentsTab(): boolean | null {
    try {
        const raw = localStorage.getItem(LEGACY_SIDEBAR_STORAGE_KEY);
        const value: unknown = raw ? JSON.parse(raw)?.state?.showMyDocumentsTab : null;
        return typeof value === 'boolean' ? value : null;
    } catch {
        return null;
    }
}

function forgetLegacyShowMyDocumentsTab(): void {
    try {
        localStorage.removeItem(LEGACY_SIDEBAR_STORAGE_KEY);
    } catch {
        // Storage can be unavailable; the main config already holds the value.
    }
}

export const useSidebarDocumentsStore = createStore<SidebarDocumentsState>((set, get) => ({
    panelTab: SIDEBAR_PANEL_TABS.sermons,
    showMyDocumentsTab: false,
    sermonFilter: 'search',
    sermonSearchQuery: '',
    sermonSelectedYear: null,
    sermonAlphabet: ALPHA_FIRST,

    setPanelTab: (panelTab) => set({ panelTab }),
    setShowMyDocumentsTab: (showMyDocumentsTab) =>
        set((state) => ({
            showMyDocumentsTab,
            panelTab:
                !showMyDocumentsTab && state.panelTab === SIDEBAR_PANEL_TABS.myDocuments
                    ? SIDEBAR_PANEL_TABS.sermons
                    : state.panelTab,
        })),
    loadShowMyDocumentsTab: async () => {
        const saved = await window.api.app.getShowMyDocumentsTab();
        if (saved !== null) {
            get().setShowMyDocumentsTab(saved);
            forgetLegacyShowMyDocumentsTab();
            return;
        }
        const legacy = readLegacyShowMyDocumentsTab() ?? false;
        get().setShowMyDocumentsTab(legacy);
        await window.api.app.setShowMyDocumentsTab(legacy);
        forgetLegacyShowMyDocumentsTab();
    },
    saveShowMyDocumentsTab: async (show) => {
        await window.api.app.setShowMyDocumentsTab(show);
        get().setShowMyDocumentsTab(show);
    },
    setSermonFilter: (sermonFilter) => set({ sermonFilter }),
    setSermonSearchQuery: (sermonSearchQuery) => set({ sermonSearchQuery }),
    setSermonSelectedYear: (sermonSelectedYear) => set({ sermonSelectedYear }),
    setSermonAlphabet: (sermonAlphabet) => set({ sermonAlphabet }),
}));
