import { createStore } from './create-store';

export const SIDEBAR_PANEL_TABS = {
    sermons: 0,
    bible: 1,
    books: 2,
} as const;

export type SidebarPanelTab = (typeof SIDEBAR_PANEL_TABS)[keyof typeof SIDEBAR_PANEL_TABS];
export type SermonFilterMode = 'search' | 'years' | 'alphabet';

const ALPHA_FIRST = 'A';

interface SidebarDocumentsState {
    panelTab: SidebarPanelTab;
    sermonFilter: SermonFilterMode;
    sermonSearchQuery: string;
    sermonSelectedYear: string | null;
    sermonAlphabet: string;

    setPanelTab(i: SidebarPanelTab): void;
    setSermonFilter(m: SermonFilterMode): void;
    setSermonSearchQuery(q: string): void;
    setSermonSelectedYear(y: string | null): void;
    setSermonAlphabet(a: string): void;
}

export const useSidebarDocumentsStore = createStore<SidebarDocumentsState>((set) => ({
    panelTab: SIDEBAR_PANEL_TABS.sermons,
    sermonFilter: 'search',
    sermonSearchQuery: '',
    sermonSelectedYear: null,
    sermonAlphabet: ALPHA_FIRST,

    setPanelTab: (panelTab) => set({ panelTab }),
    setSermonFilter: (sermonFilter) => set({ sermonFilter }),
    setSermonSearchQuery: (sermonSearchQuery) => set({ sermonSearchQuery }),
    setSermonSelectedYear: (sermonSelectedYear) => set({ sermonSelectedYear }),
    setSermonAlphabet: (sermonAlphabet) => set({ sermonAlphabet }),
}));
