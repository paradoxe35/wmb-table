import { Index, Query, SnippetGenerator } from '@pngwasi/node-tantivy-binding';
import type { HighlightRange, SearchMode } from '@shared/types';
import { buildModeQuery } from './query-builders';
import {
    extractNumeric,
    extractString,
    getBookIndex,
    MAX_ORDERED_LINE_SCAN,
    ORDER_ASC,
} from './shared';

export interface BookLineResult {
    lineIndex: number;
    contentKind: number;
    content: string;
}

export interface BookMatchingLineResult extends BookLineResult {
    /** Offsets into the raw `content`, markup included. */
    highlights: HighlightRange[];
}

export interface BookChapterHitResult {
    bookId: number;
    chapter: number;
    score: number;
    hitCount: number;
}

// A boolean query of 'should' clauses acts like 'must' in this binding, so the filter is a term set.
function buildBookFilter(index: Index, bookIds: number[]): Query {
    return Query.termSetQuery(index.schema, 'book_id', bookIds);
}

function buildChapterQuery(index: Index, bookId: number, chapter: number): Query {
    const schema = index.schema;
    return Query.booleanQuery([
        { occur: 'must', query: Query.termQuery(schema, 'book_id', bookId) },
        { occur: 'must', query: Query.termQuery(schema, 'chapter_index', chapter) },
    ]);
}

function readLine(dict: Record<string, unknown[]>): BookLineResult {
    return {
        lineIndex: extractNumeric(dict, 'line_index'),
        contentKind: extractNumeric(dict, 'content_kind'),
        content: extractString(dict, 'unstemmed_content'),
    };
}

export function getBookChapterLines(
    langCode: string,
    bookId: number,
    chapter: number,
): BookLineResult[] {
    const index = getBookIndex(langCode);
    const searcher = index.searcher();
    const result = searcher.search(
        buildChapterQuery(index, bookId, chapter),
        MAX_ORDERED_LINE_SCAN,
        false,
        'line_index',
        0,
        ORDER_ASC,
    );
    return result.hits.map((hit) =>
        readLine(searcher.doc(hit.docAddress).toDict() as Record<string, unknown[]>),
    );
}

export function searchBookChapters(
    langCode: string,
    queryText: string,
    mode: SearchMode,
    bookIds: number[],
): BookChapterHitResult[] {
    const index = getBookIndex(langCode);
    if (bookIds.length === 0) return [];

    const query = Query.booleanQuery([
        { occur: 'must', query: buildModeQuery(index, queryText, mode) },
        { occur: 'must', query: buildBookFilter(index, bookIds) },
    ]);
    const searcher = index.searcher();
    const totalLines = searcher.search(query, 1, true).count ?? 0;
    if (totalLines === 0) return [];

    const groups = new Map<string, BookChapterHitResult>();
    for (const hit of searcher.search(query, totalLines, true).hits) {
        const dict = searcher.doc(hit.docAddress).toDict() as Record<string, unknown[]>;
        const bookId = extractNumeric(dict, 'book_id');
        const chapter = extractNumeric(dict, 'chapter_index');
        const score = hit.score ?? 0;
        const key = `${bookId}:${chapter}`;
        const existing = groups.get(key);
        if (!existing) {
            groups.set(key, { bookId, chapter, score, hitCount: 1 });
            continue;
        }
        existing.hitCount++;
        existing.score = Math.max(existing.score, score);
    }

    return Array.from(groups.values()).sort((a, b) => b.score - a.score);
}

export function getBookChapterMatches(
    langCode: string,
    queryText: string,
    mode: SearchMode,
    bookId: number,
    chapter: number,
): BookMatchingLineResult[] {
    const index = getBookIndex(langCode);
    const textQuery = buildModeQuery(index, queryText, mode);
    const query = Query.booleanQuery([
        { occur: 'must', query: buildChapterQuery(index, bookId, chapter) },
        { occur: 'must', query: textQuery },
    ]);
    const searcher = index.searcher();
    const generator = SnippetGenerator.create(
        searcher,
        textQuery,
        index.schema,
        'unstemmed_content',
    );
    generator.setMaxNumChars(10000);

    const result = searcher.search(query, MAX_ORDERED_LINE_SCAN, false, 'line_index', 0, ORDER_ASC);
    return result.hits.map((hit) => {
        const doc = searcher.doc(hit.docAddress);
        return {
            ...readLine(doc.toDict() as Record<string, unknown[]>),
            highlights: generator
                .snippetFromDoc(doc)
                .highlighted()
                .map((range) => ({ start: range.start, end: range.end })),
        };
    });
}
