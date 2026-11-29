// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '@renderer/i18n';
import i18n from '@renderer/i18n';
import { useAppStore } from '@renderer/stores/app.store';
import {
    SIDEBAR_PANEL_TABS,
    useSidebarDocumentsStore,
} from '@renderer/stores/sidebar-documents.store';

vi.mock('@renderer/components/layout/sidebar-books', () => ({
    default: () => <div>books panel</div>,
}));
vi.mock('@renderer/components/layout/sidebar-my-documents', () => ({
    default: () => <div>my documents panel</div>,
}));
vi.mock('@renderer/components/layout/sidebar-bible-browser', () => ({
    default: () => <div>bible panel</div>,
}));

const { default: SidebarDocuments } = await import('@renderer/components/layout/sidebar-documents');
const { default: DocumentViewTab } =
    await import('@renderer/views/options/settings/document-view-tab');

let setShowMyDocumentsTab: ReturnType<typeof vi.fn>;

const tabNames = () =>
    [...document.querySelectorAll('.panel__group .tab')].map((tab) => tab.textContent);

beforeEach(() => {
    setShowMyDocumentsTab = vi.fn(async () => undefined);
    (window as unknown as { api: unknown }).api = {
        app: { setRememberReadingPosition: vi.fn(), setMaxTabs: vi.fn(), setShowMyDocumentsTab },
    };
    useAppStore.setState({ sidebarHidden: false, contentLanguage: 'fr' });
    useSidebarDocumentsStore.setState({
        panelTab: SIDEBAR_PANEL_TABS.sermons,
        showMyDocumentsTab: false,
    });
});

afterEach(async () => {
    cleanup();
    localStorage.clear();
    await i18n.changeLanguage('fr');
});

describe('document sidebar tabs', () => {
    it('shows Livres as the third tab and hides "Mes documents" by default', () => {
        useSidebarDocumentsStore.setState({ panelTab: SIDEBAR_PANEL_TABS.books });
        render(<SidebarDocuments />);
        expect(tabNames()).toEqual(['Prédications', 'Bible', 'Livres']);
        screen.getByText('books panel');
    });

    it('names the tab in the interface language', async () => {
        await i18n.changeLanguage('en');
        render(<SidebarDocuments />);
        expect(tabNames()).toEqual(['Sermons', 'Bible', 'Books']);
        await act(() => i18n.changeLanguage('sw'));
        expect(tabNames()[2]).toBe('Vitabu');
    });

    it('adds "Mes documents" as a fourth tab when the setting is on', () => {
        useSidebarDocumentsStore.setState({ showMyDocumentsTab: true });
        render(<SidebarDocuments />);
        expect(tabNames()).toEqual(['Prédications', 'Bible', 'Livres', 'Mes documents']);
        fireEvent.click(screen.getByText('Mes documents'));
        screen.getByText('my documents panel');
    });

    it('falls back to the sermons when the remembered fourth tab is hidden', () => {
        useSidebarDocumentsStore.setState({ panelTab: SIDEBAR_PANEL_TABS.myDocuments });
        render(<SidebarDocuments />);
        expect(document.querySelector('.panel__group .tab.active')?.textContent).toBe(
            'Prédications',
        );
        expect(screen.queryByText('my documents panel')).toBeNull();
    });
});

describe('the display setting', () => {
    it('turns the fourth tab on and off from the document view settings', async () => {
        render(
            <>
                <DocumentViewTab />
                <SidebarDocuments />
            </>,
        );
        const toggle = screen.getByRole('switch', {
            name: 'Afficher « Mes documents » dans la barre latérale',
        });
        expect(toggle.getAttribute('aria-checked')).toBe('false');

        fireEvent.click(toggle);
        await waitFor(() => expect(toggle.getAttribute('aria-checked')).toBe('true'));
        expect(tabNames()).toHaveLength(4);
        expect(setShowMyDocumentsTab).toHaveBeenLastCalledWith(true);
        expect(localStorage.getItem('wmb-sidebar-documents')).toBeNull();
        await waitFor(() => expect(toggle.classList.contains('ant-switch-loading')).toBe(false));

        fireEvent.click(toggle);
        await waitFor(() => expect(tabNames()).toHaveLength(3));
        expect(setShowMyDocumentsTab).toHaveBeenLastCalledWith(false);
    });

    it('keeps the setting as it was when it cannot be saved', async () => {
        setShowMyDocumentsTab.mockRejectedValueOnce(new Error('db locked'));
        render(
            <>
                <DocumentViewTab />
                <SidebarDocuments />
            </>,
        );
        const toggle = screen.getByRole('switch', {
            name: 'Afficher « Mes documents » dans la barre latérale',
        });
        fireEvent.click(toggle);
        await waitFor(() => expect(setShowMyDocumentsTab).toHaveBeenCalledWith(true));
        await waitFor(() => expect(toggle.classList.contains('ant-switch-loading')).toBe(false));
        expect(toggle.getAttribute('aria-checked')).toBe('false');
        expect(tabNames()).toHaveLength(3);
    });
});
