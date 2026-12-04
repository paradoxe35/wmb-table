// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import '@renderer/i18n';
import type { BookChapterContent } from '@shared/books.types';
import type { BookTab, HighlightItem, SermonListItemWithTranslations } from '@shared/types';
import { buildBookDocumentIdentity, buildParagraphReference, getTabKey } from '@shared/types';
import { useAppStore } from '@renderer/stores/app.store';
import { useBooksStore } from '@renderer/stores/books.store';
import { useDocumentTabsStore } from '@renderer/stores/document-tabs.store';
import { useSearchStore } from '@renderer/stores/search.store';
import { useSermonStore } from '@renderer/stores/sermon.store';
import { useTtsStore } from '@renderer/stores/tts.store';
import {
    CHAPTER_THREE,
    CHAPTER_THREE_PRINTED,
    STONE_62,
    STONE_CHAPTERS,
    CHURCH_AGES_CHAPTERS,
    CHURCH_AGES_FR,
} from '../../../../helpers/renderer-books';

const scrollToParagraph = vi.fn((_container: unknown, _index: number) => true);
vi.mock('@renderer/utils/scroll-to-paragraph', async (importOriginal) => ({
    ...(await importOriginal<typeof import('@renderer/utils/scroll-to-paragraph')>()),
    scrollToParagraph: (container: unknown, index: number) => scrollToParagraph(container, index),
}));

vi.mock('@renderer/views/document-view/tts-controls', async (importOriginal) => {
    const original =
        await importOriginal<typeof import('@renderer/views/document-view/tts-controls')>();
    return {
        ...original,
        TtsButton: (props: Parameters<typeof original.TtsButton>[0]) => (
            <span data-tts-message={props.tts.incompatibleMessage ?? ''}>
                <original.TtsButton {...props} />
            </span>
        ),
    };
});

class IntersectionObserverStub {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
}
globalThis.IntersectionObserver ??=
    IntersectionObserverStub as unknown as typeof IntersectionObserver;

const { default: BookDocumentView } =
    await import('@renderer/views/document-view/book-document-view');

const chapterTab = (overrides: Partial<BookTab> = {}): BookTab => ({
    type: 'book',
    title: 'L’Âge De L’Église D’Éphèse',
    documentId: '1:3',
    bookId: 1,
    bookChapter: 3,
    bookLanguageCode: 'fr',
    active: true,
    ...overrides,
});

const sermon = {
    sermonId: '63-0321',
    title: 'Le Quatrième Sceau',
    translationId: 3,
    languageCode: 'fr',
    dateMs: 0,
    availableTranslations: [],
} as unknown as SermonListItemWithTranslations;

let content: BookChapterContent;
let highlights: HighlightItem[];
let api: Record<string, Record<string, ReturnType<typeof vi.fn>>>;

function paragraph(lineIndex: number): HTMLElement {
    const element = document.querySelector<HTMLElement>(`[data-paragraph-index="${lineIndex}"]`);
    if (!element) throw new Error(`no paragraph ${lineIndex}`);
    return element;
}

async function renderChapter(tab: BookTab = chapterTab()) {
    useDocumentTabsStore.setState({ tabs: [tab], hydrated: true });
    const view = render(<BookDocumentView />);
    await screen.findByText(content.chapter.title, { selector: 'h2' });
    return view;
}

beforeEach(() => {
    content = CHAPTER_THREE;
    highlights = [];
    api = {
        books: {
            getChapterContent: vi.fn(
                async (_bookId: number, languageCode: string, chapter: number) => ({
                    ...content,
                    book: { ...content.book, languageCode },
                    chapter: { ...content.chapter, chapter },
                }),
            ),
            getChapters: vi.fn(async () => CHURCH_AGES_CHAPTERS),
            getInstalledPacks: vi.fn(async () => [{ languageCode: 'fr', sizeOnDisk: 1 }]),
            getBooks: vi.fn(async () => [CHURCH_AGES_FR]),
            installPack: vi.fn(async () => undefined),
        },
        documents: {
            getReadingPosition: vi.fn(async () => null),
            saveReadingPosition: vi.fn(async () => undefined),
        },
        highlights: { getByDocument: vi.fn(async () => highlights) },
        tts: { stopPlayback: vi.fn(async () => undefined) },
    };
    (window as unknown as { api: unknown }).api = api;
    useAppStore.setState({
        contentLanguage: 'fr',
        mainView: 'document',
        maxTabs: 10,
        rememberReadingPosition: true,
        readingMode: false,
    });
    useBooksStore.setState({ packStatus: {}, installedRevision: 0 });
    useSermonStore.setState({ sermons: [sermon] });
    useSearchStore.setState({ documentViewQueries: {}, searchUiByTab: {} });
    useTtsStore.setState({ languageSupported: true, status: 'idle', documentKey: null });
    useDocumentTabsStore.setState({ pendingNavigation: null });
    scrollToParagraph.mockClear();
});

afterEach(() => {
    cleanup();
});

describe('BookDocumentView content', () => {
    it('heads the chapter with the book, the chapter label and the title', async () => {
        await renderChapter();
        const header = document.querySelector('.book-content-header');
        expect(header?.querySelector('.book-content-header__book')?.textContent).toBe(
            CHURCH_AGES_FR.title,
        );
        expect(header?.querySelector('.sermon-content-header__date')?.textContent).toBe(
            'Chapitre 3',
        );
        expect(api.books.getChapterContent).toHaveBeenCalledWith(1, 'fr', 3);
    });

    it('shows only the title for the unnumbered Introduction', async () => {
        content = {
            ...CHAPTER_THREE,
            chapter: CHURCH_AGES_CHAPTERS[0],
        };
        await renderChapter(chapterTab({ bookChapter: 0, documentId: '1:0' }));
        expect(
            document.querySelector('.book-content-header .sermon-content-header__date'),
        ).toBeNull();
        expect(document.querySelector('.bible-chapter-nav__title')?.textContent).toBe(
            'Introduction',
        );
    });

    it('renders headings as section headings and epigraphs in a quote style', async () => {
        await renderChapter();
        expect(paragraph(2).getAttribute('role')).toBe('heading');
        expect(paragraph(2).classList.contains('sermon-paragraph--heading')).toBe(true);
        expect(paragraph(3).classList.contains('sermon-paragraph--epigraph')).toBe(true);
        expect(paragraph(1).getAttribute('role')).toBeNull();
    });

    it('styles Scripture and emphasis but shows only the plain text', async () => {
        await renderChapter();
        const line = paragraph(1);
        expect(line.querySelector('.book-emphasis')?.textContent).toBe('vraie');
        expect(line.querySelector('.book-scripture')?.textContent).toBe('fausse Église.');
        expect(line.querySelector('.paragraph-content')?.textContent).toBe(
            'Une vraie Église et une fausse Église.',
        );
        expect(document.body.textContent).not.toMatch(/[\^*~]/);
    });

    it('links a citation to the sermon in the library language, and not an unknown one', async () => {
        await renderChapter();
        const link = screen.getByRole('link', { name: '[Le Quatrième Sceau - 21 mars 1963]' });
        expect(link.getAttribute('data-label')).toBe('[Le Quatrième Sceau - 21 mars 1963]');
        expect(link.getAttribute('tabindex')).toBe('0');
        const unavailable = paragraph(5).querySelector('.book-citation--unavailable');
        expect(unavailable?.getAttribute('data-label')).toBe('[Inconnu - 1 janvier 1999]');
        expect(unavailable?.getAttribute('role')).toBe('note');
        expect(unavailable?.getAttribute('aria-label')).toBe('[Inconnu - 1 janvier 1999]');
        expect(
            [...paragraph(5).querySelectorAll('.book-citation__source')].map((source) =>
                source.getAttribute('aria-hidden'),
            ),
        ).toEqual(['true', 'true']);
        expect(unavailable?.getAttribute('title')).toBe(
            "Cette prédication n'est pas dans la bibliothèque",
        );

        fireEvent.click(link);
        await waitFor(() =>
            expect(useDocumentTabsStore.getState().tabs.at(-1)).toMatchObject({
                type: 'sermon',
                documentId: '63-0321',
                translationId: 3,
                languageCode: 'fr',
            }),
        );
    });

    it('names a cited sermon by its library title, and one the library lacks as the book types it', async () => {
        useSermonStore.setState({ sermons: [{ ...sermon, title: 'Le Quatrième Sceau (SPC)' }] });
        await renderChapter();
        expect(
            [...paragraph(5).querySelectorAll('.book-citation')].map((citation) =>
                citation.getAttribute('data-label'),
            ),
        ).toEqual(['[Le Quatrième Sceau (SPC) - 21 mars 1963]', '[Inconnu - 1 janvier 1999]']);
    });

    it('shows the book title until the library list loads, then the library title', async () => {
        useSermonStore.setState({ sermons: [] });
        await renderChapter();
        const first = () => paragraph(5).querySelector('.book-citation');
        expect(first()?.getAttribute('data-label')).toBe('[Le Quatrième Sceau - 21 mars 1963]');
        expect(first()?.getAttribute('role')).toBe('note');

        act(() => {
            useSermonStore.setState({
                sermons: [{ ...sermon, title: 'Le Quatrième Sceau (SPC)' }],
            });
        });

        await waitFor(() =>
            expect(first()?.getAttribute('data-label')).toBe(
                '[Le Quatrième Sceau (SPC) - 21 mars 1963]',
            ),
        );
        expect(first()?.getAttribute('role')).toBe('link');
        expect(paragraph(5).querySelector('.paragraph-content')?.textContent).toBe(
            'Il l’a dit. [Le Quatrième Sceau - 63-0321] Voir [Inconnu - 99-0101].',
        );
    });

    it('keeps the cited text, hidden, so the paragraph text stays the plain text', async () => {
        await renderChapter();
        const sources = [...paragraph(5).querySelectorAll('.book-citation__source')].map(
            (source) => source.textContent,
        );
        expect(sources).toEqual(['[Le Quatrième Sceau - 63-0321]', '[Inconnu - 99-0101]']);
        expect(paragraph(5).querySelector('.paragraph-content')?.textContent).toBe(
            'Il l’a dit. [Le Quatrième Sceau - 63-0321] Voir [Inconnu - 99-0101].',
        );
    });

    it('opens the cited sermon from the keyboard', async () => {
        await renderChapter();
        fireEvent.keyDown(
            screen.getByRole('link', { name: '[Le Quatrième Sceau - 21 mars 1963]' }),
            { key: 'Enter' },
        );
        await waitFor(() =>
            expect(useDocumentTabsStore.getState().tabs.at(-1)).toMatchObject({
                type: 'sermon',
                documentId: '63-0321',
            }),
        );
    });

    it('titles the tab the shared way once the chapter has loaded', async () => {
        await renderChapter(chapterTab({ title: '1:3' }));
        expect(useDocumentTabsStore.getState().tabs[0].title).toBe('L’Âge De L’Église D’Éphèse');
    });
});

describe('BookDocumentView read aloud', () => {
    it('offers the voice when the book is in the library language', async () => {
        await renderChapter();
        expect(screen.getByRole('button', { name: 'Lire à voix haute' })).toBeTruthy();
    });

    it('turns the voice off when the book is shown in another language', async () => {
        await renderChapter(chapterTab({ bookLanguageCode: 'en' }));
        const button = screen.getByRole('button', { name: 'Lecture audio indisponible' });
        expect((button as HTMLButtonElement).disabled).toBe(true);
        expect(button.closest('[data-tts-message]')?.getAttribute('data-tts-message')).toBe(
            'La langue du document ne correspond pas à la langue active (Français). Changez la langue dans les paramètres.',
        );
    });
});

describe('BookDocumentView highlights and search', () => {
    it('draws a saved highlight across styled segments at plain-text offsets', async () => {
        highlights = [
            {
                id: 'h1',
                paragraphIndex: 1,
                startOffset: 4,
                endOffset: 16,
                color: '#ffcc00',
            } as HighlightItem,
        ];
        await renderChapter();
        await waitFor(() => expect(paragraph(1).querySelectorAll('mark').length).toBe(2));
        const marked = [...paragraph(1).querySelectorAll('mark')].map((mark) => mark.textContent);
        expect(marked).toEqual(['vraie', ' Église']);
        expect(api.highlights.getByDocument).toHaveBeenCalledWith(
            buildBookDocumentIdentity(1, 3, 'fr'),
        );
    });

    it('draws a saved highlight across a citation at plain-text offsets', async () => {
        const text = 'Il l’a dit. [Le Quatrième Sceau - 63-0321] Voir [Inconnu - 99-0101].';
        highlights = [
            {
                id: 'h2',
                paragraphIndex: 5,
                startOffset: text.indexOf('dit'),
                endOffset: text.indexOf('Voir') + 'Voir'.length,
                color: '#ffcc00',
            } as HighlightItem,
        ];
        await renderChapter();
        await waitFor(() => expect(paragraph(5).querySelectorAll('mark').length).toBe(3));
        const marked = [...paragraph(5).querySelectorAll('mark')].map((mark) => mark.textContent);
        expect(marked).toEqual(['dit. ', '[Le Quatrième Sceau - 63-0321]', ' Voir']);
        expect(paragraph(5).querySelector('.book-citation__source mark')?.textContent).toBe(
            '[Le Quatrième Sceau - 63-0321]',
        );
    });

    it('finds a word after a citation at its plain-text offset', async () => {
        const tab = chapterTab();
        const text = 'Il l’a dit. [Le Quatrième Sceau - 63-0321] Voir [Inconnu - 99-0101].';
        const start = text.indexOf('Voir');
        useSearchStore.setState({
            documentViewQueries: {
                [getTabKey(tab)]: {
                    term: 'voir',
                    mode: 'exact',
                    documentTitle: tab.title,
                    textContentLength: 0,
                    matches: [],
                    matchedParagraphs: [
                        { paragraphIndex: 5, highlights: [{ start, end: start + 4 }] },
                    ],
                },
            },
        });
        useSearchStore.getState().openSearchBar(getTabKey(tab));
        useSearchStore.getState().requestScrollToMatch(getTabKey(tab), 0, 5);
        await renderChapter(tab);

        await waitFor(() => expect(paragraph(5).querySelector('mark')?.textContent).toBe('Voir'));
    });

    it('takes a search-panel hit by line index and scrolls to it', async () => {
        const tab = chapterTab();
        useSearchStore.setState({
            documentViewQueries: {
                [getTabKey(tab)]: {
                    term: 'nicolaisme',
                    mode: 'exact',
                    documentTitle: tab.title,
                    textContentLength: 0,
                    matches: [],
                    matchedParagraphs: [
                        { paragraphIndex: 4, highlights: [{ start: 14, end: 24 }] },
                    ],
                },
            },
        });
        useSearchStore.getState().openSearchBar(getTabKey(tab));
        useSearchStore.getState().requestScrollToMatch(getTabKey(tab), 0, 4);
        await renderChapter(tab);

        await waitFor(() =>
            expect(paragraph(4).querySelector('mark')?.textContent).toBe('Nicolaïsme'),
        );
        await waitFor(() => expect(scrollToParagraph).toHaveBeenCalledWith(expect.anything(), 4));
    });

    it('scrolls to the line a book link asked for', async () => {
        const identity = buildBookDocumentIdentity(1, 3, 'fr');
        useDocumentTabsStore.setState({
            pendingNavigation: {
                target: identity,
                documentReference: buildParagraphReference(identity, 5, 'fr'),
            },
        });
        await renderChapter();
        await waitFor(() => expect(scrollToParagraph).toHaveBeenCalledWith(expect.anything(), 5));
        await waitFor(() => expect(useDocumentTabsStore.getState().pendingNavigation).toBeNull());
    });
});

describe('BookDocumentView header', () => {
    it('lists the chapter sections and jumps to their line', async () => {
        await renderChapter();
        fireEvent.click(screen.getByRole('button', { name: 'Sections du chapitre' }));
        fireEvent.click(
            await screen.findByText('La Semence Du Nicolaïsme', {
                selector: '.book-section-list__title',
            }),
        );
        await waitFor(() => expect(scrollToParagraph).toHaveBeenCalledWith(expect.anything(), 4));
    });

    it('moves the tab to the next chapter in place', async () => {
        await renderChapter();
        await waitFor(() =>
            expect(
                (screen.getByRole('button', { name: 'Chapitre suivant' }) as HTMLButtonElement)
                    .disabled,
            ).toBe(false),
        );
        fireEvent.click(screen.getByRole('button', { name: 'Chapitre suivant' }));
        expect(useDocumentTabsStore.getState().tabs).toMatchObject([
            {
                bookChapter: 10,
                documentId: '1:10',
                title: 'Résumé Des Âges',
                active: true,
            },
        ]);
    });
    it('moves the tab to the previous chapter in place', async () => {
        await renderChapter();
        await waitFor(() =>
            expect(
                (screen.getByRole('button', { name: 'Chapitre précédent' }) as HTMLButtonElement)
                    .disabled,
            ).toBe(false),
        );
        fireEvent.click(screen.getByRole('button', { name: 'Chapitre précédent' }));
        expect(useDocumentTabsStore.getState().tabs).toMatchObject([
            {
                bookChapter: 2,
                documentId: '1:2',
                title: 'La Vision De Patmos',
                active: true,
            },
        ]);
    });
});

describe('BookDocumentView when the text is missing', () => {
    it('explains it and offers the text download, then shows the chapter once installed', async () => {
        api.books.getChapterContent.mockRejectedValueOnce(
            new Error('Book pack "fr" is not installed'),
        );
        api.books.getInstalledPacks.mockResolvedValueOnce([]);
        useDocumentTabsStore.setState({
            tabs: [chapterTab({ bookChapter: 7, documentId: '1:7' })],
        });
        render(<BookDocumentView />);

        await screen.findByText('Le texte de ce livre n’est pas téléchargé');
        const download = await screen.findByRole('button', { name: /Télécharger \(11.7 Mo\)/ });
        expect(download.classList.contains('ant-btn-primary')).toBe(true);
        fireEvent.click(download);
        expect(api.books.installPack).toHaveBeenCalledWith('fr');
        await screen.findByText(content.chapter.title, { selector: 'h2' });
    });

    it('falls back to a plain download and a percentage when the size is unknown', async () => {
        api.books.getChapterContent.mockRejectedValue(new Error('Book pack "fr" is not installed'));
        api.books.getInstalledPacks.mockResolvedValue([]);
        api.books.getBooks.mockRejectedValue(new Error('db closed'));
        useDocumentTabsStore.setState({
            tabs: [chapterTab({ bookChapter: 7, documentId: '1:7' })],
        });
        render(<BookDocumentView />);

        expect((await screen.findByRole('button', { name: /Télécharger/ })).textContent).toBe(
            'Télécharger',
        );
        act(() => useBooksStore.getState().setPackProgress('fr', 40));
        await screen.findByText('40 %');
    });

    it('follows the download with the same progress and retry as the Books tab', async () => {
        api.books.getChapterContent.mockRejectedValue(new Error('Book pack "fr" is not installed'));
        api.books.getInstalledPacks.mockResolvedValue([]);
        api.books.installPack.mockRejectedValueOnce(new Error('offline'));
        useDocumentTabsStore.setState({
            tabs: [chapterTab({ bookChapter: 7, documentId: '1:7' })],
        });
        render(<BookDocumentView />);
        await screen.findByRole('button', { name: /Télécharger \(11.7 Mo\)/ });

        act(() =>
            useBooksStore.setState({ packStatus: { fr: { state: 'downloading', percentage: 0 } } }),
        );
        await screen.findByText('Préparation…');
        expect(screen.getByRole('progressbar').hasAttribute('aria-valuenow')).toBe(false);
        act(() => useBooksStore.getState().setPackProgress('fr', 50));
        expect(screen.getByRole('progressbar').getAttribute('aria-valuetext')).toBe(
            '5.8 Mo sur 11.7 Mo',
        );
        expect(screen.queryByRole('button', { name: /Télécharger/ })).toBeNull();

        act(() => useBooksStore.getState().markPackFailed('fr', 'offline'));
        screen.getByText('Le téléchargement a échoué.');
        fireEvent.click(screen.getByRole('button', { name: /Réessayer/ }));
        expect(api.books.installPack).toHaveBeenCalledWith('fr');
    });

    it('offers a retry when the chapter cannot be read for another reason', async () => {
        api.books.getChapterContent.mockRejectedValueOnce(new Error('worker crashed'));
        useDocumentTabsStore.setState({
            tabs: [chapterTab({ bookChapter: 8, documentId: '1:8' })],
        });
        render(<BookDocumentView />);

        await screen.findByText('Impossible de charger ce chapitre');
        fireEvent.click(screen.getByRole('button', { name: /Réessayer/ }));
        await screen.findByText(content.chapter.title, { selector: 'h2' });
    });

    it('says so when the chapter does not exist', async () => {
        api.books.getChapterContent.mockResolvedValueOnce(null);
        useDocumentTabsStore.setState({ tabs: [chapterTab({ bookChapter: 99 })] });
        render(<BookDocumentView />);
        await screen.findByText('Ce chapitre est introuvable');
        act(() => undefined);
    });
});

describe('BookDocumentView edition marks', () => {
    const contentOf = (lineIndex: number) =>
        paragraph(lineIndex).querySelector('.paragraph-content')?.textContent;
    const stoneTab = () =>
        chapterTab({ bookId: 2, bookChapter: 60, bookLanguageCode: 'en', documentId: '2:60' });
    let revision = 100;

    // The view caches chapters until a pack install; these tests serve new content for a chapter.
    beforeEach(() => {
        revision += 1;
        useBooksStore.setState({ installedRevision: revision });
    });

    it('shows no line numbers', async () => {
        await renderChapter();
        for (const lineIndex of [1, 2, 3, 4, 5]) {
            expect(paragraph(lineIndex).querySelector('.line-number')?.textContent).toBe('');
        }
    });

    it('marks where printed pages start and turn, outside the paragraph text', async () => {
        content = CHAPTER_THREE_PRINTED;
        await renderChapter();

        const label = paragraph(1).querySelector('.book-page-label');
        expect(label?.getAttribute('data-page')).toBe('p. 66');
        expect(label?.textContent).toBe('');
        const pageBreak = paragraph(1).querySelector('.paragraph-content .book-page-break');
        expect(pageBreak?.getAttribute('data-page')).toBe('67');
        expect(pageBreak?.textContent).toBe('');
        expect(contentOf(1)).toBe('Une vraie Église et une fausse Église.');
        expect(paragraph(5).querySelector('.book-page-label')).toBeNull();
    });

    it('draws a highlight across a page turn at the same offsets', async () => {
        content = CHAPTER_THREE_PRINTED;
        highlights = [
            {
                id: 'h1',
                paragraphIndex: 1,
                startOffset: 10,
                endOffset: 30,
                color: '#ffcc00',
            } as HighlightItem,
        ];
        await renderChapter();

        await waitFor(() =>
            expect(paragraph(1).querySelectorAll('mark').length).toBeGreaterThan(1),
        );
        const marked = [...paragraph(1).querySelectorAll('mark')].map((mark) => mark.textContent);
        expect(marked.join('')).toBe('Une vraie Église et une fausse Église.'.slice(10, 30));
        expect(contentOf(1)).toBe('Une vraie Église et une fausse Église.');
    });

    it('shows the paragraph number an edition prints', async () => {
        content = {
            ...CHAPTER_THREE_PRINTED,
            paragraphs: CHAPTER_THREE_PRINTED.paragraphs.map((p) =>
                p.lineIndex === 5
                    ? { ...p, reference: { ...p.reference!, paragraphNumber: '88' } }
                    : p,
            ),
        };
        await renderChapter();
        expect(paragraph(5).querySelector('.line-number')?.textContent).toBe('88');
        expect(paragraph(5).classList.contains('sermon-paragraph--numbered')).toBe(true);
    });

    it('prints a Stone with its number, its footnoted citations inline and its Reference list', async () => {
        content = STONE_62;
        api.books.getChapters.mockResolvedValue(STONE_CHAPTERS);
        await renderChapter(stoneTab());

        expect(document.querySelector('.sermon-content-header__date')?.textContent).toBe(
            'Spiritual Building Stone No. 62',
        );
        expect(paragraph(1).querySelector('sup')).toBeNull();
        const labels = [...paragraph(1).querySelectorAll('.book-citation')].map((citation) => [
            citation.getAttribute('data-footnote'),
            citation.getAttribute('data-label'),
            citation.textContent,
        ]);
        expect(labels).toEqual([
            ['4', '[Le Quatrième Sceau - March 21, 1963, § 23]', '[Le Quatrième Sceau - 63-0321]'],
            [null, '[Inconnu - January 1, 1999]', '[Inconnu - 99-0101]'],
            ['5', '[Unknown]', ''],
        ]);
        expect(
            screen.getByRole('link', { name: '[Le Quatrième Sceau - March 21, 1963, § 23]' }),
        ).toBeTruthy();
        expect(contentOf(1)).toBe(
            'Il l’a dit. [Le Quatrième Sceau - 63-0321] Voir [Inconnu - 99-0101].',
        );

        const entries = [...document.querySelectorAll('.book-references__entry')].map(
            (entry) => entry.textContent,
        );
        expect(entries).toEqual(['[4] “Le Quatrième Sceau” (63-0321), § 23', '[5] “Unknown”']);
    });

    it('opens the source sermon at the paragraph the Reference list names', async () => {
        content = STONE_62;
        api.books.getChapters.mockResolvedValue(STONE_CHAPTERS);
        await renderChapter(stoneTab());

        fireEvent.click(screen.getByRole('link', { name: '“Le Quatrième Sceau” (63-0321), § 23' }));

        await waitFor(() =>
            expect(useDocumentTabsStore.getState().tabs.at(-1)).toMatchObject({
                type: 'sermon',
                documentId: '63-0321',
            }),
        );
        expect(useDocumentTabsStore.getState().pendingNavigation?.documentReference).toMatchObject({
            kind: 'paragraph',
            paragraphIndex: 23,
        });
    });

    const referenceEntries = () =>
        [...document.querySelectorAll('.book-references__entry')].map((entry) => entry.textContent);

    it('lists only the references a footnote mark in the text points to, as numbered', async () => {
        content = {
            ...STONE_62,
            references: {
                ...STONE_62.references!,
                notes: [
                    ...STONE_62.references!.notes,
                    { n: 6, title: 'Absent', date: null, location: null, raw: '“Absent”, pg. 9' },
                ],
            },
        };
        api.books.getChapters.mockResolvedValue(STONE_CHAPTERS);
        await renderChapter(stoneTab());

        expect(referenceEntries()).toEqual([
            '[4] “Le Quatrième Sceau” (63-0321), § 23',
            '[5] “Unknown”',
        ]);
    });

    it('keeps the whole Reference list of a Stone the layer placed no footnote in', async () => {
        content = {
            ...STONE_62,
            paragraphs: STONE_62.paragraphs.map((line) => ({
                ...line,
                reference: { ...line.reference!, footnotes: [] },
            })),
        };
        api.books.getChapters.mockResolvedValue(STONE_CHAPTERS);
        await renderChapter(stoneTab());

        expect(referenceEntries()).toEqual([
            '[4] “Le Quatrième Sceau” (63-0321), § 23',
            '[5] “Unknown”',
        ]);
        expect(paragraph(1).querySelector('.book-citation')?.getAttribute('data-label')).toBe(
            '[Le Quatrième Sceau - March 21, 1963, § 23]',
        );
    });

    it('hides the Reference list when nothing in the text cites its entries', async () => {
        content = {
            ...STONE_62,
            references: {
                ...STONE_62.references!,
                notes: [
                    { n: 7, title: 'Absent', date: null, location: null, raw: '“Absent”, pg. 9' },
                ],
            },
        };
        api.books.getChapters.mockResolvedValue(STONE_CHAPTERS);
        await renderChapter(stoneTab());

        expect(document.querySelector('.book-references')).toBeNull();
        expect(screen.queryByText('Références')).toBeNull();
    });

    it('writes a reference cut short in the data from the library sermon', async () => {
        content = {
            ...STONE_62,
            references: {
                ...STONE_62.references!,
                notes: [
                    {
                        n: 4,
                        title: 'Le Quatrième Sceau',
                        date: null,
                        location: null,
                        raw: '"Le Quatrième Sceau" (63-03-',
                        sermonId: '63-0321',
                    },
                    {
                        n: 5,
                        title: 'Unknown',
                        date: null,
                        location: null,
                        raw: '"Unknown" (99-01-',
                        sermonId: '99-0101',
                    },
                ],
            },
        };
        api.books.getChapters.mockResolvedValue(STONE_CHAPTERS);
        await renderChapter(stoneTab());

        expect(referenceEntries()).toEqual([
            '[4] "Le Quatrième Sceau" (63-0321)',
            '[5] "Unknown" (99-0101)',
        ]);
    });

    it('writes a reference cut short from the citation its footnote mark stands for', async () => {
        const plain = 'Il l’a dit. [Le Quatrième Sceau - 63-0321] Voir [Inconnu - 99-0101].';
        const cut = (n: number, raw: string) => ({
            n,
            title: null,
            date: null,
            location: null,
            raw,
        });
        content = {
            ...STONE_62,
            references: {
                ...STONE_62.references!,
                notes: [
                    cut(4, '"Le Quatrième Sceau" (63-0321, par. 23'),
                    cut(5, '"Inconnu" (99-01-'),
                    cut(6, '"Perdu" (12-'),
                ],
            },
            paragraphs: STONE_62.paragraphs.map((line) => ({
                ...line,
                reference: {
                    ...line.reference!,
                    footnotes: [
                        { n: 4, start: plain.indexOf('[Le'), end: plain.indexOf(' Voir') },
                        { n: 5, start: plain.indexOf('[Inconnu'), end: plain.length - 1 },
                        { n: 6, start: plain.length, end: plain.length },
                    ],
                },
            })),
        };
        api.books.getChapters.mockResolvedValue(STONE_CHAPTERS);
        await renderChapter(stoneTab());

        expect(referenceEntries()).toEqual([
            '[4] "Le Quatrième Sceau" (63-0321), § 23',
            '[5] "Inconnu" (99-0101)',
            '[6] "Perdu"',
        ]);
        expect(document.querySelector('.book-references__entry a')?.textContent).toBe(
            '"Le Quatrième Sceau" (63-0321), § 23',
        );
        expect(paragraph(1).querySelector('[data-footnote="6"]')?.getAttribute('data-label')).toBe(
            '[Perdu]',
        );
    });

    const withPlace = (location: string, translationId = 3) => {
        useSermonStore.setState({ sermons: [{ ...sermon, translationId }] });
        const [quatrieme, unknown] = STONE_62.references!.notes;
        content = {
            ...STONE_62,
            references: {
                ...STONE_62.references!,
                notes: [
                    { ...quatrieme, location, raw: `“Le Quatrième Sceau” (63-0321), ${location}` },
                    unknown,
                ],
            },
        };
    };

    const openedParagraph = async (name: string) => {
        fireEvent.click(screen.getByRole('link', { name }));
        await waitFor(() =>
            expect(useDocumentTabsStore.getState().tabs.at(-1)).toMatchObject({
                type: 'sermon',
                documentId: '63-0321',
            }),
        );
        return useDocumentTabsStore.getState().pendingNavigation?.documentReference;
    };

    it.each([
        ['pg. 44', 3],
        ['Q-No. 379', 3],
        ['Church Age Book pg. 43-45 / par. 23', 3],
        ['par. E-23', 3],
        ['par. 23', 1],
        ['par. 23', 9],
    ])(
        'shows no place for %j in a French translation %i sermon and opens it at its start',
        async (location, translationId) => {
            withPlace(location, translationId);
            api.books.getChapters.mockResolvedValue(STONE_CHAPTERS);
            await renderChapter(stoneTab());

            expect(referenceEntries()[0]).toBe('[4] “Le Quatrième Sceau” (63-0321)');
            expect(paragraph(1).querySelector('.book-citation')?.getAttribute('data-label')).toBe(
                '[Le Quatrième Sceau - March 21, 1963]',
            );
            await openedParagraph('[Le Quatrième Sceau - March 21, 1963]');
            expect(useDocumentTabsStore.getState().pendingNavigation).toMatchObject({
                atStart: true,
            });
        },
    );

    it('shows and opens the same place for an entry with no date, from its footnoted citation', async () => {
        const [quatrieme, unknown] = STONE_62.references!.notes;
        content = {
            ...STONE_62,
            references: {
                ...STONE_62.references!,
                notes: [
                    {
                        ...quatrieme,
                        date: null,
                        sermonId: undefined,
                        raw: '“Le Quatrième Sceau”, par. 23',
                    },
                    unknown,
                ],
            },
        };
        api.books.getChapters.mockResolvedValue(STONE_CHAPTERS);
        await renderChapter(stoneTab());

        expect(referenceEntries()[0]).toBe('[4] “Le Quatrième Sceau”, § 23');
        expect(await openedParagraph('[Le Quatrième Sceau - March 21, 1963, § 23]')).toMatchObject({
            kind: 'paragraph',
            paragraphIndex: 23,
        });
        expect(useDocumentTabsStore.getState().pendingNavigation?.atStart).toBeUndefined();
    });

    it('opens a French SHP sermon at the "E" paragraph the Reference list names', async () => {
        withPlace('par. E-23', 2);
        api.books.getChapters.mockResolvedValue(STONE_CHAPTERS);
        await renderChapter(stoneTab());

        expect(referenceEntries()[0]).toBe('[4] “Le Quatrième Sceau” (63-0321), § 23');
        expect(await openedParagraph('“Le Quatrième Sceau” (63-0321), § 23')).toMatchObject({
            kind: 'paragraph',
            paragraphIndex: 23,
        });
    });

    const stone101A = (text: string): BookChapterContent => {
        const plain = 'Il a dit. [Dédicace - 62-1111]';
        return {
            ...STONE_62,
            references: {
                ...STONE_62.references!,
                notes: [
                    {
                        n: 1,
                        title: 'Hébreux, Questions & réponses Part I',
                        date: '57-0925',
                        location: 'par. 163-177',
                        raw: '"Hébreux, Questions & réponses Part I" (25-09-57), par. 163-177',
                    },
                    { n: 2, title: null, date: null, location: null, raw: '"Dédicace" (11-11-' },
                ],
            },
            paragraphs: [
                {
                    lineIndex: 1,
                    kind: 'text',
                    content: text,
                    reference: {
                        pageStart: false,
                        pageBreaks: [],
                        footnotes: [
                            { n: 1, start: 2, end: 2 },
                            { n: 2, start: plain.length, end: plain.length },
                        ],
                    },
                },
            ],
        };
    };

    it('lists fr Stone 101A with its date as a sermon code and its cut-short entry completed', async () => {
        content = stone101A('Il a dit. ~[Dédicace - 62-1111]~');
        api.books.getChapters.mockResolvedValue(STONE_CHAPTERS);
        await renderChapter(stoneTab());

        expect(referenceEntries()).toEqual([
            '[1] "Hébreux, Questions & réponses Part I" (57-0925), § 163-177',
            '[2] "Dédicace" (62-1111)',
        ]);
    });

    it('shows a cut-short entry nothing completes as its closed title alone', async () => {
        content = stone101A('Il a dit. ~[Pourquoi - 62-1111]~');
        api.books.getChapters.mockResolvedValue(STONE_CHAPTERS);
        await renderChapter(stoneTab());

        expect(referenceEntries()[1]).toBe('[2] "Dédicace"');
    });

    it('opens the sermon of a footnoted citation at the paragraph its Reference entry names', async () => {
        content = STONE_62;
        api.books.getChapters.mockResolvedValue(STONE_CHAPTERS);
        await renderChapter(stoneTab());

        fireEvent.keyDown(
            screen.getByRole('link', { name: '[Le Quatrième Sceau - March 21, 1963, § 23]' }),
            { key: 'Enter' },
        );

        await waitFor(() =>
            expect(useDocumentTabsStore.getState().tabs.at(-1)).toMatchObject({
                type: 'sermon',
                documentId: '63-0321',
            }),
        );
        expect(useDocumentTabsStore.getState().pendingNavigation?.documentReference).toMatchObject({
            kind: 'paragraph',
            paragraphIndex: 23,
        });
    });

    it('keeps the plain-text offsets of a footnoted citation for a highlight across it', async () => {
        content = STONE_62;
        api.books.getChapters.mockResolvedValue(STONE_CHAPTERS);
        const text = 'Il l’a dit. [Le Quatrième Sceau - 63-0321] Voir [Inconnu - 99-0101].';
        highlights = [
            {
                id: 'h3',
                paragraphIndex: 1,
                startOffset: text.indexOf('dit'),
                endOffset: text.indexOf('Voir') + 4,
                color: '#ffcc00',
            } as HighlightItem,
        ];
        await renderChapter(stoneTab());

        await waitFor(() => expect(paragraph(1).querySelectorAll('mark').length).toBe(3));
        expect([...paragraph(1).querySelectorAll('mark')].map((mark) => mark.textContent)).toEqual([
            'dit. ',
            '[Le Quatrième Sceau - 63-0321]',
            ' Voir',
        ]);
    });
});

describe('BookDocumentView page picker', () => {
    const GO_TO_PAGE = /^Aller à la page/;
    const printedChapters = CHURCH_AGES_CHAPTERS.map((chapter) =>
        chapter.chapter === 3
            ? { ...chapter, pdf: { displayNumber: '3', startPage: '66', endPage: '67' } }
            : chapter.chapter === 10
              ? { ...chapter, pdf: { displayNumber: '10', startPage: '366', endPage: '381' } }
              : chapter,
    );
    const chapterTen: BookChapterContent = {
        ...CHAPTER_THREE_PRINTED,
        chapter: printedChapters[4],
        paragraphs: [
            {
                lineIndex: 1,
                kind: 'text',
                content: 'Le résumé des âges.',
                reference: { page: '366', pageStart: true, pageBreaks: [], footnotes: [] },
            },
            {
                lineIndex: 2,
                kind: 'text',
                content: 'Il en est ainsi, jusqu’à la fin.',
                reference: {
                    page: '366',
                    pageStart: false,
                    pageBreaks: [{ offset: 6, page: '367' }],
                    footnotes: [],
                },
            },
        ],
    };
    let revision = 1000;

    beforeEach(() => {
        revision += 1;
        useBooksStore.setState({ installedRevision: revision });
        content = CHAPTER_THREE_PRINTED;
        api.books.getChapters.mockResolvedValue(printedChapters);
        api.books.getChapterContent.mockImplementation(
            async (_bookId: number, languageCode: string, chapter: number) =>
                chapter === 10
                    ? chapterTen
                    : { ...content, book: { ...content.book, languageCode } },
        );
    });

    async function openPicker() {
        fireEvent.click(await screen.findByRole('button', { name: GO_TO_PAGE }));
        return screen.findByRole('dialog');
    }

    function typePage(dialog: HTMLElement, text: string) {
        const input = within(dialog).getByRole('textbox', { name: 'Numéro de page' });
        fireEvent.change(input, { target: { value: text } });
        fireEvent.submit(input.closest('form')!);
    }

    it('shows the current printed page in the header and lists the chapter pages', async () => {
        const pageTurnLowerDown = vi
            .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
            .mockImplementation(function (this: HTMLElement) {
                const top = this.classList.contains('book-page-break') ? 400 : 0;
                return { top, bottom: top + 20, left: 0, right: 0, height: 20 } as DOMRect;
            });
        onTestFinished(() => pageTurnLowerDown.mockRestore());
        await renderChapter();
        const button = await screen.findByRole('button', { name: GO_TO_PAGE });
        await waitFor(() => expect(button.textContent).toBe('p. 66'));
        expect(button.getAttribute('aria-label')).toBe('Aller à la page (p. 66)');
        expect(button.querySelector('.anticon')).toBeNull();

        const dialog = await openPicker();
        const pages = within(dialog)
            .getAllByRole('button', { name: /^p\. / })
            .map((page) => [page.textContent, page.getAttribute('aria-current')]);
        expect(pages).toEqual([
            ['66', 'page'],
            ['67', null],
        ]);
        expect(dialog.textContent).toContain('pp. 66–67');
        expect(dialog.textContent).toContain('Toute page du livre, de 66 à 381');
        await waitFor(() =>
            expect(document.activeElement).toBe(
                within(dialog).getByRole('textbox', { name: 'Numéro de page' }),
            ),
        );
    });

    it('lands on a page that turns inside a paragraph and flashes its mark', async () => {
        await renderChapter();
        const dialog = await openPicker();
        fireEvent.click(within(dialog).getByRole('button', { name: 'p. 67' }));

        await waitFor(() =>
            expect(
                paragraph(1)
                    .querySelector('.book-page-break[data-page="67"]')
                    ?.classList.contains('book-page-break--flash'),
            ).toBe(true),
        );
    });

    it('lands on the line a page starts with when the number is typed', async () => {
        await renderChapter();
        typePage(await openPicker(), '66');
        await waitFor(() =>
            expect(paragraph(1).classList.contains('paragraph-highlight-blink')).toBe(true),
        );
    });

    it('opens the chapter of a page further in the book and lands on that page', async () => {
        await renderChapter();
        typePage(await openPicker(), 'p. 367');

        await waitFor(() =>
            expect(useDocumentTabsStore.getState().tabs[0]).toMatchObject({
                bookChapter: 10,
                documentId: '1:10',
            }),
        );
        await screen.findByText(chapterTen.paragraphs[0].content);
        await waitFor(() =>
            expect(
                paragraph(2)
                    .querySelector('.book-page-break[data-page="367"]')
                    ?.classList.contains('book-page-break--flash'),
            ).toBe(true),
        );
        expect(useDocumentTabsStore.getState().pendingNavigation).toBeNull();
        expect(scrollToParagraph).not.toHaveBeenCalled();
    });

    it('keeps the landing spot when the saved reading position arrives after it', async () => {
        const layout = [
            vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(5000),
            vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600),
            vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
                this: HTMLElement,
            ) {
                const top = this.matches('.book-page-break[data-page="367"]')
                    ? 900 - (this.closest('#page-container')?.scrollTop ?? 0)
                    : 0;
                return { top, bottom: top + 20, left: 0, right: 0, height: 20 } as DOMRect;
            }),
        ];
        onTestFinished(() => layout.forEach((spy) => spy.mockRestore()));
        let savedPositionArrives = () => {};
        api.documents.getReadingPosition.mockImplementation(
            () => new Promise((resolve) => (savedPositionArrives = () => resolve(null))),
        );
        await renderChapter();
        typePage(await openPicker(), '367');

        const container = () => document.getElementById('page-container')!;
        await waitFor(() => expect(container().scrollTop).toBe(900 - 48));
        await waitFor(() => expect(useDocumentTabsStore.getState().pendingNavigation).toBeNull());
        await act(async () => savedPositionArrives());
        await new Promise((resolve) => setTimeout(resolve, 50));
        expect(container().scrollTop).toBe(900 - 48);
    });

    it('explains a page that is not in the book, with the pages it has', async () => {
        await renderChapter();
        const dialog = await openPicker();

        typePage(dialog, '400');
        expect(within(dialog).getByRole('alert').textContent).toBe(
            'La page 400 n’est pas dans ce livre. Choisissez une page de 66 à 381.',
        );
        typePage(dialog, 'abc');
        expect(within(dialog).getByRole('alert').textContent).toBe(
            'Saisissez un numéro de page de 66 à 381.',
        );
        typePage(dialog, '');
        expect(within(dialog).getByRole('alert')).toBeTruthy();
        expect(useDocumentTabsStore.getState().tabs[0].bookChapter).toBe(3);
        expect(screen.getByRole('dialog')).toBeTruthy();
    });

    it('still takes a page number in a chapter the edition prints without pages', async () => {
        content = CHAPTER_THREE;
        await renderChapter();
        const dialog = await openPicker();
        expect(dialog.textContent).toContain('Ce chapitre n’a pas de pages imprimées');
        const button = screen.getByRole('button', { name: 'Aller à la page' });
        expect(button.textContent).toBe('Page');
        expect(button.querySelector('.anticon')).toBeNull();
    });

    it('has no page button without the edition data', async () => {
        content = CHAPTER_THREE;
        api.books.getChapters.mockResolvedValue(CHURCH_AGES_CHAPTERS);
        await renderChapter();
        await waitFor(() => expect(api.books.getChapters).toHaveBeenCalled());
        expect(screen.queryByRole('button', { name: GO_TO_PAGE })).toBeNull();
    });

    it('has no page button for the Building Stones, whose pages restart in every stone', async () => {
        content = STONE_62;
        api.books.getChapters.mockResolvedValue([
            { ...STONE_CHAPTERS[0], pdf: { displayNumber: '62', startPage: '1', endPage: '4' } },
        ]);
        await renderChapter(
            chapterTab({ bookId: 2, bookChapter: 60, bookLanguageCode: 'en', documentId: '2:60' }),
        );
        await waitFor(() => expect(api.books.getChapters).toHaveBeenCalled());
        expect(screen.queryByRole('button', { name: GO_TO_PAGE })).toBeNull();
    });
});
