// @vitest-environment jsdom
import { act, cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { InstalledLanguage } from '@shared/types';
import { useInstalledLanguagesStore } from '@renderer/stores/installed-languages.store';
import { useAppUpdateStore } from '@renderer/stores/app-update.store';

const appState = { mainView: 'document', optionView: 'history', showOptions: vi.fn() };

vi.mock('@renderer/stores', () => ({
    useAppStore: (selector: (state: typeof appState) => unknown) => selector(appState),
}));

vi.mock('@renderer/components/audio-document-player-indicator', () => ({
    default: () => null,
}));

const { default: SidebarMenu } = await import('@renderer/components/layout/sidebar-menu');
const { default: InstalledLanguagesListener } =
    await import('@renderer/components/installed-languages-listener');
const { LANGUAGE_EVENT } = await import('@renderer/utils/events');

const french = (updateAvailable: boolean): InstalledLanguage => ({
    code: 'fr',
    language: 'Français',
    enLanguage: 'French',
    sermonsCount: 1,
    sizeOnDisk: 1,
    updateAvailable,
});

const settingsDot = () =>
    document.querySelector<HTMLElement>(
        '[data-menu-id$="-settings"] .ant-badge-dot[data-show="true"]',
    );

beforeEach(() => {
    Object.assign(window, { api: { on: { switchOnOptions: vi.fn(() => () => undefined) } } });
    useInstalledLanguagesStore.setState({ installedLanguages: [french(false)] });
    useAppUpdateStore.setState({ info: { type: 'noUpdate' } });
});

afterEach(() => {
    cleanup();
    useInstalledLanguagesStore.setState({ installedLanguages: [] });
    useAppUpdateStore.setState({ info: undefined });
});

describe('sidebar Settings dot', () => {
    it.each([true, false])(
        'shows no dot when nothing needs the user (collapsed: %s)',
        (collapsed) => {
            render(<SidebarMenu collapsed={collapsed} />);
            expect(settingsDot()).toBeNull();
        },
    );

    it('shows a dot in the primary colour, not the error red, for a library update', () => {
        useInstalledLanguagesStore.setState({ installedLanguages: [french(true)] });
        render(<SidebarMenu collapsed={false} />);
        expect(settingsDot()?.style.background).toBe('var(--ant-color-primary)');
    });

    it('shows the dot for an app update and drops it once the update is installed', () => {
        useAppUpdateStore.setState({ info: { type: 'downloaded' } });
        render(<SidebarMenu collapsed />);
        expect(settingsDot()).not.toBeNull();

        act(() => useAppUpdateStore.setState({ info: { type: 'none' } }));
        expect(settingsDot()).toBeNull();
    });

    it('drops the dot when a catalog refresh brings the languages back without updates', async () => {
        const getInstalled = vi
            .fn()
            .mockResolvedValueOnce([french(true)])
            .mockResolvedValue([french(false)]);
        Object.assign(window.api, { languages: { getInstalled } });
        render(
            <>
                <InstalledLanguagesListener />
                <SidebarMenu collapsed />
            </>,
        );
        await waitFor(() => expect(settingsDot()).not.toBeNull());

        act(() => {
            window.dispatchEvent(new Event(LANGUAGE_EVENT.catalogChanged));
        });
        await waitFor(() => expect(settingsDot()).toBeNull());
        expect(getInstalled).toHaveBeenCalledTimes(2);
    });
});
