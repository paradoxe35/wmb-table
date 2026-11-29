import { persist } from 'zustand/middleware';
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

interface SidebarDocumentsState {
    panelTab: SidebarPanelTab;
    showMyDocumentsTab: boolean;
    sermonFilter: SermonFilterMode;
    sermonSearchQuery: string;
    sermonSelectedYear: string | null;
    sermonAlphabet: string;

    setPanelTab(i: SidebarPanelTab): void;
    setShowMyDocumentsTab(show: boolean): void;
    setSermonFilter(m: SermonFilterMode): void;
    setSermonSearchQuery(q: string): void;
    setSermonSelectedYear(y: string | null): void;
    setSermonAlphabet(a: string): void;
}

export const useSidebarDocumentsStore = createStore<SidebarDocumentsState>()(
    persist(
        (set) => ({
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
            setSermonFilter: (sermonFilter) => set({ sermonFilter }),
            setSermonSearchQuery: (sermonSearchQuery) => set({ sermonSearchQuery }),
            setSermonSelectedYear: (sermonSelectedYear) => set({ sermonSelectedYear }),
            setSermonAlphabet: (sermonAlphabet) => set({ sermonAlphabet }),
        }),
        {
            name: 'wmb-sidebar-documents',
            partialize: (state) => ({ showMyDocumentsTab: state.showMyDocumentsTab }),
        },
    ),
);
