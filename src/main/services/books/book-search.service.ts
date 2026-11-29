import * as booksRepo from '@main/database/repositories/books.repository';
import * as tantivyService from '@main/services/tantivy.service';
import { buildResultHighlights } from '@main/services/search.service';
import { bookMarkupToPlainText, mapBookMarkupRangesToPlain } from '@shared/book-markup';
import { tokenizeQuery } from '@shared/searchable';
import type {
    BookChapterSummary,
    BookSearchHit,
    BookSearchLine,
    BookSearchResult,
} from '@shared/books.types';
import type { SearchMode } from '@shared/types';
import {
    formatBookLineContent,
    getBookInfo,
    getChapters,
    resolveBookLanguage,
    toParagraphKind,
} from './books.service';
import { buildChapterPdfReferences } from './book-pdf-layer.service';

export const BOOK_SEARCH_PAGE_SIZE = 20;

interface LanguageChapterHit extends tantivyService.BookChapterHitResult {
    languageCode: string;
}

export interface SearchBooksOptions {
    libraryLang: string | null;
    query: string;
    page: number;
    mode: SearchMode;
    pageSize?: number;
}

function groupBooksByLanguage(libraryLang: string | null): Map<string, number[]> {
    const byLanguage = new Map<string, number[]>();
    for (const bookId of booksRepo.SUPPORTED_BOOK_IDS) {
        const resolved = resolveBookLanguage(bookId, libraryLang);
        if (!resolved) continue;
        const bookIds = byLanguage.get(resolved.languageCode) ?? [];
        bookIds.push(bookId);
        byLanguage.set(resolved.languageCode, bookIds);
    }
    return byLanguage;
}

function findSectionTitle(chapter: BookChapterSummary, lineIndex: number): string | null {
    let title: string | null = null;
    for (const section of chapter.sections) {
        if (section.lineIndex > lineIndex) break;
        title = section.title;
    }
    return title;
}

function toSearchLine(
    line: tantivyService.BookMatchingLineResult,
    chapter: BookChapterSummary,
    query: string,
    mode: SearchMode,
): BookSearchLine {
    const kind = toParagraphKind(line.contentKind);
    const snippet = bookMarkupToPlainText(formatBookLineContent(kind, line.content));
    return {
        lineIndex: line.lineIndex,
        kind,
        snippet,
        highlights: buildResultHighlights(
            snippet,
            {
                text: line.content,
                ranges: line.highlights,
                toShownRanges: (ranges) => mapBookMarkupRangesToPlain(line.content, ranges),
            },
            query,
            mode,
        ),
        sectionTitle: findSectionTitle(chapter, line.lineIndex),
    };
}

async function buildSearchHit(
    hit: LanguageChapterHit,
    query: string,
    mode: SearchMode,
): Promise<BookSearchHit | null> {
    const book = getBookInfo(hit.bookId, hit.languageCode);
    const chapter = getChapters(hit.bookId, hit.languageCode).find(
        (item) => item.chapter === hit.chapter,
    );
    if (!book || !chapter) return null;

    const matches = await tantivyService.getBookChapterMatches(
        hit.languageCode,
        query,
        mode,
        hit.bookId,
        hit.chapter,
    );
    const pdf = chapter.pdf
        ? buildChapterPdfReferences(
              hit.bookId,
              hit.languageCode,
              hit.chapter,
              matches.map((line) => ({
                  lineIndex: line.lineIndex,
                  kind: toParagraphKind(line.contentKind),
                  rawContent: line.content,
              })),
          )
        : null;
    const lines = matches.map((line) => {
        const searchLine = toSearchLine(line, chapter, query, mode);
        const reference = pdf?.lines.get(line.lineIndex);
        return reference ? { ...searchLine, reference } : searchLine;
    });
    if (lines.length === 0) return null;

    return {
        bookId: hit.bookId,
        bookTitle: book.title,
        languageCode: hit.languageCode,
        chapter: hit.chapter,
        chapterLabel: chapter.label,
        chapterTitle: chapter.title,
        sectionTitle: lines[0].sectionTitle,
        score: hit.score,
        hitCount: lines.length,
        lines,
    };
}

/**
 * Searches each book in its resolved language and pages the matching chapters in memory,
 * best score first, as sermon search does. Languages whose pack is missing are reported, not searched.
 */
export async function searchBooks(options: SearchBooksOptions): Promise<BookSearchResult> {
    const { libraryLang, query, mode } = options;
    const page = Math.max(1, Math.floor(options.page) || 1);
    const pageSize = options.pageSize ?? BOOK_SEARCH_PAGE_SIZE;
    const result: BookSearchResult = {
        hits: [],
        total: 0,
        page,
        query,
        mode,
        missingPackLanguages: [],
    };
    if (tokenizeQuery(query, mode).length === 0) return result;

    const chapterHits: LanguageChapterHit[] = [];
    for (const [languageCode, bookIds] of groupBooksByLanguage(libraryLang)) {
        if (!tantivyService.isBookIndexInstalled(languageCode)) {
            result.missingPackLanguages.push(languageCode);
            continue;
        }
        const hits = await tantivyService.searchBookChapters(languageCode, query, mode, bookIds);
        chapterHits.push(...hits.map((hit) => ({ ...hit, languageCode })));
    }

    chapterHits.sort((a, b) => b.score - a.score);
    const pageHits = chapterHits.slice((page - 1) * pageSize, page * pageSize);
    const built = await Promise.all(pageHits.map((hit) => buildSearchHit(hit, query, mode)));

    result.total = chapterHits.length;
    result.hits = built.filter((hit): hit is BookSearchHit => hit !== null);
    return result;
}
