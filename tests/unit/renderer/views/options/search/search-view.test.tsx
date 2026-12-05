// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '@renderer/i18n';
import { useAppStore, useSearchStore } from '@renderer/stores';
import { useBibleStore } from '@renderer/stores/bible.store';
import Search from '@renderer/views/options/search/search-view';
import { LOUIS_SEGOND, bibleResult, bookHit, bookResult, createApi } from './search-fixtures';

const { openDocumentRequestMock } = vi.hoisted(() => ({ openDocumentRequestMock: vi.fn() }));

vi.mock('@renderer/hooks', async (importOriginal) => ({
    ...(await importOriginal<typeof import('@renderer/hooks')>()),
    useOpenDocumentRequest: () => openDocumentRequestMock,
}));

let api: ReturnType<typeof createApi>;

function searchFor(text: string) {
    const input = screen.getByPlaceholderText('Faites vos recherches ici');
    fireEvent.change(input, { target: { value: text } });
    fireEvent.keyDown(input, { key: 'Enter', code: 'Enter', keyCode: 13 });
}

function chooseCorpus(label: string) {
    const select = screen.getByTestId('search-corpus-select');
    fireEvent.mouseDown(within(select).getByRole('combobox'));
    const option = screen
        .getAllByText(label)
        .find((node) => node.closest('.ant-select-item-option'));
    if (!option) throw new Error(`No corpus option ${label}`);
    fireEvent.click(option);
}

function goToPage(page: number) {
    const item = document.querySelector(`.ant-pagination-item-${page} a`);
    if (!item) throw new Error(`No page ${page}`);
    fireEvent.click(item);
}

function setCorpus(corpus: 'sermons' | 'bible' | 'books') {
    act(() => useSearchStore.getState().setSearchCorpus(corpus));
}

beforeAll(async () => {
    await i18n.changeLanguage('fr');
});

beforeEach(() => {
    api = createApi();
    vi.stubGlobal('api', api);
    openDocumentRequestMock.mockReset();
    useAppStore.setState({ contentLanguage: 'fr', activeBibleVersion: LOUIS_SEGOND });
    useSearchStore.setState({
        searchCorpus: 'sermons',
        searchMode: 'exact',
        documentViewQueries: {},
        searchUiByTab: {},
    });
});

afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
});

describe('Search corpus select', () => {
    it('offers sermons, the Bible and books, with sermons first', async () => {
        render(<Search />);
        const select = screen.getByTestId('search-corpus-select');
        expect(within(select).getByText('Prédications')).toBeTruthy();

        chooseCorpus('Livres');

        expect(useSearchStore.getState().searchCorpus).toBe('books');
        expect(screen.getAllByText('Bible').length).toBeGreaterThan(0);
    });

    it('labels the corpora in English', async () => {
        await i18n.changeLanguage('en');
        try {
            render(<Search />);
            const select = screen.getByTestId('search-corpus-select');
            expect(within(select).getByText('Sermons')).toBeTruthy();
            expect(within(select).getByRole('combobox').getAttribute('aria-label')).toBe(
                'Search in',
            );
        } finally {
            await i18n.changeLanguage('fr');
        }
    });

    it('keeps the chosen corpus when the panel is opened again', async () => {
        const { unmount } = render(<Search />);
        chooseCorpus('Bible');
        unmount();

        render(<Search />);
        const select = screen.getByTestId('search-corpus-select');
        expect(within(select).getByText('Bible')).toBeTruthy();
    });
});

describe('Search suggestions', () => {
    async function typeAndListSuggestions() {
        await waitFor(() => expect(api.search.getSuggestions).toHaveBeenCalled());
        await act(async () => undefined);
        fireEvent.change(screen.getByPlaceholderText('Faites vos recherches ici'), {
            target: { value: 'Saint' },
        });
        return screen.findAllByText('Saint-Esprit');
    }

    beforeEach(() => {
        api.search.getSuggestions.mockResolvedValue([
            {
                id: 'sg1',
                searchText: 'Saint-Esprit',
                found: 1558,
                createdAt: new Date(),
                updatedAt: new Date(),
            },
        ] as never);
    });

    it('shows how many sermons matched a suggestion', async () => {
        render(<Search />);
        await typeAndListSuggestions();
        expect(screen.getByText('1558')).toBeTruthy();
    });

    it('hides the sermon count when searching another corpus', async () => {
        setCorpus('books');
        render(<Search />);
        await typeAndListSuggestions();
        expect(screen.queryByText('1558')).toBeNull();
    });
});

describe('Sermon corpus', () => {
    it('searches sermons as before and records the suggestion', async () => {
        render(<Search />);
        searchFor('Saint-Esprit');

        await screen.findByText('Le Premier Sceau');
        expect(api.search.searchText).toHaveBeenCalledWith('fr', 'Saint-Esprit', 1, 'exact');
        expect(api.bible.search).not.toHaveBeenCalled();
        expect(api.books.search).not.toHaveBeenCalled();
        await waitFor(() =>
            expect(api.search.addSuggestion).toHaveBeenCalledWith('Saint-Esprit', 1, 'fr'),
        );
    });

    it('still opens a sermon hit at its paragraph', async () => {
        render(<Search />);
        searchFor('Seigneur');
        await screen.findByText('Le Premier Sceau');

        fireEvent.click(screen.getByText('est venu.', { exact: false }));

        expect(openDocumentRequestMock).toHaveBeenCalledWith({
            title: 'Le Premier Sceau',
            documentType: 'sermon',
            sermonId: '63-0318',
            translationId: 1,
            languageCode: 'fr',
        });
        const tabKey = 'sermon:63-0318:1:fr';
        expect(useSearchStore.getState().documentViewQueries[tabKey].matchedParagraphs).toEqual([
            { paragraphIndex: 12, highlights: [{ start: 3, end: 11 }] },
        ]);
        expect(useSearchStore.getState().searchUiByTab[tabKey].requestedParagraphIndex).toBe(12);
    });

    it('refuses a query shorter than three characters in every corpus', async () => {
        for (const corpus of ['sermons', 'bible', 'books'] as const) {
            setCorpus(corpus);
            const { unmount } = render(<Search />);
            searchFor('  a ');
            await new Promise((resolve) => setTimeout(resolve, 150));
            unmount();
        }
        expect(api.search.searchText).not.toHaveBeenCalled();
        expect(api.bible.search).not.toHaveBeenCalled();
        expect(api.books.search).not.toHaveBeenCalled();
    });
});

describe('Bible corpus', () => {
    it('searches the active Bible with the search mode and lists the verses', async () => {
        setCorpus('bible');
        render(<Search />);
        searchFor('tant aimé');

        await screen.findByText('Jean 3:16');
        expect(api.bible.search).toHaveBeenCalledWith('tant aimé', 1, undefined, 'exact');
        expect(screen.getByText('Trouvé dans 2 versets')).toBeTruthy();
        expect(document.querySelector('.search-highlight-mark')?.textContent).toBe('tant aimé');
        expect(api.search.addSuggestion).not.toHaveBeenCalled();
    });

    it('re-runs the last search in the Bible when the corpus changes', async () => {
        render(<Search />);
        searchFor('Esprit');
        await screen.findByText('Le Premier Sceau');

        chooseCorpus('Bible');

        await screen.findByText('Jean 3:5');
        expect(api.bible.search).toHaveBeenCalledWith('Esprit', 1, undefined, 'exact');
        expect(screen.queryByText('Le Premier Sceau')).toBeNull();
    });

    it('re-runs the Bible search when the mode changes', async () => {
        setCorpus('bible');
        render(<Search />);
        searchFor('Esprit Dieu');
        await screen.findByText('Jean 3:16');

        act(() => useSearchStore.getState().setSearchMode('any'));

        await waitFor(() =>
            expect(api.bible.search).toHaveBeenLastCalledWith('Esprit Dieu', 1, undefined, 'any'),
        );
    });

    it('opens the chapter and asks it to scroll to the clicked verse', async () => {
        setCorpus('bible');
        render(<Search />);
        searchFor('Esprit');
        await screen.findByText('Jean 3:5');

        fireEvent.click(screen.getByText('Jean 3:5'));

        expect(openDocumentRequestMock).toHaveBeenCalledWith({
            title: 'Jean 3 (LSG)',
            documentType: 'bible',
            bibleBook: 'jhn',
            bibleChapter: '3',
            bibleVersionAbbreviation: 'LSG',
        });
        const tabKey = 'bible:jhn:3:lsg';
        const query = useSearchStore.getState().documentViewQueries[tabKey];
        expect(query.term).toBe('Esprit');
        expect(query.matchedParagraphs?.map((m) => m.paragraphIndex)).toEqual([5, 16]);
        expect(query.matchedParagraphs?.[0].highlights?.length).toBeGreaterThan(0);
        const ui = useSearchStore.getState().searchUiByTab[tabKey];
        expect(ui.searchBarOpen).toBe(true);
        expect(ui.currentMatchIndex).toBe(0);
        expect(ui.requestedParagraphIndex).toBe(5);
    });

    it('says when no Bible is installed and does not search', async () => {
        useAppStore.setState({ activeBibleVersion: null });
        useBibleStore.setState({ versions: [], indexCurrent: false });
        setCorpus('bible');
        render(<Search />);
        searchFor('Esprit');

        expect(
            await screen.findByText(
                'La liste des Bibles se charge dès que vous êtes connecté à internet.',
            ),
        ).toBeTruthy();
        await new Promise((resolve) => setTimeout(resolve, 150));
        expect(api.bible.search).not.toHaveBeenCalled();
    });

    it('offers the download of the library language Bible', async () => {
        const missing = { ...LOUIS_SEGOND, available: false };
        useAppStore.setState({ activeBibleVersion: null });
        useBibleStore.setState({ versions: [missing], indexCurrent: true, downloadProgress: {} });
        setCorpus('bible');
        render(<Search />);
        expect(
            screen.getByText('Téléchargez une version de la Bible pour cette langue.'),
        ).toBeTruthy();

        fireEvent.click(screen.getByText(LOUIS_SEGOND.name));
        expect(api.bible.downloadVersion).toHaveBeenCalledWith('LSG');
    });

    it('pages through the verses', async () => {
        api.bible.search.mockImplementation(async (query: string, page?: number) =>
            bibleResult(query, { total: 45, pageNumber: page ?? 1 }),
        );
        setCorpus('bible');
        render(<Search />);
        searchFor('Esprit');
        await screen.findByText('Trouvé dans 45 versets, page (1/3)');

        goToPage(2);

        await screen.findByText('Trouvé dans 45 versets, page (2/3)');
        expect(api.bible.search).toHaveBeenLastCalledWith('Esprit', 2, undefined, 'exact');
    });

    it('shows no results for a Bible search that finds nothing', async () => {
        api.bible.search.mockResolvedValue({ ...bibleResult('xyzzy'), total: 0, data: [] });
        setCorpus('bible');
        render(<Search />);
        searchFor('xyzzy');
        expect(await screen.findByText('Aucun résultat trouvé')).toBeTruthy();
    });
});

describe('Book corpus', () => {
    it('searches the books in the library language and groups the lines by chapter', async () => {
        setCorpus('books');
        render(<Search />);
        searchFor("l'Église");

        await screen.findByText('Chapitre 3 · L’Âge De L’Église D’Éphèse');
        expect(api.books.search).toHaveBeenCalledWith('fr', "l'Église", 1, 'exact');
        expect(screen.getByText('Exposé Des Sept Âges De L’Église')).toBeTruthy();
        expect(screen.getByText('La Ville D’Éphèse')).toBeTruthy();
        expect(screen.getByText('Le Messager')).toBeTruthy();
        expect(screen.getByText('3 correspondances')).toBeTruthy();
        expect(screen.getByText('Trouvé dans 1 chapitre')).toBeTruthy();
        expect(screen.getByText('Voir tout (3)')).toBeTruthy();
        expect(api.search.addSuggestion).not.toHaveBeenCalled();
    });

    it('labels each line with what the edition cites it by, and nothing without that data', async () => {
        const hit = bookHit();
        const page = (value: string, turn?: string) => ({
            page: value,
            pageStart: false,
            pageBreaks: turn ? [{ offset: 5, page: turn }] : [],
            footnotes: [],
        });
        api.books.search.mockResolvedValue(
            bookResult('Saint-Esprit', {
                hits: [
                    bookHit({
                        lines: [{ ...hit.lines[0], reference: page('66', '67') }, hit.lines[1]],
                    }),
                    bookHit({
                        bookId: 2,
                        bookTitle: 'Pierres de Construction Spirituelle',
                        chapter: 60,
                        chapterLabel: '62',
                        chapterTitle: 'Les Trompettes',
                        lines: [
                            {
                                ...hit.lines[0],
                                reference: {
                                    ...page('1'),
                                    footnotes: [{ n: 4, start: 3, end: 15 }],
                                },
                            },
                        ],
                    }),
                ],
                total: 2,
            }),
        );
        setCorpus('books');
        render(<Search />);
        searchFor('Saint-Esprit');
        await screen.findByText('Chapitre 3 · L’Âge De L’Église D’Éphèse');

        const rows = [...document.querySelectorAll('.search-snippet-row')];
        expect(
            rows.map((row) => row.querySelector('.snippet-paragraph-badge')?.textContent ?? null),
        ).toEqual(['pp. 66–67', null, 'n° 62 · [4]']);
    });

    it('highlights the ranges the search returned', async () => {
        setCorpus('books');
        render(<Search />);
        searchFor('Saint-Esprit');
        await screen.findByText('Chapitre 3 · L’Âge De L’Église D’Éphèse');

        const marks = [...document.querySelectorAll('.search-highlight-mark')].map(
            (mark) => mark.textContent,
        );
        expect(marks).toContain('Saint-Esprit');
    });

    it('uses the short chapter name and shows an introduction by its title alone', async () => {
        api.books.search.mockResolvedValue(
            bookResult('pierre', {
                total: 2,
                hits: [
                    bookHit({
                        bookId: 2,
                        bookTitle: 'Pierres de Construction Spirituelle',
                        chapter: 12,
                        chapterLabel: '12',
                        chapterTitle: 'La Foi',
                    }),
                    bookHit({ chapter: 0, chapterLabel: '', chapterTitle: 'Introduction' }),
                ],
            }),
        );
        setCorpus('books');
        render(<Search />);
        searchFor('pierre');

        expect(await screen.findByText('Pierre 12 · La Foi')).toBeTruthy();
        expect(screen.getByText('Introduction')).toBeTruthy();
    });

    it('opens the chapter and asks the book view to scroll to the clicked line', async () => {
        setCorpus('books');
        render(<Search />);
        searchFor('Saint-Esprit');
        await screen.findByText('Chapitre 3 · L’Âge De L’Église D’Éphèse');

        fireEvent.click(screen.getByText('Le messager reçut le', { exact: false }));

        expect(openDocumentRequestMock).toHaveBeenCalledWith({
            title: 'L’Âge De L’Église D’Éphèse',
            documentType: 'book',
            bookId: 1,
            bookChapter: 3,
            bookLanguageCode: 'fr',
        });
        const tabKey = 'book:1:3:fr';
        const query = useSearchStore.getState().documentViewQueries[tabKey];
        expect(query.term).toBe('Saint-Esprit');
        expect(query.mode).toBe('exact');
        expect(query.matchedParagraphs).toEqual([
            { paragraphIndex: 14, highlights: [{ start: 3, end: 15 }] },
            { paragraphIndex: 40, highlights: [{ start: 21, end: 33 }] },
            { paragraphIndex: 52, highlights: [{ start: 3, end: 15 }] },
        ]);
        const ui = useSearchStore.getState().searchUiByTab[tabKey];
        expect(ui.searchBarOpen).toBe(true);
        expect(ui.searchBarNavOnly).toBe(true);
        expect(ui.currentMatchIndex).toBe(1);
        expect(ui.currentParagraphIndex).toBe(40);
        expect(ui.requestedMatchIndex).toBe(1);
        expect(ui.requestedParagraphIndex).toBe(40);
    });

    it('opens the first matching line from the chapter heading', async () => {
        setCorpus('books');
        render(<Search />);
        searchFor('Saint-Esprit');
        fireEvent.click(await screen.findByText('Chapitre 3 · L’Âge De L’Église D’Éphèse'));

        expect(openDocumentRequestMock).toHaveBeenCalledTimes(1);
        expect(useSearchStore.getState().searchUiByTab['book:1:3:fr'].requestedParagraphIndex).toBe(
            14,
        );
    });

    it('says which book text must be downloaded', async () => {
        api.books.search.mockResolvedValue(
            bookResult('Esprit', { hits: [], total: 0, missingPackLanguages: ['fr', 'en'] }),
        );
        setCorpus('books');
        render(<Search />);
        searchFor('Esprit');

        expect(
            await screen.findByText('Texte des livres non téléchargé : Français, English'),
        ).toBeTruthy();
        expect(screen.getByText(/l’onglet Livres de la barre latérale/)).toBeTruthy();
        expect(screen.getByText('Aucun résultat trouvé')).toBeTruthy();
    });

    it('shows no hint when every pack is installed', async () => {
        setCorpus('books');
        render(<Search />);
        searchFor('Esprit');
        await screen.findByText('Trouvé dans 1 chapitre');
        expect(screen.queryByText(/Texte des livres non téléchargé/)).toBeNull();
    });

    it('pages through the chapters', async () => {
        api.books.search.mockImplementation(
            async (_lang: string | null, query: string, page: number) =>
                bookResult(query, { total: 45, page }),
        );
        setCorpus('books');
        render(<Search />);
        searchFor('Esprit');
        await screen.findByText('Trouvé dans 45 chapitres, page (1/3)');

        goToPage(3);

        await screen.findByText('Trouvé dans 45 chapitres, page (3/3)');
        expect(api.books.search).toHaveBeenLastCalledWith('fr', 'Esprit', 3, 'exact');
    });

    it('reports a failed search', async () => {
        api.books.search.mockRejectedValue(new Error('worker down'));
        setCorpus('books');
        render(<Search />);
        searchFor('Esprit');
        expect(await screen.findByText('Erreur lors de la recherche')).toBeTruthy();
    });

    it('ignores a slow answer from the corpus the user left', async () => {
        let resolveBooks: (value: ReturnType<typeof bookResult>) => void = () => undefined;
        api.books.search.mockImplementation(
            () => new Promise((resolve) => (resolveBooks = resolve)),
        );
        setCorpus('books');
        render(<Search />);
        searchFor('Esprit');
        await waitFor(() => expect(api.books.search).toHaveBeenCalled());

        chooseCorpus('Bible');
        await screen.findByText('Jean 3:16');
        await act(async () => resolveBooks(bookResult('Esprit')));

        expect(screen.queryByText('Chapitre 3 · L’Âge De L’Église D’Éphèse')).toBeNull();
        expect(screen.getByText('Jean 3:16')).toBeTruthy();
    });
});
