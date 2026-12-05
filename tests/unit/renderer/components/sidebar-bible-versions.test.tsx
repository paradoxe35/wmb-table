// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '@renderer/i18n';
import i18n from '@renderer/i18n';
import type { BibleVersionInfo } from '@shared/types';
import en from '@shared/i18n/locales/en';
import es from '@shared/i18n/locales/es';
import pt from '@shared/i18n/locales/pt';
import sw from '@shared/i18n/locales/sw';
import { useAppStore } from '@renderer/stores/app.store';
import { useBibleStore } from '@renderer/stores/bible.store';
import SidebarBibleBrowser from '@renderer/components/layout/sidebar-bible-browser';

const LSG: BibleVersionInfo = {
    langCode: 'fr',
    abbreviation: 'LSG',
    name: 'Louis Segond 1910',
    available: true,
};
const DARBY: BibleVersionInfo = {
    langCode: 'fr',
    abbreviation: 'DARBY',
    name: 'Darby',
    available: false,
};
const MARTIN: BibleVersionInfo = {
    langCode: 'fr',
    abbreviation: 'MARTIN',
    name: 'Martin 1744',
    available: false,
};
const KJV: BibleVersionInfo = {
    langCode: 'en',
    abbreviation: 'KJV',
    name: 'King James Version',
    available: true,
};

const OTHER_VERSIONS = "Télécharger d'autres versions";

let bibleApi: {
    getIndexes: ReturnType<typeof vi.fn>;
    downloadVersion: ReturnType<typeof vi.fn>;
    switchVersion: ReturnType<typeof vi.fn>;
    getActiveVersion: ReturnType<typeof vi.fn>;
    getVersions: ReturnType<typeof vi.fn>;
};

function setLibrary(
    active: BibleVersionInfo | null,
    versions: BibleVersionInfo[],
    indexCurrent = true,
): void {
    useAppStore.setState({ contentLanguage: 'fr', activeBibleVersion: active });
    useBibleStore.setState({
        versions,
        indexCurrent,
        indexLoading: false,
        indexRefreshRequest: 0,
        downloadProgress: {},
    });
}

function finishDownload(abbreviation: string): void {
    act(() => {
        useBibleStore.getState().clearDownload(abbreviation);
        useBibleStore.setState((state) => ({
            versions: state.versions.map((version) =>
                version.abbreviation === abbreviation ? { ...version, available: true } : version,
            ),
        }));
    });
}

function modal(): HTMLElement {
    return screen.getByRole('dialog');
}

function rowOf(name: string): HTMLElement {
    const row = within(modal()).getByText(name).closest<HTMLElement>('.bible-versions-modal__row');
    if (!row) throw new Error(`no row for ${name}`);
    return row;
}

async function openVersionsModal(): Promise<void> {
    fireEvent.click(await screen.findByText(OTHER_VERSIONS));
    await screen.findByText('Versions bibliques');
}

beforeEach(() => {
    bibleApi = {
        getIndexes: vi.fn(async () => ({
            Genèse: { book: '01O', testament: 'O', chapters: '1,2' },
        })),
        downloadVersion: vi.fn(() => new Promise(() => undefined)),
        switchVersion: vi.fn(async () => undefined),
        getActiveVersion: vi.fn(async () => ({ ...DARBY, available: true })),
        getVersions: vi.fn(async () => useBibleStore.getState().versions),
    };
    (window as unknown as { api: unknown }).api = { bible: bibleApi };
    useAppStore.setState({ mainView: 'document', optionView: 'search' });
});

afterEach(async () => {
    cleanup();
    await i18n.changeLanguage('fr');
});

describe('the Bible tab version buttons', () => {
    it('offers the other versions when the active Bible is in the library language', async () => {
        setLibrary(LSG, [LSG, DARBY, MARTIN]);
        render(<SidebarBibleBrowser />);
        await screen.findByText(OTHER_VERSIONS);
        expect(screen.queryByText(DARBY.name)).toBeNull();
    });

    it('hides the button when every version is installed', async () => {
        setLibrary(LSG, [LSG, { ...DARBY, available: true }]);
        render(<SidebarBibleBrowser />);
        await screen.findByText('Genèse');
        expect(screen.queryByText(OTHER_VERSIONS)).toBeNull();
    });

    it('keeps the single suggested download when the active Bible is in another language', async () => {
        setLibrary(KJV, [DARBY, MARTIN]);
        render(<SidebarBibleBrowser />);
        fireEvent.click(await screen.findByText(DARBY.name));
        expect(screen.queryByText(OTHER_VERSIONS)).toBeNull();
        expect(screen.queryByText(MARTIN.name)).toBeNull();
        expect(bibleApi.downloadVersion).toHaveBeenCalledWith('DARBY');
    });

    it('offers the English other versions when English stands in for the library language', async () => {
        setLibrary(KJV, [KJV, { ...DARBY, langCode: 'en', name: 'World English Bible' }]);
        render(<SidebarBibleBrowser />);
        await screen.findByText(OTHER_VERSIONS);
        expect(screen.queryByText('World English Bible')).toBeNull();
    });
});

describe('the Bible tab without a downloaded Bible', () => {
    const MISSING_LSG = { ...LSG, available: false };

    beforeEach(() => {
        bibleApi.getIndexes.mockResolvedValue({});
    });

    it('suggests the first version of the library language and asks to download one', async () => {
        setLibrary(null, [MISSING_LSG, DARBY, MARTIN]);
        render(<SidebarBibleBrowser />);
        await screen.findByText('Téléchargez une version de la Bible pour cette langue.');
        expect(screen.queryByText(DARBY.name)).toBeNull();
        expect(screen.queryByText(OTHER_VERSIONS)).toBeNull();

        fireEvent.click(screen.getByText(MISSING_LSG.name));

        expect(bibleApi.downloadVersion).toHaveBeenCalledWith('LSG');
        expect(useBibleStore.getState().downloadProgress).toEqual({ LSG: 0 });
    });

    it('shows the download progress on the suggested version', async () => {
        setLibrary(null, [MISSING_LSG, DARBY]);
        useBibleStore.getState().startDownload('LSG');
        useBibleStore.getState().updateDownload('LSG', 35);
        render(<SidebarBibleBrowser />);
        const button = (await screen.findByText(MISSING_LSG.name)).closest('button');
        expect(button?.disabled).toBe(true);
        expect(button?.querySelector('.ant-progress')).toBeTruthy();
    });

    it('proposes King James when the library language has no Bible', async () => {
        setLibrary(null, [{ ...KJV, available: false }]);
        render(<SidebarBibleBrowser />);
        await screen.findByText('Téléchargez une version de la Bible pour cette langue.');
        fireEvent.click(screen.getByText(KJV.name));

        expect(bibleApi.downloadVersion).toHaveBeenCalledWith('KJV');
    });

    it('offers no download from an index cached by an older release, which may be wrong', async () => {
        setLibrary(null, [DARBY, MARTIN], false);
        render(<SidebarBibleBrowser />);
        await screen.findByText(
            'La liste des Bibles se charge dès que vous êtes connecté à internet.',
        );
        expect(screen.queryByText(DARBY.name)).toBeNull();
    });

    it('shows nothing while the first index is being fetched', async () => {
        setLibrary(null, [], false);
        useBibleStore.setState({ indexLoading: true });
        render(<SidebarBibleBrowser />);
        await waitFor(() => expect(bibleApi.getIndexes).toHaveBeenCalled());
        await act(async () => {});

        expect(
            screen.queryByText(
                'La liste des Bibles se charge dès que vous êtes connecté à internet.',
            ),
        ).toBeNull();
        act(() => useBibleStore.setState({ indexLoading: false }));
        await screen.findByText(
            'La liste des Bibles se charge dès que vous êtes connecté à internet.',
        );
    });

    it('asks once for the index when it has none to trust', async () => {
        setLibrary(null, [], false);
        render(<SidebarBibleBrowser />);
        await screen.findByText(
            'La liste des Bibles se charge dès que vous êtes connecté à internet.',
        );

        expect(useBibleStore.getState().indexRefreshRequest).toBe(1);
    });

    it('does not ask for the index when it can be trusted', async () => {
        setLibrary(null, [MISSING_LSG, DARBY]);
        render(<SidebarBibleBrowser />);
        await screen.findByText('Téléchargez une version de la Bible pour cette langue.');

        expect(useBibleStore.getState().indexRefreshRequest).toBe(0);
    });

    it('says the list loads once online when the index is unavailable', async () => {
        setLibrary(null, [], false);
        render(<SidebarBibleBrowser />);
        await screen.findByText(
            'La liste des Bibles se charge dès que vous êtes connecté à internet.',
        );
        expect(screen.queryByRole('button')).toBeNull();
    });

    it('still offers the other versions after the first download', async () => {
        setLibrary(null, [MISSING_LSG, DARBY, MARTIN]);
        render(<SidebarBibleBrowser />);
        fireEvent.click(await screen.findByText(MISSING_LSG.name));

        bibleApi.getIndexes.mockResolvedValue({
            Genèse: { book: '01O', testament: 'O', chapters: '1,2' },
        });
        finishDownload('LSG');
        act(() => useAppStore.setState({ activeBibleVersion: LSG }));

        await screen.findByText('Genèse');
        await openVersionsModal();
        const names = [...modal().querySelectorAll('.bible-versions-modal__row')].map(
            (row) => row.textContent,
        );
        expect(names).toEqual(['DarbyTélécharger', 'Martin 1744Télécharger']);
    });
});

describe('the Bible versions modal', () => {
    it('opens from the right column instead of a left-menu page', async () => {
        setLibrary(LSG, [LSG, DARBY, MARTIN]);
        render(<SidebarBibleBrowser />);
        await openVersionsModal();
        expect(useAppStore.getState().mainView).toBe('document');
        const names = [...modal().querySelectorAll('.bible-versions-modal__row')].map(
            (row) => row.textContent,
        );
        expect(names).toEqual(['DarbyTélécharger', 'Martin 1744Télécharger']);
    });

    it('downloads a version with its own progress, and keeps going after the modal is closed', async () => {
        setLibrary(LSG, [LSG, DARBY, MARTIN]);
        render(<SidebarBibleBrowser />);
        await openVersionsModal();
        fireEvent.click(within(rowOf(DARBY.name)).getByRole('button'));
        expect(bibleApi.downloadVersion).toHaveBeenCalledWith('DARBY');
        act(() => useBibleStore.getState().updateDownload('DARBY', 42));
        expect(
            within(rowOf(DARBY.name)).getByRole('progressbar', { name: 'Téléchargement de Darby' }),
        ).toBeTruthy();
        expect(within(rowOf(MARTIN.name)).getByText('Télécharger')).toBeTruthy();

        fireEvent.click(within(modal()).getByRole('button', { name: /close|fermer/i }));
        cleanup();
        act(() => useBibleStore.getState().updateDownload('DARBY', 60));
        expect(useBibleStore.getState().downloadProgress).toEqual({ DARBY: 60 });

        render(<SidebarBibleBrowser />);
        await openVersionsModal();
        expect(
            within(rowOf(DARBY.name)).getByRole('progressbar').getAttribute('aria-valuenow'),
        ).toBe('60');
        expect(bibleApi.downloadVersion).toHaveBeenCalledTimes(1);
    });

    it('lets the reader switch to a finished download instead of switching on its own', async () => {
        setLibrary(LSG, [LSG, DARBY, MARTIN]);
        render(<SidebarBibleBrowser />);
        await openVersionsModal();
        fireEvent.click(within(rowOf(DARBY.name)).getByRole('button'));
        finishDownload('DARBY');

        const use = within(rowOf(DARBY.name)).getByRole('button', {
            name: 'Utiliser cette version',
        });
        expect(useAppStore.getState().activeBibleVersion?.abbreviation).toBe('LSG');
        expect(bibleApi.switchVersion).not.toHaveBeenCalled();

        fireEvent.click(use);
        await waitFor(() => expect(within(rowOf(DARBY.name)).getByText('Actif')).toBeTruthy());
        expect(bibleApi.switchVersion).toHaveBeenCalledWith('DARBY');
        expect(useAppStore.getState().activeBibleVersion?.abbreviation).toBe('DARBY');
    });

    it('says so when the last version is installed, and the right column drops the button', async () => {
        setLibrary(LSG, [LSG, DARBY]);
        render(<SidebarBibleBrowser />);
        await openVersionsModal();
        expect(
            screen.queryByText('Toutes les versions bibliques de cette langue sont installées.'),
        ).toBeNull();
        fireEvent.click(within(rowOf(DARBY.name)).getByRole('button'));
        finishDownload('DARBY');

        expect(
            within(modal()).getByText(
                'Toutes les versions bibliques de cette langue sont installées.',
            ),
        ).toBeTruthy();
        expect(within(rowOf(DARBY.name)).getByText('Utiliser cette version')).toBeTruthy();
        expect(screen.queryByText(OTHER_VERSIONS)).toBeNull();
    });

    it('shows a failed download as downloadable again', async () => {
        setLibrary(LSG, [LSG, DARBY]);
        render(<SidebarBibleBrowser />);
        await openVersionsModal();
        fireEvent.click(within(rowOf(DARBY.name)).getByRole('button'));
        act(() => useBibleStore.getState().clearDownload('DARBY'));
        expect(within(rowOf(DARBY.name)).getByText('Télécharger')).toBeTruthy();
    });

    it('speaks the interface language', async () => {
        await i18n.changeLanguage('en');
        setLibrary(LSG, [LSG, DARBY]);
        render(<SidebarBibleBrowser />);
        fireEvent.click(await screen.findByText('Download other versions'));
        await screen.findByText('Bible versions');
        expect(within(rowOf(DARBY.name)).getByText('Download')).toBeTruthy();
    });

    it.each([
        ['en', en],
        ['es', es],
        ['pt', pt],
        ['sw', sw],
    ])('is translated in %s', (_name, locale) => {
        const keys = [
            'Versions bibliques',
            'Utiliser cette version',
            'Toutes les versions bibliques de cette langue sont installées.',
            'Télécharger',
            'Actif',
            'Téléchargement de {{name}}',
            'Téléchargez une version de la Bible pour cette langue.',
            'La liste des Bibles se charge dès que vous êtes connecté à internet.',
        ];
        expect(keys.filter((key) => !(locale as Record<string, string>)[key])).toEqual([]);
    });
});
