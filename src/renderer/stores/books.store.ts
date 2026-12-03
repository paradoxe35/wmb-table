import { getErrorMessage } from '@renderer/utils/functions';
import { createStore } from './create-store';

export type BookPackStatus =
    { state: 'downloading'; percentage: number } | { state: 'failed'; error: string };

interface BooksState {
    /** Book text packs being downloaded or whose last download failed, by language code. */
    packStatus: Record<string, BookPackStatus>;
    /** Goes up each time a pack is installed, so book lists and chapters load again. */
    installedRevision: number;

    installPack(languageCode: string): Promise<void>;
    setPackProgress(languageCode: string, percentage: number): void;
    markPackInstalled(languageCode: string): void;
    markPackFailed(languageCode: string, error: string): void;
}

function withoutLanguage(
    packStatus: Record<string, BookPackStatus>,
    languageCode: string,
): Record<string, BookPackStatus> {
    const next = { ...packStatus };
    delete next[languageCode];
    return next;
}

export const useBooksStore = createStore<BooksState>((set, get) => ({
    packStatus: {},
    installedRevision: 0,

    installPack: async (languageCode) => {
        if (get().packStatus[languageCode]?.state === 'downloading') return;
        set((state) => ({
            packStatus: {
                ...state.packStatus,
                [languageCode]: { state: 'downloading', percentage: 0 },
            },
        }));
        try {
            await window.api.books.installPack(languageCode);
            get().markPackInstalled(languageCode);
        } catch (error) {
            // The failure push event, when it came first, carries the cleaner message
            if (get().packStatus[languageCode]?.state !== 'failed') {
                get().markPackFailed(languageCode, getErrorMessage(error));
            }
        }
    },

    setPackProgress: (languageCode, percentage) =>
        set((state) =>
            state.packStatus[languageCode]?.state === 'failed'
                ? state
                : {
                      packStatus: {
                          ...state.packStatus,
                          [languageCode]: { state: 'downloading', percentage },
                      },
                  },
        ),

    markPackInstalled: (languageCode) =>
        set((state) =>
            state.packStatus[languageCode]?.state === 'downloading'
                ? {
                      packStatus: withoutLanguage(state.packStatus, languageCode),
                      installedRevision: state.installedRevision + 1,
                  }
                : state,
        ),

    markPackFailed: (languageCode, error) =>
        set((state) => ({
            packStatus: { ...state.packStatus, [languageCode]: { state: 'failed', error } },
        })),
}));

/** Follows the main process's download events, including downloads started by another view. */
export function subscribeToBookPackEvents(): () => void {
    const { setPackProgress, markPackInstalled, markPackFailed } = useBooksStore.getState();
    const unsubscribers = [
        window.api.on.bookPackDownloadProgress(({ languageCode, percentage }) =>
            setPackProgress(languageCode, percentage),
        ),
        window.api.on.bookPackInstalled(({ languageCode }) => markPackInstalled(languageCode)),
        window.api.on.bookPackInstallFailed(({ languageCode, error }) =>
            markPackFailed(languageCode, error),
        ),
    ];
    return () => unsubscribers.forEach((unsubscribe) => unsubscribe());
}
