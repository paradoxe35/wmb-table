// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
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
vi.mock('@renderer/components/layout/sidebar-bible-browser', () => ({
    default: () => <div>bible panel</div>,
}));

const { default: SidebarDocuments } = await import('@renderer/components/layout/sidebar-documents');
const { default: DocumentViewTab } =
    await import('@renderer/views/options/settings/document-view-tab');

const tabNames = () =>
    [...document.querySelectorAll('.panel__group .tab')].map((tab) => tab.textContent);

beforeEach(() => {
    (window as unknown as { api: unknown }).api = {
        app: { setRememberReadingPosition: vi.fn(), setMaxTabs: vi.fn() },
    };
    useAppStore.setState({ sidebarHidden: false, contentLanguage: 'fr' });
    useSidebarDocumentsStore.setState({ panelTab: SIDEBAR_PANEL_TABS.sermons });
});

afterEach(async () => {
    cleanup();
    await i18n.changeLanguage('fr');
});

describe('document sidebar tabs', () => {
    it('always shows exactly Prédications, Bible and Livres', () => {
        render(<SidebarDocuments />);
        expect(tabNames()).toEqual(['Prédications', 'Bible', 'Livres']);
        expect(screen.queryByText('Mes documents')).toBeNull();
    });

    it('opens each panel from its tab', () => {
        render(<SidebarDocuments />);
        fireEvent.click(screen.getByText('Livres'));
        screen.getByText('books panel');
        expect(useSidebarDocumentsStore.getState().panelTab).toBe(SIDEBAR_PANEL_TABS.books);
        fireEvent.click(screen.getByText('Bible'));
        screen.getByText('bible panel');
    });

    it('names the tabs in the interface language', async () => {
        await i18n.changeLanguage('en');
        render(<SidebarDocuments />);
        expect(tabNames()).toEqual(['Sermons', 'Bible', 'Books']);
        await act(() => i18n.changeLanguage('sw'));
        expect(tabNames()[2]).toBe('Vitabu');
    });
});

describe('the document view settings', () => {
    it('offer no switch for a "Mes documents" sidebar tab', () => {
        render(<DocumentViewTab />);
        expect(screen.getAllByRole('switch')).toHaveLength(1);
        expect(screen.queryByText(/Mes documents/)).toBeNull();
    });
});
