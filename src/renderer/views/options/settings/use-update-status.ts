import { useCallback, useEffect, useRef, useState } from 'react';
import type { UpdaterNotification } from '@shared/types';
import { useAppStore } from '@renderer/stores';
import { useAppUpdateStore } from '@renderer/stores/app-update.store';
import { buildDownloadPageLink } from '@shared/constants';

type UserAction = 'check' | 'download';

export interface UpdateStatus {
    info: UpdaterNotification | undefined;
    /** True while a check is in flight, from either side of the IPC boundary */
    checking: boolean;
    isDownloading: boolean;
    busy: boolean;
    /** What the user last asked for, so a retry repeats that rather than guessing */
    lastAction: UserAction;
    check: () => void;
    download: () => void;
    cancel: () => void;
    install: () => void;
    openDownloadPage: () => void;
    retry: () => void;
}

export function useUpdateStatus(): UpdateStatus {
    const info = useAppUpdateStore((s) => s.info);
    const setInfo = useAppUpdateStore((s) => s.setInfo);
    const [pending, setPending] = useState<UserAction | null>(null);
    const lastActionRef = useRef<UserAction>('check');
    const mountedRef = useRef(true);

    useEffect(() => {
        mountedRef.current = true;
        return () => {
            mountedRef.current = false;
        };
    }, []);

    const run = useCallback(
        (action: UserAction, call: () => Promise<UpdaterNotification>) => {
            lastActionRef.current = action;
            setPending(action);
            call().then(
                (next) => {
                    setInfo(next);
                    if (mountedRef.current) setPending(null);
                },
                () => {
                    if (mountedRef.current) setPending(null);
                },
            );
        },
        [setInfo],
    );

    useEffect(() => {
        // 'checking' is transient; anything else means the action resolved
        if (info && info.type !== 'checking') setPending(null);
    }, [info]);

    const check = useCallback(() => run('check', window.api.app.checkForUpdates), [run]);
    const download = useCallback(() => run('download', window.api.app.startDownloadUpdate), [run]);
    const cancel = useCallback(() => run('download', window.api.app.cancelDownloadUpdate), [run]);
    const install = useCallback(() => window.api.app.quitAndInstallUpdate(), []);
    const retry = useCallback(
        () => (lastActionRef.current === 'download' ? download() : check()),
        [check, download],
    );

    const contentLanguage = useAppStore((s) => s.contentLanguage);
    const openDownloadPage = useCallback(() => {
        window.api.app.openExternal(buildDownloadPageLink(contentLanguage));
    }, [contentLanguage]);

    const isDownloading = info?.type === 'downloading' || pending === 'download';

    return {
        info,
        checking: !isDownloading && (pending === 'check' || info?.type === 'checking'),
        isDownloading,
        busy: pending !== null,
        lastAction: lastActionRef.current,
        check,
        download,
        cancel,
        install,
        openDownloadPage,
        retry,
    };
}
