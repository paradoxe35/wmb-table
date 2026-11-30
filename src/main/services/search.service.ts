/**
 * Shared search logic used by both the IPC search handler and the AI tools.
 *
 * Passes the raw user query and search mode to the Tantivy worker, which
 * builds native Query objects (phraseQuery, booleanQuery, termQuery) — no
 * string formatting or query parser hacks needed.
 */
import * as tantivyService from '@main/services/tantivy.service';
import * as referenceDataService from '@main/services/reference-data.service';
import * as refRepo from '@main/database/repositories/reference.repository';
import { findFuzzyTermRanges } from '@main/services/tantivy-worker/fuzzy-terms';
import { findExactPhraseRanges, getHighlightRanges } from '@shared/searchable';
import { mapSermonRangesToPlain, sermonMarkupToPlainText } from '@shared/sermon-markup';
import type {
    HighlightRange,
    MatchingParagraphSnippet,
    SearchMode,
    SearchSnippet,
} from '@shared/types';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface MatchedSermon {
    sermonId: string;
    translationId: number;
    tantivySermonDate: number;
    score: number;
    bestParagraphIndex: number;
    title: string;
    snippets: SearchSnippet[];
}

export interface SearchSermonsOptions {
    langCode: string;
    query: string;
    mode: SearchMode;
    limit: number;
    offset: number;
}

export interface SearchSermonsResult {
    matches: MatchedSermon[];
    /** Hits Tantivy returned for this page, before unusable ones were dropped. */
    rawHitCount: number;
    total: number;
    totalIsExact: boolean;
}

// ---------------------------------------------------------------------------
// Public
// ---------------------------------------------------------------------------

export function mergeOverlappingRanges(
    ranges: Array<{ start: number; end: number }>,
): Array<{ start: number; end: number }> {
    if (ranges.length === 0) return [];

    const sorted = [...ranges].sort((a, b) => a.start - b.start);
    const merged = [{ ...sorted[0] }];

    for (let i = 1; i < sorted.length; i++) {
        const prev = merged[merged.length - 1];
        const current = sorted[i];
        if (current.start <= prev.end) {
            prev.end = Math.max(prev.end, current.end);
        } else {
            merged.push({ ...current });
        }
    }

    return merged;
}

export interface IndexedLineHighlights {
    /** The text as Tantivy indexed it, which `toShownRanges` maps onto the text shown. */
    text: string;
    /** Tantivy's snippet ranges into `text`: every query term, wherever it occurs. */
    ranges: HighlightRange[];
    toShownRanges?: (ranges: HighlightRange[]) => HighlightRange[];
}

/**
 * The ranges a search result marks in `shownText`. A phrase is marked only where its words
 * follow one another. The phrase query allows words in between, so when a line matched
 * only that way its words are marked one by one rather than leaving it blank. Typo matches
 * are marked too, as Tantivy's snippets mark exact terms only.
 */
export function buildResultHighlights(
    shownText: string,
    indexed: IndexedLineHighlights,
    query: string,
    mode: SearchMode,
): HighlightRange[] {
    const toShownRanges = indexed.toShownRanges ?? ((ranges: HighlightRange[]) => ranges);
    const phrase = findExactPhraseRanges(indexed.text, query, mode, 'lowercase');
    if (phrase.length > 0) return mergeOverlappingRanges(toShownRanges(phrase));

    return mergeOverlappingRanges([
        ...getHighlightRanges(shownText, query, mode),
        ...findFuzzyTermRanges(shownText, query, mode),
        ...toShownRanges(indexed.ranges),
    ]);
}

function toShownSnippet(
    snippet: MatchingParagraphSnippet,
    matchIndex: number,
    query: string,
    mode: SearchMode,
): SearchSnippet {
    const shownText = sermonMarkupToPlainText(snippet.snippet);
    return {
        paragraphIndex: snippet.paragraphIndex,
        snippet: shownText,
        matchIndex,
        highlights: buildResultHighlights(
            shownText,
            {
                text: snippet.snippet,
                ranges: snippet.highlights ?? [],
                toShownRanges: (ranges) => mapSermonRangesToPlain(snippet.snippet, ranges),
            },
            query,
            mode,
        ),
    };
}

/**
 * Search sermons using Tantivy's native query APIs.
 *
 * The worker builds the correct query type based on mode:
 *   - **any**: boolean OR (any word matches)
 *   - **all**: boolean AND (all words required)
 *   - **exact**: phrase query with slop (proximity matching)
 *
 * Hits with no sermon id or no matching paragraph are dropped, so callers paging through
 * results must advance by `rawHitCount`, not by the number of matches kept.
 */
export async function searchSermons(opts: SearchSermonsOptions): Promise<SearchSermonsResult> {
    const { langCode, query, mode, limit, offset } = opts;

    const result = await tantivyService.searchSermons(langCode, query, limit, offset, mode);
    const allDates = result.hits.map((h) => h.tantivySermonDate);
    const dateToSermonIds = refRepo.tantivyDatesToSermonIds(allDates);
    const matchCandidates = await Promise.all(
        result.hits.map(async (hit): Promise<MatchedSermon | null> => {
            const sermonId = (dateToSermonIds.get(hit.tantivySermonDate) ?? [])[0];
            if (!sermonId) return null;

            const rawSnippets = await tantivyService.getMatchingParagraphs(
                langCode,
                query,
                hit.translationId,
                hit.tantivySermonDate,
                mode,
            );
            if (rawSnippets.length === 0) return null;

            const snippets = rawSnippets
                .slice()
                .sort((a, b) => a.paragraphIndex - b.paragraphIndex)
                .map((snippet, matchIndex) => toShownSnippet(snippet, matchIndex, query, mode));

            const meta = referenceDataService.getSermonMeta(hit.translationId, langCode, sermonId);
            return {
                sermonId,
                translationId: hit.translationId,
                tantivySermonDate: hit.tantivySermonDate,
                score: hit.score,
                bestParagraphIndex: hit.bestParagraphIndex,
                title: meta?.title ?? meta?.enTitle ?? sermonId,
                snippets,
            };
        }),
    );

    const matches = matchCandidates.filter((match): match is MatchedSermon => match != null);

    return {
        matches,
        rawHitCount: result.hits.length,
        total: result.total,
        totalIsExact: result.totalIsExact,
    };
}
