// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { UpdaterNotification } from '@shared/types';
import { useUpdateStatus } from '@renderer/views/options/settings/use-update-status';
import { useAppUpdateStore } from '@renderer/stores/app-update.store';

interface Deferred {
    resolve(info: UpdaterNotification): void;
    reject(error: Error): void;
}

let calls: Deferred[];

function deferredCall(): Promise<UpdaterNotification> {
    return new Promise((resolve, reject) => calls.push({ resolve, reject }));
}

beforeEach(() => {
    calls = [];
    useAppUpdateStore.setState({ info: { type: 'noUpdate' } });
    Object.assign(window, {
        api: {
            app: {
                checkForUpdates: vi.fn(deferredCall),
                startDownloadUpdate: vi.fn(deferredCall),
                cancelDownloadUpdate: vi.fn(deferredCall),
                quitAndInstallUpdate: vi.fn(),
                openExternal: vi.fn(),
            },
        },
    });
});

afterEach(() => {
    useAppUpdateStore.setState({ info: undefined });
});

describe('useUpdateStatus pending state', () => {
    it('stays busy while the updater reports checking, and clears on the next status', () => {
        const { result } = renderHook(() => useUpdateStatus());
        act(() => result.current.check());
        expect(result.current.busy).toBe(true);

        act(() => useAppUpdateStore.getState().setInfo({ type: 'checking' }));
        expect(result.current.busy).toBe(true);
        expect(result.current.checking).toBe(true);

        act(() => useAppUpdateStore.getState().setInfo({ type: 'hasUpdate' }));
        expect(result.current.busy).toBe(false);
        expect(result.current.checking).toBe(false);
    });

    it('clears when the call resolves, and shares the result with the store', async () => {
        const { result } = renderHook(() => useUpdateStatus());
        act(() => result.current.download());
        expect(result.current.isDownloading).toBe(true);

        await act(async () => calls[0].resolve({ type: 'downloaded' }));
        expect(result.current.busy).toBe(false);
        expect(useAppUpdateStore.getState().info?.type).toBe('downloaded');
    });

    it('clears when the call fails, keeping the last status', async () => {
        const { result } = renderHook(() => useUpdateStatus());
        act(() => result.current.check());

        await act(async () => calls[0].reject(new Error('offline')));
        expect(result.current.busy).toBe(false);
        expect(result.current.info?.type).toBe('noUpdate');
    });

    it('retries what the user last asked for', () => {
        const { result } = renderHook(() => useUpdateStatus());
        act(() => result.current.download());
        act(() => result.current.retry());
        expect(window.api.app.startDownloadUpdate).toHaveBeenCalledTimes(2);
        expect(window.api.app.checkForUpdates).not.toHaveBeenCalled();
    });
});
