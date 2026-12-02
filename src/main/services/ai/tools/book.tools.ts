import { z } from 'zod';
import * as booksRepo from '@main/database/repositories/books.repository';
import * as booksService from '@main/services/books/books.service';
import * as bookSearchService from '@main/services/books/book-search.service';
import * as tantivyService from '@main/services/tantivy.service';
import { bookMarkupToPlainText } from '@shared/book-markup';
import {
    formatBookLineSource,
    getBookCitationStyle,
    getChapterCitationNumber,
    type BookCitationContext,
} from '@shared/book-citation';
import type {
    BookChapterSummary,
    BookInfo,
    BookReferenceNote,
    BookSearchHit,
} from '@shared/books.types';
import type { HighlightRange, SearchMode } from '@shared/types';
import { tokenizeQuery } from '@shared/searchable';
import { buildBookWmbLink } from '@shared/wmb-link';
import { annotateBookLineForModel } from './book-tool-citations';
import type {
    AiToolDefinition,
    BookContentToolResponse,
    BookSearchToolHit,
    BookSearchToolResponse,
} from './types';
import {
    encodeSearchCursor,
    ensureSameField,
    parseSearchCursor,
    searchLimitSchema,
    toolSearchLimitSchema,
} from './search-pagination';

const MATCHES_PER_CHAPTER = 3;
const SNIPPET_MAX_CHARS = 300;
const CONTENT_MAX_CHARS = 12_000;
const DOWNLOAD_HINT =
    'Tell the user to download it from the Livres (Books) tab; book text is never downloaded automatically.';

const bookIdSchema = z
    .number()
    .int()
    .describe('1 = An Exposition of the Seven Church Ages, 2 = Spiritual Building Stones');
const languageCodeSchema = z
    .string()
    .optional()
    .describe('Book language code (defaults to the content language, with an English fallback)');
const chapterSchema = z
    .number()
    .int()
    .min(0)
    .describe('The `chapter` value from getBookChapters or searchBooks, not the chapter label');

const bookSearchCursorSchema = z.object({
    kind: z.literal('searchBooks'),
    query: z.string().min(2),
    languageCode: z.string().min(1),
    mode: z.enum(['exact', 'all', 'any']),
    limit: searchLimitSchema,
    page: z.number().int().min(1),
});

type BookSearchPage = z.infer<typeof bookSearchCursorSchema>;

const bookSearchInputSchema = z
    .object({
        query: z.string().min(2).optional(),
        languageCode: languageCodeSchema,
        mode: z.enum(['exact', 'all', 'any']).optional(),
        limit: toolSearchLimitSchema,
        cursor: z.string().min(1).optional(),
    })
    .refine((value) => Boolean(value.query || value.cursor), {
        message: 'Either query or cursor is required.',
        path: ['query'],
    });

type ToolError = { error: string };

interface ResolvedBook {
    info: BookInfo;
    isFallback: boolean;
    textInstalled: boolean;
}

function resolveLibraryLanguage(
    explicit: string | undefined,
    defaultLanguage: string,
): string | ToolError {
    const languageCode = explicit?.trim();
    if (!languageCode) return defaultLanguage;
    if (booksRepo.getBookLanguage(languageCode)) return languageCode;
    return {
        error: `Language "${languageCode}" has no books. Pass a language code such as "en" or "fr", or omit languageCode to use the content language.`,
    };
}

function resolveBook(bookId: number, libraryLanguage: string): ResolvedBook | ToolError {
    const isSupported = (booksRepo.SUPPORTED_BOOK_IDS as readonly number[]).includes(bookId);
    const language = isSupported ? booksService.resolveBookLanguage(bookId, libraryLanguage) : null;
    const info = language && booksService.getBookInfo(bookId, language.languageCode);
    if (!language || !info) {
        return {
            error: `Book ${bookId} not found. Use getBooks: 1 is An Exposition of the Seven Church Ages and 2 is Spiritual Building Stones.`,
        };
    }
    return {
        info,
        isFallback: language.isFallback,
        textInstalled: tantivyService.isBookIndexInstalled(language.languageCode),
    };
}

function packMissingError(book: BookInfo): ToolError & { packMissing: true; languageCode: string } {
    return {
        error: `The text of "${book.title}" in "${book.languageCode}" is not downloaded. ${DOWNLOAD_HINT}`,
        packMissing: true,
        languageCode: book.languageCode,
    };
}

function formatChapterName(
    book: Pick<BookInfo, 'chapterName' | 'shortChapterName'> | null,
    chapter: Pick<BookChapterSummary, 'label' | 'title'>,
): string {
    if (!chapter.label || !book) return chapter.label || chapter.title;
    return [book.shortChapterName || book.chapterName, chapter.label].filter(Boolean).join(' ');
}

function resolveSearchPage(input: {
    query?: string;
    languageCode: string;
    explicitLanguageCode?: string;
    mode?: SearchMode;
    limit?: number;
    cursor?: string;
}): BookSearchPage | ToolError {
    const explicitQuery = input.query?.trim() || undefined;

    if (!input.cursor) {
        if (!explicitQuery || explicitQuery.length < 2) {
            return {
                error: 'A query of at least 2 characters is required when no cursor is provided.',
            };
        }
        return {
            kind: 'searchBooks',
            query: explicitQuery,
            languageCode: input.languageCode,
            mode: input.mode ?? 'exact',
            limit: input.limit ?? 5,
            page: 1,
        };
    }

    const parsed = parseSearchCursor(input.cursor, bookSearchCursorSchema);
    if ('error' in parsed) return parsed;

    const cursor = parsed.value;
    const mismatch =
        ensureSameField('query', explicitQuery, cursor.query) ??
        ensureSameField('languageCode', input.explicitLanguageCode, cursor.languageCode) ??
        ensureSameField('mode', input.mode, cursor.mode) ??
        ensureSameField('limit', input.limit, cursor.limit);
    return mismatch ?? cursor;
}

/** A book line is a whole paragraph, some over 4,000 characters; the model reads the full line with getBookContent. */
export function excerptAroundMatch(text: string, highlights: HighlightRange[]): string {
    if (text.length <= SNIPPET_MAX_CHARS) return text;
    const matchStart = highlights[0]?.start ?? 0;
    let start = Math.max(0, Math.min(matchStart - 80, text.length - SNIPPET_MAX_CHARS));
    let end = start + SNIPPET_MAX_CHARS;
    if (start > 0) start = text.indexOf(' ', start) + 1 || start;
    if (end < text.length)
        end = text.lastIndexOf(' ', end) > start ? text.lastIndexOf(' ', end) : end;
    const excerpt = text.slice(start, end).trim();
    return `${start > 0 ? '…' : ''}${excerpt}${end < text.length ? '…' : ''}`;
}

function takeLinesWithinBudget<T extends { content: string }>(lines: T[], maxLines: number): T[] {
    const taken: T[] = [];
    let used = 0;
    for (const line of lines.slice(0, maxLines)) {
        used += line.content.length;
        if (taken.length > 0 && used > CONTENT_MAX_CHARS) break;
        taken.push(line);
    }
    return taken;
}

function citationContext(
    book: BookInfo | null,
    chapter: Pick<BookChapterSummary, 'label' | 'title' | 'pdf'>,
    notes?: BookReferenceNote[],
): BookCitationContext | null {
    if (!book) return null;
    return {
        bookId: book.bookId,
        languageCode: book.languageCode,
        bookTitle: book.title,
        chapterName: book.chapterName,
        chapterHeading: formatChapterName(book, chapter),
        displayNumber: getChapterCitationNumber(chapter),
        notes,
    };
}

function lineLink(bookId: number, languageCode: string, chapter: number, line: number): string {
    return buildBookWmbLink({ type: 'book', bookId, languageCode, chapter, line });
}

function toSearchToolHit(hit: BookSearchHit): BookSearchToolHit {
    const book = booksService.getBookInfo(hit.bookId, hit.languageCode);
    const summary = booksService
        .getChapters(hit.bookId, hit.languageCode)
        .find((item) => item.chapter === hit.chapter);
    const context = citationContext(
        book,
        summary ?? { label: hit.chapterLabel, title: hit.chapterTitle },
    );
    return {
        bookId: hit.bookId,
        bookTitle: hit.bookTitle,
        languageCode: hit.languageCode,
        chapter: hit.chapter,
        chapterLabel: hit.chapterLabel,
        chapterName: formatChapterName(book, { label: hit.chapterLabel, title: hit.chapterTitle }),
        chapterTitle: hit.chapterTitle,
        matches: hit.lines.slice(0, MATCHES_PER_CHAPTER).map((line) => ({
            lineKey: line.lineIndex,
            citation: context ? formatBookLineSource(context, line.reference) : hit.bookTitle,
            sectionTitle: line.sectionTitle ?? undefined,
            snippet: excerptAroundMatch(line.snippet, line.highlights),
            wmbUrl: lineLink(hit.bookId, hit.languageCode, hit.chapter, line.lineIndex),
        })),
        totalMatches: hit.hitCount,
    };
}

function describeMissingPacks(languageCodes: string[]): string | undefined {
    if (languageCodes.length === 0) return undefined;
    const quoted = languageCodes.map((code) => `"${code}"`).join(', ');
    return `Book text in ${quoted} is not downloaded, so those books were not searched. ${DOWNLOAD_HINT}`;
}

export function buildBookTools(defaultContentLanguage: string): Record<string, AiToolDefinition> {
    return {
        getBooks: {
            description:
                "List the two books in the library, compiled from William Branham's sermons: An Exposition of the Seven Church Ages (bookId 1) and Spiritual Building Stones (bookId 2, excerpts from his sermons). " +
                'Each book is in the content language when that language has its text, otherwise in English (isFallback true). ' +
                'textInstalled false means its text is not downloaded yet, so it cannot be searched or read.',
            inputSchema: z.object({ languageCode: languageCodeSchema }),
            execute: async ({ languageCode }) => {
                const library = resolveLibraryLanguage(languageCode, defaultContentLanguage);
                if (typeof library !== 'string') return library;

                return {
                    languageCode: library,
                    books: booksService.getBooks(library).map((book) => ({
                        bookId: book.bookId,
                        title: book.title,
                        languageCode: book.languageCode,
                        isFallback: book.isFallback,
                        chapterName: book.chapterName ?? undefined,
                        chapterCount: book.chapterCount,
                        textInstalled: book.pack.installed,
                    })),
                };
            },
        },
        getBookChapters: {
            description:
                'List the chapters of a book with their label, title and sections (lineKey where each section starts, to pass as startLine). ' +
                'Pass the `chapter` value (not the label) to getBookContent. An empty label is an unnumbered chapter such as the Introduction. ' +
                'Once the text is downloaded, Church Ages chapters give the printed startPage and endPage of the edition in that language.',
            inputSchema: z.object({ bookId: bookIdSchema, languageCode: languageCodeSchema }),
            execute: async ({ bookId, languageCode }) => {
                const library = resolveLibraryLanguage(languageCode, defaultContentLanguage);
                if (typeof library !== 'string') return library;
                const book = resolveBook(bookId, library);
                if ('error' in book) return book;

                // A Stone's PDF pages restart at 1, so only a book cited by page lists them.
                const citesPages = getBookCitationStyle(bookId) === 'page';
                return {
                    bookId,
                    title: book.info.title,
                    languageCode: book.info.languageCode,
                    isFallback: book.isFallback,
                    chapterName: book.info.chapterName ?? undefined,
                    textInstalled: book.textInstalled,
                    chapters: booksService
                        .getChapters(bookId, book.info.languageCode)
                        .map((chapter) => ({
                            chapter: chapter.chapter,
                            label: chapter.label,
                            title: chapter.title,
                            ...(citesPages && chapter.pdf?.startPage
                                ? { startPage: chapter.pdf.startPage, endPage: chapter.pdf.endPage }
                                : {}),
                            sections: chapter.sections.map((section) => ({
                                lineKey: section.lineIndex,
                                title: section.title,
                            })),
                        })),
                };
            },
        },
        searchBooks: {
            description:
                'Full-text search inside the two books (Seven Church Ages and Spiritual Building Stones). ' +
                'Returns matching chapters with short plain-text excerpts of the matching paragraphs. ' +
                'Each match has citation (how readers cite it: the printed page of the Church Ages, the Stone number and footnote of a Building Stone), wmbUrl (the link to copy as is) and lineKey (pass it as startLine to read around the match; never cite it). ' +
                'Excerpts are navigation hints: read the line with getBookContent before quoting it. ' +
                'Mode: "exact" (default) phrase, "all" every word in any order, "any" at least one word. ' +
                'If nextCursor is returned, pass it back to continue instead of repeating page one. ' +
                'missingPackLanguages lists book languages whose text is not downloaded; those books were not searched.',
            inputSchema: bookSearchInputSchema,
            execute: async ({ query, languageCode, mode, limit, cursor }) => {
                const library = resolveLibraryLanguage(languageCode, defaultContentLanguage);
                if (typeof library !== 'string') return library;

                const page = resolveSearchPage({
                    query,
                    languageCode: library,
                    explicitLanguageCode: languageCode?.trim() || undefined,
                    mode,
                    limit,
                    cursor,
                });
                if ('error' in page) return page;

                if (tokenizeQuery(page.query, page.mode).length === 0) {
                    return {
                        error: `Query "${page.query}" contains no searchable word for mode "${page.mode}". Search for at least one word of two or more letters, or use mode "exact".`,
                    };
                }

                try {
                    const result = await bookSearchService.searchBooks({
                        libraryLang: page.languageCode,
                        query: page.query,
                        mode: page.mode,
                        page: page.page,
                        pageSize: page.limit,
                    });

                    const hasMore = page.page * page.limit < result.total;
                    const response: BookSearchToolResponse = {
                        query: page.query,
                        mode: page.mode,
                        results: result.hits.map(toSearchToolHit),
                        totalChapters: result.total,
                        returned: result.hits.length,
                        hasMore,
                        nextCursor: hasMore
                            ? encodeSearchCursor({ ...page, page: page.page + 1 })
                            : undefined,
                        missingPackLanguages: result.missingPackLanguages,
                        missingPackNotice: describeMissingPacks(result.missingPackLanguages),
                    };
                    return response;
                } catch (err) {
                    return {
                        error: `Book search failed: ${err instanceof Error ? err.message : String(err)}`,
                    };
                }
            },
        },
        getBookContent: {
            description:
                'Read a book chapter as plain text, one entry per paragraph in the printed order (kind is text, heading or epigraph). ' +
                'The official editions print no paragraph numbers: cite each entry by its citation field. ' +
                'In the text, "[p. 135]" marks where a printed page starts and "[^4]" the footnote [4] of a Building Stone, whose source sermon is in references. ' +
                'Each entry has wmbUrl, the link to copy as is, and lineKey, an internal key for startLine only: never cite it. ' +
                'startLine is a lineKey from searchBooks, getBookChapters sections or this tool; omit it to start at the beginning. ' +
                `A page stops early once it reaches ${CONTENT_MAX_CHARS} characters; if hasMore is true, pass nextStartLine as startLine to read on.`,
            inputSchema: z.object({
                bookId: bookIdSchema,
                chapter: chapterSchema,
                languageCode: languageCodeSchema,
                startLine: z.number().int().min(0).optional(),
                maxLines: z
                    .number()
                    .int()
                    .min(1)
                    .max(50)
                    .optional()
                    .describe('Max lines to return (default 20, max 50)'),
            }),
            execute: async ({ bookId, chapter, languageCode, startLine = 0, maxLines = 20 }) => {
                const library = resolveLibraryLanguage(languageCode, defaultContentLanguage);
                if (typeof library !== 'string') return library;
                const book = resolveBook(bookId, library);
                if ('error' in book) return book;

                const lang = book.info.languageCode;
                const summary = booksService
                    .getChapters(bookId, lang)
                    .find((item) => item.chapter === chapter);
                if (!summary) {
                    return {
                        error: `Chapter ${chapter} not found in "${book.info.title}". Use getBookChapters for the valid chapter values.`,
                    };
                }
                if (!book.textInstalled) return packMissingError(book.info);

                try {
                    const content = await booksService.getChapterContent(bookId, lang, chapter);
                    const lines = (content?.paragraphs ?? []).map((line) => ({
                        ...line,
                        content: annotateBookLineForModel(
                            bookMarkupToPlainText(line.content),
                            line.reference,
                            lang,
                        ),
                    }));
                    const notes = content?.references?.notes ?? [];
                    const context = citationContext(book.info, summary, notes)!;
                    const exact = lines.findIndex((line) => line.lineIndex === startLine);
                    const firstIndex =
                        exact !== -1
                            ? exact
                            : lines.findIndex((line) => line.lineIndex >= startLine);
                    const window =
                        firstIndex === -1
                            ? []
                            : takeLinesWithinBudget(lines.slice(firstIndex), maxLines);
                    const next = firstIndex === -1 ? undefined : lines[firstIndex + window.length];

                    const response: BookContentToolResponse = {
                        bookId,
                        bookTitle: book.info.title,
                        languageCode: lang,
                        isFallback: book.isFallback,
                        chapter,
                        chapterLabel: summary.label,
                        chapterName: formatChapterName(book.info, summary),
                        chapterTitle: summary.title,
                        ...(getBookCitationStyle(book.info.bookId) === 'page' &&
                        summary.pdf?.startPage
                            ? { startPage: summary.pdf.startPage, endPage: summary.pdf.endPage }
                            : {}),
                        lines: window.map((line) => ({
                            lineKey: line.lineIndex,
                            kind: line.kind,
                            content: line.content,
                            citation: formatBookLineSource(context, line.reference),
                            wmbUrl: lineLink(bookId, lang, chapter, line.lineIndex),
                        })),
                        ...(notes.length > 0
                            ? {
                                  references: notes.map(({ n, title, date, location }) => ({
                                      n,
                                      title,
                                      date,
                                      location,
                                  })),
                              }
                            : {}),
                        totalLines: lines.length,
                        startLine: window[0]?.lineIndex ?? startLine,
                        hasMore: next !== undefined,
                        nextStartLine: next?.lineIndex,
                    };
                    return response;
                } catch (err) {
                    return {
                        error: `Failed to read the book chapter: ${err instanceof Error ? err.message : String(err)}`,
                    };
                }
            },
        },
    };
}
