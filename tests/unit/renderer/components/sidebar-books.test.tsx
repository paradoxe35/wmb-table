// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '@renderer/i18n';
import type { BookSummary } from '@shared/books.types';
import { useAppStore } from '@renderer/stores/app.store';
import { useBooksStore } from '@renderer/stores/books.store';
import { useDocumentTabsStore } from '@renderer/stores/document-tabs.store';
import SidebarBooks from '@renderer/components/layout/sidebar-books';
import {
    CHURCH_AGES_CHAPTERS,
    CHURCH_AGES_FR,
    STONES_EN_FALLBACK,
} from '../../../helpers/renderer-books';

let books: BookSummary[];
let api: {
    getBooks: ReturnType<typeof vi.fn>;
    getChapters: ReturnType<typeof vi.fn>;
    installPack: ReturnType<typeof vi.fn>;
};

const notInstalled = (book: BookSummary): BookSummary => ({
    ...book,
    pack: { ...book.pack, installed: false },
});

function row(bookId: number): HTMLElement {
    const element = document.querySelector<HTMLElement>(`[data-book-id="${bookId}"]`);
    if (!element) throw new Error(`no row for book ${bookId}`);
    return element;
}

beforeEach(() => {
    books = [CHURCH_AGES_FR, STONES_EN_FALLBACK];
    api = {
        getBooks: vi.fn(async () => books),
        getChapters: vi.fn(async () => CHURCH_AGES_CHAPTERS),
        installPack: vi.fn(async () => undefined),
    };
    (window as unknown as { api: unknown }).api = { books: api };
    useAppStore.setState({ contentLanguage: 'fr', mainView: 'document', maxTabs: 10 });
    useBooksStore.setState({ packStatus: {}, installedRevision: 0 });
    useDocumentTabsStore.setState({ tabs: [] });
});

afterEach(() => {
    cleanup();
    vi.useRealTimers();
});

describe('SidebarBooks list', () => {
    it('lists the books in the order main returns them, for the library language', async () => {
        render(<SidebarBooks />);
        await screen.findByText(CHURCH_AGES_FR.title);
        const titles = [...document.querySelectorAll('.book-list-item__title')].map(
            (element) => element.textContent,
        );
        expect(titles).toEqual([CHURCH_AGES_FR.title, STONES_EN_FALLBACK.title]);
        expect(api.getBooks).toHaveBeenCalledWith('fr');
        expect(row(1).textContent).toContain('11 chapitres');
        expect(row(2).textContent).toContain('221 pierres');
    });

    it('marks a book shown in English because the library language has no text', async () => {
        render(<SidebarBooks />);
        await screen.findByText(STONES_EN_FALLBACK.title);
        expect(row(2).querySelector('.book-language-badge')?.textContent).toBe('EN');
        expect(row(1).querySelector('.book-language-badge')).toBeNull();
    });

    it('asks again when the library language changes', async () => {
        render(<SidebarBooks />);
        await screen.findByText(CHURCH_AGES_FR.title);
        act(() => useAppStore.setState({ contentLanguage: 'af' }));
        await waitFor(() => expect(api.getBooks).toHaveBeenLastCalledWith('af'));
    });

    it('shows an empty state when there are no books, and an error with a retry', async () => {
        books = [];
        const { unmount } = render(<SidebarBooks />);
        await screen.findByText('Aucun livre disponible');
        unmount();

        api.getBooks.mockRejectedValueOnce(new Error('db closed'));
        render(<SidebarBooks />);
        await screen.findByText('Impossible de charger les livres');
        books = [CHURCH_AGES_FR, STONES_EN_FALLBACK];
        fireEvent.click(await screen.findByRole('button', { name: /Réessayer/ }));
        await screen.findByText(CHURCH_AGES_FR.title);
    });
});

describe('SidebarBooks download', () => {
    beforeEach(() => {
        const frenchPack = notInstalled(CHURCH_AGES_FR).pack;
        books = [
            { ...CHURCH_AGES_FR, pack: frenchPack },
            { ...STONES_EN_FALLBACK, languageCode: 'fr', isFallback: false, pack: frenchPack },
        ];
    });

    it('offers only the text download, with its size, and never starts by itself', async () => {
        render(<SidebarBooks />);
        await screen.findByText(CHURCH_AGES_FR.title);
        const buttons = screen.getAllByRole('button', { name: /Texte seul · 11.7 Mo/ });
        expect(buttons).toHaveLength(2);
        expect(document.body.textContent).not.toMatch(/PDF/);
        expect(api.installPack).not.toHaveBeenCalled();
    });

    it('serves both books with one download and shows its progress on both', async () => {
        api.installPack.mockReturnValue(new Promise(() => undefined));
        render(<SidebarBooks />);
        await screen.findByText(CHURCH_AGES_FR.title);
        fireEvent.click(screen.getAllByRole('button', { name: /Texte seul/ })[0]);

        expect(api.installPack).toHaveBeenCalledTimes(1);
        expect(api.installPack).toHaveBeenCalledWith('fr');
        act(() => useBooksStore.getState().setPackProgress('fr', 40));
        expect(screen.getAllByRole('status')).toHaveLength(2);
        expect(row(1).textContent).toContain('40%');
        expect(screen.queryAllByRole('button', { name: /Texte seul/ })).toHaveLength(0);
    });

    it('shows a failure with a retry, and refreshes the list once installed', async () => {
        api.installPack.mockRejectedValueOnce(new Error('offline'));
        render(<SidebarBooks />);
        await screen.findByText(CHURCH_AGES_FR.title);
        fireEvent.click(screen.getAllByRole('button', { name: /Texte seul/ })[0]);
        await waitFor(() => expect(row(1).textContent).toContain('Le téléchargement a échoué.'));

        books = [CHURCH_AGES_FR, STONES_EN_FALLBACK];
        fireEvent.click(screen.getAllByRole('button', { name: /Réessayer/ })[0]);
        await waitFor(() => expect(api.getBooks).toHaveBeenCalledTimes(2));
        await waitFor(() => expect(document.querySelector('.book-pack-download')).toBeNull());
    });

    it('does not open the chapter picker of a book whose text is not downloaded', async () => {
        render(<SidebarBooks />);
        await screen.findByText(CHURCH_AGES_FR.title);
        fireEvent.click(row(1));
        expect(document.querySelector('.book-chapters')).toBeNull();
    });
});

describe('SidebarBooks chapter picker', () => {
    async function openChurchAges() {
        render(<SidebarBooks />);
        fireEvent.click(await screen.findByText(CHURCH_AGES_FR.title));
        await screen.findByText('La Vision De Patmos');
    }

    const listedTitles = () =>
        [...document.querySelectorAll('.book-chapter-row__title')].map((el) => el.textContent);

    it('slides in the chapters as a list with their number, and a bullet for the Introduction', async () => {
        await openChurchAges();
        expect(document.querySelector('.book-chapters__title')?.textContent).toBe(
            CHURCH_AGES_FR.title,
        );
        const markers = [...document.querySelectorAll('.book-chapter-row__marker')].map(
            (el) => el.textContent,
        );
        expect(markers).toEqual(['•', '1', '2', '3', '10', '13']);
        expect(api.getChapters).toHaveBeenCalledWith(1, 'fr');
    });

    it('shows each chapter’s printed start page once the pack has the edition’s data', async () => {
        useBooksStore.setState({ installedRevision: 41 });
        api.getChapters.mockResolvedValue(
            CHURCH_AGES_CHAPTERS.map((chapter) =>
                chapter.chapter === 0
                    ? { ...chapter, pdf: { displayNumber: '' } }
                    : {
                          ...chapter,
                          pdf: {
                              displayNumber: chapter.label,
                              startPage: String(chapter.chapter * 20),
                          },
                      },
            ),
        );
        await openChurchAges();

        const pages = [...document.querySelectorAll('.book-chapter-row')].map(
            (row) => row.querySelector('.book-chapter-row__page')?.textContent ?? null,
        );
        expect(pages).toEqual([null, 'p. 20', 'p. 40', 'p. 60', 'p. 200', 'p. 260']);
    });

    it('asks for the chapters again after a pack install, which can bring the edition’s data', async () => {
        useBooksStore.setState({ installedRevision: 42 });
        await openChurchAges();
        const calls = api.getChapters.mock.calls.length;
        cleanup();

        useBooksStore.setState({ installedRevision: 43 });
        await openChurchAges();
        expect(api.getChapters.mock.calls.length).toBe(calls + 1);
    });

    it('keeps the chapter search as an icon until it is clicked, and folds it back when left empty', async () => {
        await openChurchAges();
        expect(screen.queryByRole('textbox', { name: 'Rechercher un chapitre' })).toBeNull();

        fireEvent.click(screen.getByRole('button', { name: 'Rechercher un chapitre' }));
        const search = screen.getByRole('textbox', { name: 'Rechercher un chapitre' });
        expect(document.activeElement).toBe(search);

        fireEvent.change(search, { target: { value: '3' } });
        fireEvent.blur(search);
        expect(screen.getByRole('textbox', { name: 'Rechercher un chapitre' })).toBe(search);

        fireEvent.keyDown(search, { key: 'Escape' });
        await waitFor(() =>
            expect(screen.queryByRole('textbox', { name: 'Rechercher un chapitre' })).toBeNull(),
        );
        expect(listedTitles()).toHaveLength(CHURCH_AGES_CHAPTERS.length);

        fireEvent.click(await screen.findByRole('button', { name: 'Rechercher un chapitre' }));
        fireEvent.blur(await screen.findByRole('textbox', { name: 'Rechercher un chapitre' }));
        await waitFor(() =>
            expect(screen.queryByRole('textbox', { name: 'Rechercher un chapitre' })).toBeNull(),
        );
    });

    it('filters by title without accents, by number, and says when nothing matches', async () => {
        await openChurchAges();
        fireEvent.click(screen.getByRole('button', { name: 'Rechercher un chapitre' }));
        const search = screen.getByRole('textbox', { name: 'Rechercher un chapitre' });

        fireEvent.change(search, { target: { value: 'eglise ephese' } });
        expect(listedTitles()).toEqual(['L’Âge De L’Église D’Éphèse']);

        fireEvent.change(search, { target: { value: '3' } });
        expect(listedTitles()[0]).toBe('L’Âge De L’Église D’Éphèse');

        fireEvent.change(search, { target: { value: 'zzz' } });
        expect(listedTitles()).toEqual([]);
        screen.getByText('Aucun chapitre trouvé');

        fireEvent.change(search, { target: { value: '' } });
        expect(listedTitles()).toHaveLength(CHURCH_AGES_CHAPTERS.length);
    });

    it('opens a chapter as a book tab titled like book links', async () => {
        await openChurchAges();
        fireEvent.click(screen.getByText('L’Âge De L’Église D’Éphèse'));
        await waitFor(() =>
            expect(useDocumentTabsStore.getState().tabs).toMatchObject([
                {
                    type: 'book',
                    bookId: 1,
                    bookChapter: 3,
                    bookLanguageCode: 'fr',
                    title: 'L’Âge De L’Église D’Éphèse',
                    active: true,
                },
            ]),
        );
        expect(document.querySelector('.book-chapter-row--active')?.textContent).toContain('3');
        const activeMarkers = [...document.querySelectorAll('.book-chapter-marker--active')];
        expect(activeMarkers.map((el) => el.textContent)).toEqual(['3']);
        expect(activeMarkers[0].classList.contains('book-chapter-row__marker')).toBe(true);
    });

    it('flashes the book the reader came from after going back', async () => {
        await openChurchAges();
        vi.useFakeTimers({ shouldAdvanceTime: true });
        fireEvent.click(screen.getByRole('button', { name: 'Retour' }));
        expect(row(1).classList.contains('sidebar-item--flash')).toBe(true);
        expect(row(2).classList.contains('sidebar-item--flash')).toBe(false);
        act(() => vi.advanceTimersByTime(1300));
        expect(row(1).classList.contains('sidebar-item--flash')).toBe(false);
    });

    it('shows a retry when the chapters cannot be read', async () => {
        api.getBooks.mockResolvedValue([{ ...CHURCH_AGES_FR, bookId: 7 }]);
        api.getChapters.mockRejectedValueOnce(new Error('db closed'));
        render(<SidebarBooks />);
        fireEvent.click(await screen.findByText(CHURCH_AGES_FR.title));
        await screen.findByText('Impossible de charger les chapitres');
        fireEvent.click(screen.getByRole('button', { name: /Réessayer/ }));
        await screen.findByText('La Vision De Patmos');
    });

    it('closes the picker when the library language changes', async () => {
        await openChurchAges();
        act(() => useAppStore.setState({ contentLanguage: 'af' }));
        await waitFor(() => expect(document.querySelector('.book-chapters')).toBeNull());
    });
});

describe('SidebarBooks pack update', () => {
    const notices = () => [...document.querySelectorAll<HTMLElement>('.book-pack-update')];
    const updateButtons = () => [
        ...document.querySelectorAll<HTMLElement>('.book-pack-update button'),
    ];

    const outdated = (book: BookSummary): BookSummary => ({
        ...book,
        pack: { ...book.pack, updateAvailable: true },
    });

    it('shows nothing to do for current packs', async () => {
        render(<SidebarBooks />);
        await screen.findByText(CHURCH_AGES_FR.title);
        expect(notices()).toHaveLength(0);
    });

    it('offers the update once above the list, not on the books', async () => {
        books = [outdated(CHURCH_AGES_FR), STONES_EN_FALLBACK];
        render(<SidebarBooks />);
        await screen.findByText(CHURCH_AGES_FR.title);

        expect(notices()).toHaveLength(1);
        expect(notices()[0].textContent).toBe('Nouvelle versionMettre à jour');
        expect(notices()[0].querySelector('[title]')?.getAttribute('title')).toBe(
            'Nouvelle version du texte',
        );
        expect(row(1).querySelector('button')).toBeNull();
        expect(updateButtons()).toHaveLength(1);
        expect(updateButtons()[0].textContent).toBe('Mettre à jour');
        expect(updateButtons()[0].classList.contains('ant-btn-primary')).toBe(false);
        expect(api.installPack).not.toHaveBeenCalled();
    });

    it('offers one update for two books of the same pack', async () => {
        const stonesFr = outdated({
            ...STONES_EN_FALLBACK,
            languageCode: 'fr',
            isFallback: false,
            pack: { ...CHURCH_AGES_FR.pack },
        });
        books = [outdated(CHURCH_AGES_FR), stonesFr];
        render(<SidebarBooks />);
        await screen.findByText(CHURCH_AGES_FR.title);
        expect(updateButtons()).toHaveLength(1);
    });

    it('names the language of a fallback pack', async () => {
        books = [CHURCH_AGES_FR, outdated(STONES_EN_FALLBACK)];
        render(<SidebarBooks />);
        await screen.findByText(CHURCH_AGES_FR.title);
        expect(notices()).toHaveLength(1);
        expect(notices()[0].querySelector('.book-language-badge')?.textContent).toBe('EN');
        expect(notices()[0].querySelector('[title]')?.getAttribute('title')).toMatch(
            /^Nouvelle version du texte \(.+\)$/,
        );
    });

    it('updates without opening the picker, keeps the book readable, and refreshes after', async () => {
        books = [outdated(CHURCH_AGES_FR), STONES_EN_FALLBACK];
        let finish: () => void = () => {};
        api.installPack.mockReturnValue(new Promise<void>((resolve) => (finish = resolve)));
        render(<SidebarBooks />);
        await screen.findByText(CHURCH_AGES_FR.title);

        fireEvent.click(updateButtons()[0]);
        expect(api.installPack).toHaveBeenCalledWith('fr');
        expect(document.querySelector('.book-chapters')).toBeNull();
        expect(document.querySelector('.book-pack-update[role="status"]')).not.toBeNull();

        books = [CHURCH_AGES_FR, STONES_EN_FALLBACK];
        await act(async () => finish());
        await waitFor(() => expect(api.getBooks).toHaveBeenCalledTimes(2));
        await waitFor(() => expect(notices()).toHaveLength(0));

        fireEvent.click(await screen.findByText(CHURCH_AGES_FR.title));
        await screen.findByText('La Vision De Patmos');
    });

    it('keeps the update keyboard press away from the row', async () => {
        books = [outdated(CHURCH_AGES_FR)];
        render(<SidebarBooks />);
        await screen.findByText(CHURCH_AGES_FR.title);
        fireEvent.keyDown(updateButtons()[0], { key: 'Enter' });
        expect(document.querySelector('.book-chapters')).toBeNull();
    });

    it('says when the update failed and lets the user retry', async () => {
        books = [outdated(CHURCH_AGES_FR)];
        api.installPack.mockRejectedValueOnce(new Error('offline'));
        render(<SidebarBooks />);
        await screen.findByText(CHURCH_AGES_FR.title);
        fireEvent.click(updateButtons()[0]);
        await waitFor(() => expect(notices()[0].textContent).toContain('La mise à jour a échoué.'));
        expect(updateButtons()[0].textContent).toBe('Réessayer');
        fireEvent.click(updateButtons()[0]);
        expect(api.installPack).toHaveBeenCalledTimes(2);
    });
});
