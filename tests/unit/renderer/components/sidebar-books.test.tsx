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

/** Leaves animation frames real, so the picker's slide is not stuck after the test. */
function fakeTimeouts() {
    vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['setTimeout', 'clearTimeout'] });
}

const notices = () => [...document.querySelectorAll<HTMLElement>('.book-pack-notice')];
const noticeButtons = () => [...document.querySelectorAll<HTMLElement>('.book-pack-notice button')];

describe('SidebarBooks download', () => {
    beforeEach(() => {
        const frenchPack = notInstalled(CHURCH_AGES_FR).pack;
        books = [
            { ...CHURCH_AGES_FR, pack: frenchPack },
            { ...STONES_EN_FALLBACK, languageCode: 'fr', isFallback: false, pack: frenchPack },
        ];
    });

    it('offers one download above the list, with its size, and none on the books', async () => {
        render(<SidebarBooks />);
        await screen.findByText(CHURCH_AGES_FR.title);
        expect(notices()).toHaveLength(1);
        expect(notices()[0].textContent).toContain(
            'Le texte des livres n’est pas encore téléchargé',
        );
        expect(notices()[0].textContent).toContain('11.7 Mo');
        expect(noticeButtons().map((button) => button.textContent)).toEqual(['Télécharger']);
        expect(noticeButtons()[0].classList.contains('ant-btn-primary')).toBe(true);
        expect(document.querySelectorAll('.book-list-item button')).toHaveLength(0);
        expect(document.querySelector('.book-list-item [role="progressbar"]')).toBeNull();
        expect(notices()[0].querySelector('.book-language-badge')).toBeNull();
        expect(document.body.textContent).not.toMatch(/PDF/);
        expect(api.installPack).not.toHaveBeenCalled();
    });

    it('shows the books as unavailable until the text is there', async () => {
        render(<SidebarBooks />);
        await screen.findByText(CHURCH_AGES_FR.title);
        for (const bookId of [1, 2]) {
            expect(row(bookId).classList.contains('book-list-item--not-installed')).toBe(true);
            expect(row(bookId).getAttribute('aria-disabled')).toBe('true');
        }
    });

    it('points a click on a book without text at the download and does not start it', async () => {
        render(<SidebarBooks />);
        await screen.findByText(CHURCH_AGES_FR.title);
        fakeTimeouts();
        fireEvent.click(row(1));

        expect(document.querySelector('.book-chapters')).toBeNull();
        expect(api.installPack).not.toHaveBeenCalled();
        expect(notices()[0].classList.contains('book-pack-notice--attention')).toBe(true);
        expect(document.activeElement).toBe(noticeButtons()[0]);
        act(() => vi.advanceTimersByTime(1300));
        expect(notices()[0].classList.contains('book-pack-notice--attention')).toBe(false);

        fireEvent.keyDown(row(2), { key: 'Enter' });
        expect(notices()[0].classList.contains('book-pack-notice--attention')).toBe(true);
        expect(document.querySelector('.book-chapters')).toBeNull();
    });

    it('serves both books with one download and shows a single progress', async () => {
        api.installPack.mockReturnValue(new Promise(() => undefined));
        render(<SidebarBooks />);
        await screen.findByText(CHURCH_AGES_FR.title);
        fireEvent.click(noticeButtons()[0]);

        expect(api.installPack).toHaveBeenCalledTimes(1);
        expect(api.installPack).toHaveBeenCalledWith('fr');
        expect(noticeButtons()).toHaveLength(0);
        expect(screen.getAllByRole('progressbar')).toHaveLength(1);
        expect(notices()[0].textContent).toContain('Téléchargement du texte…');
    });

    it('says it is preparing until bytes arrive, then counts them, then installs', async () => {
        api.installPack.mockReturnValue(new Promise(() => undefined));
        render(<SidebarBooks />);
        await screen.findByText(CHURCH_AGES_FR.title);
        fireEvent.click(noticeButtons()[0]);
        const bar = () => screen.getByRole('progressbar');

        expect(notices()[0].textContent).toContain('Préparation…');
        expect(notices()[0].textContent).not.toMatch(/0 ?%/);
        expect(bar().hasAttribute('aria-valuenow')).toBe(false);

        act(() => useBooksStore.getState().setPackProgress('fr', 36));
        expect(notices()[0].textContent).toContain('4.2 Mo sur 11.7 Mo');
        expect(bar().getAttribute('aria-valuenow')).toBe('36');
        expect(bar().getAttribute('aria-valuetext')).toBe('4.2 Mo sur 11.7 Mo');

        act(() => useBooksStore.getState().setPackProgress('fr', 100));
        expect(notices()[0].textContent).toContain('Installation…');
        expect(bar().hasAttribute('aria-valuenow')).toBe(false);
    });

    it('shows a failure with its detail and a retry', async () => {
        api.installPack.mockRejectedValueOnce(new Error('getaddrinfo ENOTFOUND'));
        render(<SidebarBooks />);
        await screen.findByText(CHURCH_AGES_FR.title);
        fireEvent.click(noticeButtons()[0]);

        await waitFor(() =>
            expect(notices()[0].textContent).toContain('Le téléchargement a échoué.'),
        );
        expect(notices()[0].textContent).toContain(
            'Vérifiez votre connexion Internet, puis réessayez.',
        );
        expect(notices()[0].textContent).not.toContain('ENOTFOUND');
        fireEvent.focus(notices()[0].querySelector('.book-pack-notice__error')!);
        await screen.findByText('getaddrinfo ENOTFOUND');
        expect(noticeButtons().map((button) => button.textContent)).toEqual(['Réessayer']);

        fireEvent.click(noticeButtons()[0]);
        expect(api.installPack).toHaveBeenCalledTimes(2);
    });

    it('says the text is ready, opens the books, then lets the notice go', async () => {
        let finish: () => void = () => {};
        api.installPack.mockReturnValue(new Promise<void>((resolve) => (finish = resolve)));
        render(<SidebarBooks />);
        await screen.findByText(CHURCH_AGES_FR.title);
        fireEvent.click(noticeButtons()[0]);
        act(() => useBooksStore.getState().setPackProgress('fr', 60));

        books = [CHURCH_AGES_FR, STONES_EN_FALLBACK];
        fakeTimeouts();
        await act(async () => finish());
        await waitFor(() => expect(api.getBooks).toHaveBeenCalledTimes(2));
        await waitFor(() =>
            expect(row(1).classList.contains('book-list-item--not-installed')).toBe(false),
        );
        expect(notices()).toHaveLength(1);
        expect(notices()[0].textContent).toBe('Le texte des livres est prêt');
        expect(noticeButtons()).toHaveLength(0);

        act(() => vi.advanceTimersByTime(4100));
        expect(notices()).toHaveLength(0);
        vi.useRealTimers();
        fireEvent.click(row(1));
        await screen.findByText('La Vision De Patmos');
    });

    it('offers a download per pack and names each language when two are missing', async () => {
        books = [notInstalled(CHURCH_AGES_FR), notInstalled(STONES_EN_FALLBACK)];
        render(<SidebarBooks />);
        await screen.findByText(CHURCH_AGES_FR.title);
        expect(notices().map((notice) => notice.dataset.packLanguage)).toEqual(['fr', 'en']);
        expect(
            notices().map((notice) => notice.querySelector('.book-language-badge')?.textContent),
        ).toEqual(['FR', 'EN']);

        fireEvent.click(row(2));
        expect(notices()[1].classList.contains('book-pack-notice--attention')).toBe(true);
        expect(notices()[0].classList.contains('book-pack-notice--attention')).toBe(false);
    });

    it('names the fallback language when only its pack is missing', async () => {
        books = [CHURCH_AGES_FR, notInstalled(STONES_EN_FALLBACK)];
        render(<SidebarBooks />);
        await screen.findByText(CHURCH_AGES_FR.title);
        expect(notices()).toHaveLength(1);
        expect(notices()[0].querySelector('.book-language-badge')?.textContent).toBe('EN');
        expect(row(1).classList.contains('book-list-item--not-installed')).toBe(false);
        expect(row(2).classList.contains('book-list-item--not-installed')).toBe(true);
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
    const outdated = (book: BookSummary): BookSummary => ({
        ...book,
        pack: { ...book.pack, updateAvailable: true },
    });

    it('shows nothing to do for current packs', async () => {
        render(<SidebarBooks />);
        await screen.findByText(CHURCH_AGES_FR.title);
        expect(notices()).toHaveLength(0);
    });

    it('offers the update in the same place as the download, quieter, not on the books', async () => {
        books = [outdated(CHURCH_AGES_FR), STONES_EN_FALLBACK];
        render(<SidebarBooks />);
        await screen.findByText(CHURCH_AGES_FR.title);

        expect(notices()).toHaveLength(1);
        expect(notices()[0].classList.contains('book-pack-notice--update')).toBe(true);
        expect(notices()[0].textContent).toBe('Nouvelle version du texte11.7 MoMettre à jour');
        expect(row(1).querySelector('button')).toBeNull();
        expect(row(1).classList.contains('book-list-item--not-installed')).toBe(false);
        expect(noticeButtons()).toHaveLength(1);
        expect(noticeButtons()[0].classList.contains('ant-btn-primary')).toBe(false);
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
        expect(noticeButtons()).toHaveLength(1);
    });

    it('names the language of a fallback pack', async () => {
        books = [CHURCH_AGES_FR, outdated(STONES_EN_FALLBACK)];
        render(<SidebarBooks />);
        await screen.findByText(CHURCH_AGES_FR.title);
        expect(notices()).toHaveLength(1);
        expect(notices()[0].querySelector('.book-language-badge')?.textContent).toBe('EN');
    });

    it('lists a missing pack and an outdated one side by side, each named', async () => {
        books = [outdated(CHURCH_AGES_FR), notInstalled(STONES_EN_FALLBACK)];
        render(<SidebarBooks />);
        await screen.findByText(CHURCH_AGES_FR.title);
        expect(
            notices().map((notice) => [
                notice.dataset.packLanguage,
                notice.querySelector('.book-language-badge')?.textContent,
                notice.querySelector('button')?.textContent,
            ]),
        ).toEqual([
            ['fr', 'FR', 'Mettre à jour'],
            ['en', 'EN', 'Télécharger'],
        ]);
    });

    it('updates without opening the picker, keeps the book readable, and refreshes after', async () => {
        books = [outdated(CHURCH_AGES_FR), STONES_EN_FALLBACK];
        let finish: () => void = () => {};
        api.installPack.mockReturnValue(new Promise<void>((resolve) => (finish = resolve)));
        render(<SidebarBooks />);
        await screen.findByText(CHURCH_AGES_FR.title);

        fireEvent.click(noticeButtons()[0]);
        expect(api.installPack).toHaveBeenCalledWith('fr');
        expect(document.querySelector('.book-chapters')).toBeNull();
        expect(notices()[0].textContent).toContain('Mise à jour du texte…');
        expect(screen.getByRole('progressbar')).toBeTruthy();

        books = [CHURCH_AGES_FR, STONES_EN_FALLBACK];
        await act(async () => finish());
        await waitFor(() => expect(api.getBooks).toHaveBeenCalledTimes(2));
        await waitFor(() => expect(notices()[0]?.textContent).toBe('Texte des livres mis à jour'));

        fireEvent.click(await screen.findByText(CHURCH_AGES_FR.title));
        await screen.findByText('La Vision De Patmos');
    });

    it('keeps the update keyboard press away from the rows', async () => {
        books = [outdated(CHURCH_AGES_FR)];
        render(<SidebarBooks />);
        await screen.findByText(CHURCH_AGES_FR.title);
        fireEvent.keyDown(noticeButtons()[0], { key: 'Enter' });
        expect(document.querySelector('.book-chapters')).toBeNull();
    });

    it('says when the update failed, that the text still works, and lets the user retry', async () => {
        books = [outdated(CHURCH_AGES_FR)];
        api.installPack.mockRejectedValueOnce(new Error('offline'));
        render(<SidebarBooks />);
        await screen.findByText(CHURCH_AGES_FR.title);
        fireEvent.click(noticeButtons()[0]);
        await waitFor(() => expect(notices()[0].textContent).toContain('La mise à jour a échoué.'));
        expect(notices()[0].textContent).toContain('Le texte actuel reste utilisable.');
        expect(noticeButtons()[0].textContent).toBe('Réessayer');
        fireEvent.click(noticeButtons()[0]);
        expect(api.installPack).toHaveBeenCalledTimes(2);
    });
});
