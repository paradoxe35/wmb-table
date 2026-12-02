// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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
vi.mock('@renderer/utils/scroll-to-paragraph', () => ({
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
    translationId: 9,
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
        const link = screen.getByRole('link', { name: '[Le Quatrième Sceau - 63-0321]' });
        expect(paragraph(5).querySelector('.book-citation--unavailable')?.textContent).toBe(
            '[Inconnu - 99-0101]',
        );

        fireEvent.click(link);
        await waitFor(() =>
            expect(useDocumentTabsStore.getState().tabs.at(-1)).toMatchObject({
                type: 'sermon',
                documentId: '63-0321',
                translationId: 9,
                languageCode: 'fr',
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
        screen.getByText('40 %');
    });

    it('follows the download with the same progress and retry as the Books tab', async () => {
        api.books.getChapterContent.mockRejectedValue(new Error('Book pack "fr" is not installed'));
        api.books.getInstalledPacks.mockResolvedValue([]);
        api.books.installPack.mockRejectedValueOnce(new Error('offline'));
        useDocumentTabsStore.setState({
            tabs: [chapterTab({ bookChapter: 7, documentId: '1:7' })],
        });
        render(<BookDocumentView />);
        await screen.findByText('Le texte de ce livre n’est pas téléchargé');

        act(() =>
            useBooksStore.setState({ packStatus: { fr: { state: 'downloading', percentage: 0 } } }),
        );
        expect(screen.getByRole('progressbar').hasAttribute('aria-valuenow')).toBe(false);
        screen.getByText('Préparation…');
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

    it('prints a Stone with its number, its footnotes and its Reference list', async () => {
        content = STONE_62;
        api.books.getChapters.mockResolvedValue(STONE_CHAPTERS);
        await renderChapter(stoneTab());

        expect(document.querySelector('.sermon-content-header__date')?.textContent).toBe(
            'Spiritual Building Stone No. 62',
        );
        const footnote = paragraph(1).querySelector('.book-footnote[data-footnote="4"]');
        expect(footnote?.querySelector('.book-footnote__source')?.textContent).toBe(
            '[Le Quatrième Sceau - 63-0321]',
        );
        expect(footnote?.getAttribute('title')).toBe('“Le Quatrième Sceau” (63-0321), par. 23');
        expect(paragraph(1).querySelector('.book-footnote[data-footnote="5"]')?.textContent).toBe(
            '',
        );
        expect(paragraph(1).querySelector('.book-citation--unavailable')?.textContent).toBe(
            '[Inconnu - 99-0101]',
        );
        expect(contentOf(1)).toBe(
            'Il l’a dit. [Le Quatrième Sceau - 63-0321] Voir [Inconnu - 99-0101].',
        );

        const entries = [...document.querySelectorAll('.book-references__entry')].map(
            (entry) => entry.textContent,
        );
        expect(entries).toEqual([
            '[4] “Le Quatrième Sceau” (63-0321), par. 23',
            '[5] “Unknown”, pg. 44',
        ]);
    });

    it('opens the source sermon at the paragraph the Reference list names', async () => {
        content = STONE_62;
        api.books.getChapters.mockResolvedValue(STONE_CHAPTERS);
        await renderChapter(stoneTab());

        fireEvent.click(
            screen.getByRole('link', { name: '“Le Quatrième Sceau” (63-0321), par. 23' }),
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
});
