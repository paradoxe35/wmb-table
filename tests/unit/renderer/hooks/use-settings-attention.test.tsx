// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { InstalledLanguage, UpdaterNotification, UpdaterStatus } from '@shared/types';
import {
    needsSettingsAttention,
    useSettingsAttention,
} from '@renderer/hooks/use-settings-attention';
import {
    selectHasAppUpdate,
    subscribeToAppUpdateStatus,
    useAppUpdateStore,
} from '@renderer/stores/app-update.store';
import { useInstalledLanguagesStore } from '@renderer/stores/installed-languages.store';

const language = (code: string, updateAvailable: boolean): InstalledLanguage => ({
    code,
    language: code,
    enLanguage: code,
    sermonsCount: 1,
    sizeOnDisk: 1,
    updateAvailable,
});

function setSources({
    languageUpdate = false,
    appStatus = 'noUpdate',
}: { languageUpdate?: boolean; appStatus?: UpdaterStatus } = {}) {
    useInstalledLanguagesStore.setState({
        installedLanguages: [language('fr', languageUpdate), language('en', false)],
    });
    useAppUpdateStore.setState({ info: { type: appStatus } });
}

afterEach(() => {
    useInstalledLanguagesStore.setState({ installedLanguages: [] });
    useAppUpdateStore.setState({ info: undefined });
});

describe('settings attention', () => {
    it('asks for nothing when no source needs the user', () => {
        setSources();
        const { result } = renderHook(() => useSettingsAttention());
        expect(result.current).toEqual({ libraryUpdate: false, appUpdate: false });
        expect(needsSettingsAttention(result.current)).toBe(false);
    });

    it('asks for attention for a library language update alone', () => {
        setSources({ languageUpdate: true });
        const { result } = renderHook(() => useSettingsAttention());
        expect(result.current).toEqual({ libraryUpdate: true, appUpdate: false });
        expect(needsSettingsAttention(result.current)).toBe(true);
    });

    it('asks for attention for an app update alone', () => {
        setSources({ appStatus: 'hasUpdate' });
        const { result } = renderHook(() => useSettingsAttention());
        expect(result.current).toEqual({ libraryUpdate: false, appUpdate: true });
        expect(needsSettingsAttention(result.current)).toBe(true);
    });

    it('asks once when several sources need the user, and stops once they are handled', () => {
        setSources({ languageUpdate: true, appStatus: 'downloaded' });
        const { result } = renderHook(() => useSettingsAttention());
        expect(result.current).toEqual({ libraryUpdate: true, appUpdate: true });
        expect(needsSettingsAttention(result.current)).toBe(true);

        act(() => setSources());
        expect(needsSettingsAttention(result.current)).toBe(false);
    });

    it('asks for nothing before the updater status is known', () => {
        const { result } = renderHook(() => useSettingsAttention());
        expect(needsSettingsAttention(result.current)).toBe(false);
    });
});

describe('app update status', () => {
    it.each<[UpdaterStatus, boolean]>([
        ['none', false],
        ['checking', false],
        ['noUpdate', false],
        ['error', false],
        ['hasUpdate', true],
        ['downloading', true],
        ['downloaded', true],
    ])('%s counts as a pending update: %s', (type, pending) => {
        expect(selectHasAppUpdate({ info: { type }, setInfo: () => undefined })).toBe(pending);
    });

    it('mirrors the main process status without starting a check, and keeps a newer push', async () => {
        let push: (info: UpdaterNotification) => void = () => undefined;
        let resolveStatus: (info: UpdaterNotification) => void = () => undefined;
        const unsubscribePush = vi.fn();
        const api = {
            app: {
                getUpdateStatus: vi.fn(
                    () => new Promise<UpdaterNotification>((resolve) => (resolveStatus = resolve)),
                ),
                checkForUpdates: vi.fn(),
            },
            on: {
                notifyForNewUpdate: vi.fn((listener: (info: UpdaterNotification) => void) => {
                    push = listener;
                    return unsubscribePush;
                }),
            },
        };
        Object.assign(window, { api });

        const unsubscribe = subscribeToAppUpdateStatus();
        push({ type: 'hasUpdate' });
        resolveStatus({ type: 'checking' });
        await Promise.resolve();

        expect(useAppUpdateStore.getState().info?.type).toBe('hasUpdate');
        expect(api.app.checkForUpdates).not.toHaveBeenCalled();

        push({ type: 'noUpdate' });
        expect(useAppUpdateStore.getState().info?.type).toBe('noUpdate');

        unsubscribe();
        expect(unsubscribePush).toHaveBeenCalledOnce();
    });
});
