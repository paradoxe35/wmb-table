// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { message } from 'antd';
import type { BookChapterSummary, BookSummary } from '@shared/books.types';

const openDocumentRequest = vi.fn();
const setPendingNavigation = vi.fn();

vi.mock('@renderer/hooks/index', () => ({
    buildPendingNavigation: vi.fn(),
    useDocumentPresentation: () => ({ buildOpenRequest: vi.fn() }),
    useOpenDocumentRequest: () => openDocumentRequest,
}));
vi.mock('@renderer/stores', () => ({
    useDocumentTabsStore: (select: (state: unknown) => unknown) => select({ setPendingNavigation }),
    useSermonsById: () => ({}),
}));

const { openBookWmbLink, formatBookChapterHeading } = await import('@renderer/hooks/book-wmb-link');
const { useWmbLinkNavigate } = await import('@renderer/hooks/use-wmb-link');
const { resolveBookFromWmb } = await import('@renderer/components/wmb-reference/resolvers');

const CHURCH_AGES: BookSummary = {
    bookId: 1,
    slug: 'church-ages',
    title: 'Exposé Des Sept Âges De L’Église',
    languageCode: 'fr',
    chapterName: 'Chapitre',
    shortChapterName: null,
    chapterCount: 11,
    isFallback: false,
    pack: { languageCode: 'fr', fileName: 'index-books-fr.zip', fileSize: 1, installed: true },
};
const CHAPTERS: BookChapterSummary[] = [
    { chapter: 0, label: '', title: 'Introduction', sections: [] },
    { chapter: 2, label: '2', title: 'La Vision De Patmos', sections: [] },
];

const books = {
    getBooks: vi.fn(async () => [CHURCH_AGES]),
    getChapters: vi.fn(async () => CHAPTERS),
    getChapterContent: vi.fn(async () => ({
        book: CHURCH_AGES,
        chapter: CHAPTERS[1],
        paragraphs: [
            {
                lineIndex: 4,
                kind: 'text',
                content: 'Le *Saint-Esprit* révèle ^Apoc. 1.10^.',
                reference: { page: '41', pageStart: false, pageBreaks: [], footnotes: [] },
            },
            { lineIndex: 5, kind: 'text', content: 'Sans repère.' },
        ],
    })),
};

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal('api', { books });
});

afterEach(() => {
    vi.unstubAllGlobals();
});

describe('formatBookChapterHeading', () => {
    it.each([
        [
            { chapterName: 'Chapter', shortChapterName: null },
            { label: '3', title: 'X' },
            'Chapter 3',
        ],
        [
            { chapterName: 'Spiritual Building Stone', shortChapterName: 'Stone' },
            { label: '12', title: 'X' },
            'Stone 12',
        ],
        [
            { chapterName: 'Chapter', shortChapterName: null },
            { label: '', title: 'Introduction' },
            'Introduction',
        ],
        [undefined, { label: '4', title: 'X' }, '4'],
    ])('formats %j %j as %s', (book, chapter, expected) => {
        expect(formatBookChapterHeading(book, chapter)).toBe(expected);
    });
});

describe('openBookWmbLink', () => {
    it('opens the chapter as a book tab and scrolls to the line', async () => {
        await openBookWmbLink(
            { type: 'book', bookId: 1, languageCode: 'fr', chapter: 2, line: 4 },
            { openDocumentRequest, setPendingNavigation },
        );

        const identity = {
            documentType: 'book',
            bookId: 1,
            bookChapter: 2,
            bookLanguageCode: 'fr',
        };
        expect(books.getChapters).toHaveBeenCalledWith(1, 'fr');
        expect(setPendingNavigation).toHaveBeenCalledWith({
            target: identity,
            documentReference: {
                kind: 'paragraph',
                paragraphIndex: 4,
                languageCode: 'fr',
                textSnippet: undefined,
                documentIdentity: identity,
            },
        });
        expect(openDocumentRequest).toHaveBeenCalledWith({
            title: 'La Vision De Patmos',
            ...identity,
        });
        expect(setPendingNavigation.mock.invocationCallOrder[0]).toBeLessThan(
            openDocumentRequest.mock.invocationCallOrder[0],
        );
    });

    it('opens a chapter link without a line at its start', async () => {
        await openBookWmbLink(
            { type: 'book', bookId: 1, languageCode: 'fr', chapter: 0 },
            { openDocumentRequest, setPendingNavigation },
        );

        expect(setPendingNavigation).not.toHaveBeenCalled();
        expect(openDocumentRequest).toHaveBeenCalledWith(
            expect.objectContaining({
                title: 'Introduction',
                bookChapter: 0,
            }),
        );
    });

    it.each([
        [
            'a chapter the book does not have',
            { bookId: 1, languageCode: 'fr', chapter: 13 },
            CHAPTERS,
        ],
        ['a book the language does not have', { bookId: 2, languageCode: 'xx', chapter: 2 }, []],
    ])('says it cannot find %s instead of opening an empty tab', async (_, ref, chapters) => {
        books.getChapters.mockResolvedValueOnce(chapters);
        const warning = vi.spyOn(message, 'warning').mockImplementation(() => undefined as never);

        await openBookWmbLink(
            { type: 'book', ...ref },
            { openDocumentRequest, setPendingNavigation },
        );

        expect(openDocumentRequest).not.toHaveBeenCalled();
        expect(setPendingNavigation).not.toHaveBeenCalled();
        expect(warning).toHaveBeenCalledWith(
            expect.objectContaining({
                content: 'Ce passage du livre est introuvable dans la bibliothèque.',
            }),
        );
    });

    it('still opens the chapter when the catalogue cannot be read', async () => {
        books.getBooks.mockRejectedValueOnce(new Error('db closed'));

        await openBookWmbLink(
            { type: 'book', bookId: 2, languageCode: 'en', chapter: 5, line: 1 },
            { openDocumentRequest, setPendingNavigation },
        );

        expect(openDocumentRequest).toHaveBeenCalledWith(
            expect.objectContaining({ title: '2:5', documentType: 'book', bookId: 2 }),
        );
    });
});

describe('useWmbLinkNavigate', () => {
    it('handles a book link through useOpenDocumentRequest', async () => {
        const { result } = renderHook(() => useWmbLinkNavigate());

        expect(result.current('wmb://book/1/fr/2/4')).toBe(true);
        await flush();

        expect(openDocumentRequest).toHaveBeenCalledWith(
            expect.objectContaining({
                documentType: 'book',
                bookChapter: 2,
                bookLanguageCode: 'fr',
            }),
        );
        expect(setPendingNavigation).toHaveBeenCalledWith(
            expect.objectContaining({
                documentReference: expect.objectContaining({ paragraphIndex: 4 }),
            }),
        );
    });

    it('refuses a malformed book link', () => {
        const { result } = renderHook(() => useWmbLinkNavigate());

        expect(result.current('wmb://book/one/fr/2')).toBe(false);
        expect(openDocumentRequest).not.toHaveBeenCalled();
    });
});

describe('resolveBookFromWmb', () => {
    it('previews the linked line as plain text', async () => {
        const content = await resolveBookFromWmb({
            type: 'book',
            bookId: 1,
            languageCode: 'fr',
            chapter: 2,
            line: 4,
        });

        expect(content).toEqual({
            type: 'book',
            bookTitle: 'Exposé Des Sept Âges De L’Église',
            chapterHeading: 'Chapitre 2',
            chapterTitle: 'La Vision De Patmos',
            citation: 'p. 41',
            hasLine: true,
            lineText: 'Le Saint-Esprit révèle Apoc. 1.10.',
            textInstalled: true,
        });
    });

    it('does not read the chapter when its text is not downloaded', async () => {
        books.getBooks.mockResolvedValueOnce([
            { ...CHURCH_AGES, pack: { ...CHURCH_AGES.pack, installed: false } },
        ]);

        const content = await resolveBookFromWmb({
            type: 'book',
            bookId: 1,
            languageCode: 'fr',
            chapter: 2,
            line: 4,
        });

        expect(books.getChapterContent).not.toHaveBeenCalled();
        expect(content).toMatchObject({ lineText: null, textInstalled: false });
    });

    it('shows no line text for a line that is not in the chapter', async () => {
        const content = await resolveBookFromWmb({
            type: 'book',
            bookId: 1,
            languageCode: 'fr',
            chapter: 2,
            line: 99,
        });

        expect(content).toMatchObject({
            citation: null,
            hasLine: true,
            lineText: null,
            textInstalled: true,
        });
    });

    it('cites nothing for a line the edition has no data for', async () => {
        const content = await resolveBookFromWmb({
            type: 'book',
            bookId: 1,
            languageCode: 'fr',
            chapter: 2,
            line: 5,
        });

        expect(content).toMatchObject({ citation: null, lineText: 'Sans repère.' });
    });
});
