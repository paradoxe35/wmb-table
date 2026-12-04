import type { UpdaterNotification, UpdaterStatus } from '@shared/types';
import { createStore } from './create-store';

interface AppUpdateState {
    /** The main process's last updater status; undefined until it is read. */
    info: UpdaterNotification | undefined;
    setInfo(info: UpdaterNotification): void;
}

export const useAppUpdateStore = createStore<AppUpdateState>((set) => ({
    info: undefined,
    setInfo: (info) => set({ info }),
}));

const PENDING_UPDATE_STATUSES: ReadonlySet<UpdaterStatus> = new Set([
    'hasUpdate',
    'downloading',
    'downloaded',
]);

export function selectHasAppUpdate(state: AppUpdateState): boolean {
    return !!state.info && PENDING_UPDATE_STATUSES.has(state.info.type);
}

/** Mirrors the updater status the main process already tracks; it never starts a check. */
export function subscribeToAppUpdateStatus(): () => void {
    let subscribed = true;
    const { setInfo } = useAppUpdateStore.getState();
    window.api.app.getUpdateStatus().then((info) => {
        if (subscribed && !useAppUpdateStore.getState().info) setInfo(info);
    });
    const unsubscribe = window.api.on.notifyForNewUpdate(setInfo);
    return () => {
        subscribed = false;
        unsubscribe();
    };
}
