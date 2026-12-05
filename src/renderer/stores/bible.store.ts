import type { BibleVersionInfo } from '@shared/types';
import {
    clearDownloadProgress,
    startDownloadProgress,
    updateDownloadProgress,
} from '@renderer/lib/download-feedback';
import { createStore } from './create-store';

interface BibleState {
    versions: BibleVersionInfo[];
    /** False while no index was fetched, or only the one an older release cached. */
    indexCurrent: boolean;
    indexLoading: boolean;
    /** Bumped by a screen that needs the index; useBibleSetup fetches it again. */
    indexRefreshRequest: number;
    downloadProgress: Record<string, number>;
    setVersions(versions: BibleVersionInfo[]): void;
    setIndexCurrent(indexCurrent: boolean): void;
    setIndexLoading(indexLoading: boolean): void;
    requestIndexRefresh(): void;
    startDownload(abbreviation: string): void;
    updateDownload(abbreviation: string, percentage: number): void;
    clearDownload(abbreviation: string): void;
}

export const useBibleStore = createStore<BibleState>((set) => ({
    versions: [],
    indexCurrent: false,
    indexLoading: false,
    indexRefreshRequest: 0,
    downloadProgress: {},
    setVersions: (versions) => set({ versions }),
    setIndexCurrent: (indexCurrent) => set({ indexCurrent }),
    setIndexLoading: (indexLoading) => set({ indexLoading }),
    requestIndexRefresh: () =>
        set((state) => ({ indexRefreshRequest: state.indexRefreshRequest + 1 })),
    startDownload: (abbreviation) =>
        set((state) => ({
            downloadProgress: startDownloadProgress(state.downloadProgress, abbreviation),
        })),
    updateDownload: (abbreviation, percentage) =>
        set((state) => ({
            downloadProgress: updateDownloadProgress(
                state.downloadProgress,
                abbreviation,
                percentage,
            ),
        })),
    clearDownload: (abbreviation) =>
        set((state) => ({
            downloadProgress: clearDownloadProgress(state.downloadProgress, abbreviation),
        })),
}));
