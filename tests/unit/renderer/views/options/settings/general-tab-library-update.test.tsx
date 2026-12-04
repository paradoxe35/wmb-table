// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { InstalledLanguage, UpdateInfo } from '@shared/types';
import i18n from '@renderer/i18n';
import GeneralTab from '@renderer/views/options/settings/general-tab';
import { useInstalledLanguagesStore } from '@renderer/stores/installed-languages.store';
import { useAppUpdateStore } from '@renderer/stores/app-update.store';
import { LANGUAGE_EVENT } from '@renderer/utils/events';

const language = (code: string, updateAvailable: boolean): InstalledLanguage => ({
    code,
    language: code,
    enLanguage: code,
    sermonsCount: 1,
    sizeOnDisk: 1,
    updateAvailable,
});

const libraryLines = () => document.querySelectorAll('.general-tab__library-update');

beforeEach(async () => {
    await i18n.changeLanguage('en');
    Object.assign(window, {
        api: {
            app: { setUiLanguage: vi.fn(), openExternal: vi.fn(async () => undefined) },
            backup: { getStatus: vi.fn(async () => null) },
            on: { backupAccessStatus: vi.fn(() => () => undefined) },
        },
    });
    useAppUpdateStore.setState({ info: { type: 'noUpdate' } });
});

afterEach(() => {
    cleanup();
    useInstalledLanguagesStore.setState({ installedLanguages: [] });
    useAppUpdateStore.setState({ info: undefined });
});

describe('General tab library update line', () => {
    it('renders nothing when no installed language has an update', () => {
        useInstalledLanguagesStore.setState({
            installedLanguages: [language('fr', false), language('en', false)],
        });
        render(<GeneralTab />);
        expect(libraryLines()).toHaveLength(0);
        expect(screen.queryByText('Update available')).toBeNull();
    });

    it('shows one line, whatever the number of languages to update, that opens the Library', () => {
        useInstalledLanguagesStore.setState({
            installedLanguages: [language('fr', true), language('en', true)],
        });
        const openLibrary = vi.fn();
        window.addEventListener(LANGUAGE_EVENT.openLibrary, openLibrary);
        render(<GeneralTab />);

        expect(libraryLines()).toHaveLength(1);
        expect(libraryLines()[0].textContent).toContain('Update available');
        fireEvent.click(screen.getByRole('button', { name: 'Manage library' }));
        expect(openLibrary).toHaveBeenCalledOnce();
        window.removeEventListener(LANGUAGE_EVENT.openLibrary, openLibrary);
    });

    it('hides the line as soon as the updates are installed', () => {
        useInstalledLanguagesStore.setState({ installedLanguages: [language('fr', true)] });
        render(<GeneralTab />);
        expect(libraryLines()).toHaveLength(1);

        act(() =>
            useInstalledLanguagesStore.setState({ installedLanguages: [language('fr', false)] }),
        );
        expect(libraryLines()).toHaveLength(0);
    });

    it('shows the app update status from the shared updater store', () => {
        useAppUpdateStore.setState({
            info: { type: 'hasUpdate', updateInfo: { version: '9.9.9' } as UpdateInfo },
        });
        render(<GeneralTab />);
        expect(screen.getByText(/v9\.9\.9/)).toBeTruthy();
    });
});
