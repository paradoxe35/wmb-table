import { useCallback, useEffect, useRef } from 'react';
import { message } from 'antd';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import type { BibleDownloadedEvent } from '@shared/types';
import { buildDownloadErrorMessage } from '@renderer/lib/download-feedback';
import { useAppStore } from '@renderer/stores';
import { useBibleStore } from '@renderer/stores/bible.store';

let remoteRefreshPromise: Promise<void> | null = null;

function refreshRemoteBibleIndex(): Promise<void> {
    if (!remoteRefreshPromise) {
        remoteRefreshPromise = window.api.bible
            .refreshIndex()
            .then(() => undefined)
            .catch(() => undefined)
            .finally(() => {
                remoteRefreshPromise = null;
            });
    }

    return remoteRefreshPromise;
}

function showDownloadFailedMessage(t: TFunction, abbreviation: string, error: unknown): void {
    message.open({
        type: 'error',
        key: `bible-download-failed:${abbreviation}`,
        content: buildDownloadErrorMessage(t, error, 'Le téléchargement a échoué.'),
    });
}

/**
 * Top-level Bible hook: version refresh and download IPC listeners.
 * Called once in App — not from each Bible selector.
 */
export function useBibleSetup(): void {
    const { t } = useTranslation();
    const contentLanguage = useAppStore((s) => s.contentLanguage);
    const setActiveBibleVersion = useAppStore((s) => s.setActiveBibleVersion);
    const setVersions = useBibleStore((s) => s.setVersions);
    const setIndexCurrent = useBibleStore((s) => s.setIndexCurrent);
    const setIndexLoading = useBibleStore((s) => s.setIndexLoading);
    const indexRefreshRequest = useBibleStore((s) => s.indexRefreshRequest);
    const updateDownload = useBibleStore((s) => s.updateDownload);
    const clearDownload = useBibleStore((s) => s.clearDownload);
    const requestIdRef = useRef(0);
    const activeRequestIdRef = useRef(0);
    const contentLanguageRef = useRef<string | null>(contentLanguage);
    contentLanguageRef.current = contentLanguage;

    const refresh = useCallback(
        async (expectedLanguage: string | null): Promise<void> => {
            const requestId = ++requestIdRef.current;
            if (!expectedLanguage) {
                if (
                    requestId === requestIdRef.current &&
                    contentLanguageRef.current === expectedLanguage
                ) {
                    setVersions([]);
                }
                return;
            }

            const [nextVersions, indexCurrent] = await Promise.all([
                window.api.bible.getVersions(),
                window.api.bible.isIndexCurrent(),
            ]);
            if (
                requestId !== requestIdRef.current ||
                contentLanguageRef.current !== expectedLanguage
            ) {
                return;
            }
            setVersions(nextVersions);
            setIndexCurrent(indexCurrent);
        },
        [setIndexCurrent, setVersions],
    );

    // A slower answer must not undo a version set after it was asked for.
    const loadActiveVersion = useCallback(
        async (expectedLanguage: string | null): Promise<void> => {
            const requestId = ++activeRequestIdRef.current;
            const previous = useAppStore.getState().activeBibleVersion;
            const nextActiveVersion = await window.api.bible.getActiveVersion();
            if (
                requestId !== activeRequestIdRef.current ||
                contentLanguageRef.current !== expectedLanguage ||
                useAppStore.getState().activeBibleVersion !== previous
            ) {
                return;
            }
            setActiveBibleVersion(nextActiveVersion);
        },
        [setActiveBibleVersion],
    );

    const syncWithRemoteIndex = useCallback(
        async (expectedLanguage: string): Promise<void> => {
            setIndexLoading(true);
            try {
                await refreshRemoteBibleIndex();
                await Promise.all([loadActiveVersion(expectedLanguage), refresh(expectedLanguage)]);
            } finally {
                setIndexLoading(false);
            }
        },
        [loadActiveVersion, refresh, setIndexLoading],
    );

    useEffect(() => {
        const expectedLanguage = contentLanguage;
        if (!expectedLanguage) {
            setVersions([]);
            return;
        }

        void refresh(expectedLanguage);
        void syncWithRemoteIndex(expectedLanguage);
    }, [contentLanguage, refresh, setVersions, syncWithRemoteIndex]);

    useEffect(() => {
        if (indexRefreshRequest > 0 && contentLanguageRef.current) {
            void syncWithRemoteIndex(contentLanguageRef.current);
        }
    }, [indexRefreshRequest, syncWithRemoteIndex]);

    useEffect(() => {
        const onOnline = () => {
            if (contentLanguageRef.current) {
                void syncWithRemoteIndex(contentLanguageRef.current);
            }
        };
        window.addEventListener('online', onOnline);
        return () => window.removeEventListener('online', onOnline);
    }, [syncWithRemoteIndex]);

    useEffect(() => {
        const unsubscribeProgress = window.api.on.bibleDownloadProgress((progress) => {
            updateDownload(progress.abbreviation, progress.percentage);
        });
        const unsubscribeDownloaded = window.api.on.bibleDownloaded(
            async ({ abbreviation }: BibleDownloadedEvent) => {
                clearDownload(abbreviation);
                const expectedLanguage = contentLanguageRef.current;
                await Promise.all([loadActiveVersion(expectedLanguage), refresh(expectedLanguage)]);
            },
        );
        const unsubscribeFailed = window.api.on.bibleDownloadFailed(({ abbreviation, error }) => {
            clearDownload(abbreviation);
            showDownloadFailedMessage(t, abbreviation, error);
        });

        return () => {
            unsubscribeProgress();
            unsubscribeDownloaded();
            unsubscribeFailed();
        };
    }, [clearDownload, loadActiveVersion, refresh, t, updateDownload]);
}

/** A screen that offers a Bible download asks once for the index when it has none to trust. */
export function useBibleIndexRefreshOnMount(): void {
    useEffect(() => {
        const { indexCurrent, requestIndexRefresh } = useBibleStore.getState();
        if (!indexCurrent) requestIndexRefresh();
    }, []);
}
