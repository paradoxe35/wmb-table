import { vi } from 'vitest';
import type { BibleSearchResult, BibleVersionInfo, TantivySearchResult } from '@shared/types';
import type { BookSearchHit, BookSearchResult, BookSummary } from '@shared/books.types';

export const LOUIS_SEGOND: BibleVersionInfo = {
    langCode: 'fr',
    abbreviation: 'LSG',
    name: 'Louis Segond',
    available: true,
};

export function sermonResult(query: string, total = 1): TantivySearchResult {
    return {
        query,
        total,
        totalIsExact: true,
        hits: [
            {
                sermonId: '63-0318',
                translationId: 1,
                languageCode: 'fr',
                title: 'Le Premier Sceau',
                paragraphIndex: 12,
                hitCount: 1,
                score: 1,
                snippets: [
                    {
                        paragraphIndex: 12,
                        matchIndex: 0,
                        snippet: `Le ${query} est venu.`,
                        highlights: [{ start: 3, end: 3 + query.length }],
                    },
                ],
            },
        ],
    };
}

export function bibleResult(
    query: string,
    { total = 2, pageNumber = 1 }: { total?: number; pageNumber?: number } = {},
): BibleSearchResult {
    const verse = (id: string, verseNumber: string, content: string, chapter = '3') => ({
        item: {
            id,
            bookName: 'Jean',
            book: 'jhn',
            testament: 'N',
            chapter,
            verse: verseNumber,
            content,
        },
        matches: [],
        refIndex: 0,
    });
    return {
        end: total <= 20,
        itemsPerPage: 20,
        query,
        pageNumber,
        total,
        data: [
            verse('v1', '16', 'Car Dieu a tant aimé le monde.'),
            verse('v2', '5', "Si un homme ne naît d'eau et d'Esprit, il ne peut entrer."),
            verse('v3', '1', 'Au commencement était la Parole.', '1'),
        ].slice(0, Math.min(3, total)),
    };
}

export function bookHit(overrides: Partial<BookSearchHit> = {}): BookSearchHit {
    return {
        bookId: 1,
        bookTitle: 'Exposé Des Sept Âges De L’Église',
        languageCode: 'fr',
        chapter: 3,
        chapterLabel: '3',
        chapterTitle: 'L’Âge De L’Église D’Éphèse',
        sectionTitle: 'La Ville D’Éphèse',
        score: 2,
        hitCount: 3,
        lines: [
            {
                lineIndex: 14,
                kind: 'text',
                snippet: "Le Saint-Esprit parle à l'Église.",
                highlights: [{ start: 3, end: 15 }],
                sectionTitle: 'La Ville D’Éphèse',
            },
            {
                lineIndex: 40,
                kind: 'text',
                snippet: 'Le messager reçut le Saint-Esprit.',
                highlights: [{ start: 21, end: 33 }],
                sectionTitle: 'Le Messager',
            },
            {
                lineIndex: 52,
                kind: 'text',
                snippet: 'Le Saint-Esprit encore.',
                highlights: [{ start: 3, end: 15 }],
                sectionTitle: 'Le Messager',
            },
        ],
        ...overrides,
    };
}

export function bookResult(
    query: string,
    overrides: Partial<BookSearchResult> = {},
): BookSearchResult {
    return {
        hits: [bookHit()],
        total: 1,
        page: 1,
        query,
        mode: 'exact',
        missingPackLanguages: [],
        ...overrides,
    };
}

export const BOOKS: BookSummary[] = [
    {
        bookId: 1,
        slug: 'church-ages',
        title: 'Exposé Des Sept Âges De L’Église',
        languageCode: 'fr',
        chapterName: 'Chapitre',
        shortChapterName: null,
        chapterCount: 11,
        isFallback: false,
        pack: { languageCode: 'fr', fileName: 'index-books-fr.zip', fileSize: 1, installed: true },
    },
    {
        bookId: 2,
        slug: 'spiritual-building-stones',
        title: 'Pierres de Construction Spirituelle',
        languageCode: 'fr',
        chapterName: 'Pierre De Construction Spirituelle',
        shortChapterName: 'Pierre',
        chapterCount: 174,
        isFallback: false,
        pack: { languageCode: 'fr', fileName: 'index-books-fr.zip', fileSize: 1, installed: true },
    },
];

export function createApi() {
    return {
        search: {
            searchText: vi.fn(async (_lang: string, query: string) => sermonResult(query)),
            getSuggestions: vi.fn(async () => []),
            addSuggestion: vi.fn(async () => undefined),
        },
        bible: {
            search: vi.fn(async (query: string) => bibleResult(query)),
            downloadVersion: vi.fn(() => new Promise(() => undefined)),
        },
        books: {
            search: vi.fn(async (_lang: string | null, query: string) => bookResult(query)),
            getBooks: vi.fn(async () => BOOKS),
        },
    };
}
