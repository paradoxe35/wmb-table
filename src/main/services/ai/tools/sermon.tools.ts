import { z } from 'zod';
import * as referenceDataService from '@main/services/reference-data.service';
import * as tantivyService from '@main/services/tantivy.service';
import * as searchService from '@main/services/search.service';
import { filterBySearchQuery, parseSearchQuery, tokenizeQuery } from '@shared/searchable';
import { buildSermonWmbLink } from '@shared/wmb-link';
import type {
    AiToolDefinition,
    SermonSearchResult,
    SermonContentMeta,
    SermonContentResponse,
    SermonParagraphResult,
    SearchContentHit,
    SearchContentToolResponse,
    SermonSearchToolResponse,
} from './types';
import type { SermonMeta } from '@shared/types';
import { validateLanguage } from './shared';
import {
    buildNextContentSearchCursor,
    buildNextSermonSearchCursor,
    contentSearchToolInputSchema,
    resolveContentSearchPage,
    resolveSermonSearchPage,
    sermonSearchToolInputSchema,
} from './search-pagination';
import { sermonMarkupToPlainText } from '@shared/sermon-markup';

/** Everything searchSermons matches a query against, as one blob of text. */
function sermonSearchText(sermon: SermonMeta): string {
    return [
        sermon.title,
        sermon.enTitle,
        sermon.location,
        sermon.cityState,
        sermon.sermonId,
        new Date(sermon.dateMs).toISOString().slice(0, 10),
    ]
        .filter(Boolean)
        .join(' ');
}

export function buildSermonTools(defaultContentLanguage: string): Record<string, AiToolDefinition> {
    return {
        searchSermons: {
            description:
                'Search sermons by title, date, sermon id, town/city, state, or location. ' +
                'Returns sermon metadata. Each result includes a sermonId and translationId — ' +
                'pass both to getSermonContent to retrieve the text. ' +
                'If nextCursor is returned, pass it back to continue from the next page instead of repeating page one.',
            inputSchema: sermonSearchToolInputSchema,
            execute: async ({ query, languageCode, limit, cursor }) => {
                const page = resolveSermonSearchPage({
                    query,
                    languageCode,
                    limit,
                    cursor,
                    defaultLanguageCode: defaultContentLanguage,
                    defaultLimit: 10,
                });
                if ('error' in page) return page;

                const lang = page.languageCode;
                const langError = validateLanguage(lang);
                if (langError) {
                    return langError;
                }

                const parsedQuery = parseSearchQuery(page.query);
                if (!parsedQuery) {
                    return {
                        error: `Query "${page.query}" contains no searchable word. Search for a title, place, date, or sermon id.`,
                    };
                }

                const sermons = filterBySearchQuery(
                    referenceDataService.getSermonListForLanguage(lang),
                    parsedQuery,
                    sermonSearchText,
                );
                const results: SermonSearchResult[] = sermons
                    .slice(page.offset, page.offset + page.limit)
                    .map((s) => ({
                        sermonId: s.sermonId,
                        translationId: s.translationId,
                        languageCode: lang,
                        title: s.title,
                        enTitle: s.enTitle || undefined,
                        dateMs: s.dateMs,
                        location: s.location || undefined,
                    }));

                const returned = results.length;
                const hasMore = page.offset + returned < sermons.length;
                const response: SermonSearchToolResponse = {
                    results,
                    total: sermons.length,
                    returned,
                    hasMore,
                    nextCursor: hasMore ? buildNextSermonSearchCursor(page, returned) : undefined,
                };
                return response;
            },
        },
        getSermonContent: {
            description:
                'Retrieve the text content (paragraphs) of a sermon. ' +
                'You MUST pass sermonId (and translationId if available from searchSermons results). ' +
                'startParagraph is a paragraph number, the same numbers as paragraphNumber in results and searchContent matches; ' +
                'omit it to start at the first paragraph. ' +
                'If hasMore is true, pass nextStartParagraph as startParagraph to read on. ' +
                'To get a general overview, read the first 15 paragraphs. ' +
                'Each paragraph includes wmbUrl for markdown reference links. ' +
                'If the requested translation is unavailable, the response will include translationWarning and the resolved translationId.',
            inputSchema: z.object({
                sermonId: z.string(),
                languageCode: z.string().optional(),
                translationId: z.number().int().optional(),
                startParagraph: z.number().int().min(0).optional(),
                maxParagraphs: z
                    .number()
                    .int()
                    .min(1)
                    .max(50)
                    .optional()
                    .describe('Max paragraphs to return (default 15, max 50)'),
            }),
            execute: async ({
                sermonId: rawSermonId,
                languageCode,
                translationId,
                startParagraph = 0,
                maxParagraphs = 15,
            }) => {
                const sermonId = rawSermonId.trim();
                const lang = languageCode ?? defaultContentLanguage;
                const langError = validateLanguage(lang);
                if (langError) return langError;

                // Try exact match with translationId first
                const requestedTranslationId = translationId;

                let meta = requestedTranslationId
                    ? referenceDataService.getSermonMeta(requestedTranslationId, lang, sermonId)
                    : null;

                const exactTranslationFound = Boolean(meta);

                // Fallback: find any translation for this sermonId
                if (!meta) {
                    const allForSermon = referenceDataService.getTranslationsForSermonInLanguage(
                        sermonId,
                        lang,
                    );
                    meta = allForSermon[0] ?? null;
                }

                // Last resort: scan full list
                if (!meta) {
                    meta =
                        referenceDataService
                            .getSermonListForLanguage(lang)
                            .find((sermon) => sermon.sermonId === sermonId) ?? null;
                }

                if (!meta) {
                    return { error: `Sermon "${sermonId}" not found for language "${lang}".` };
                }

                try {
                    const rawParagraphs = await tantivyService.getSermonParagraphs(
                        lang,
                        meta.translationId,
                        meta.dateMs,
                    );

                    const slimMeta: SermonContentMeta = {
                        sermonId: meta.sermonId,
                        translationId: meta.translationId,
                        languageCode: lang,
                        title: meta.title,
                        dateMs: meta.dateMs,
                    };

                    if (rawParagraphs.length === 0) {
                        return {
                            meta: slimMeta,
                            error: 'No paragraphs found. The sermon content may not be indexed yet.',
                            totalParagraphs: 0,
                        };
                    }

                    const firstIndex = rawParagraphs.findIndex(
                        (p) => p.paragraphIndex >= startParagraph,
                    );
                    const window =
                        firstIndex === -1
                            ? []
                            : rawParagraphs.slice(firstIndex, firstIndex + maxParagraphs);
                    const nextParagraph =
                        firstIndex === -1 ? undefined : rawParagraphs[firstIndex + maxParagraphs];

                    const paragraphs: SermonParagraphResult[] = window.map((p) => ({
                        paragraphNumber: p.paragraphIndex,
                        content: sermonMarkupToPlainText(p.content),
                        wmbUrl: buildSermonWmbLink({
                            type: 'sermon',
                            sermonId: meta.sermonId,
                            languageCode: lang,
                            translationId: meta.translationId,
                            paragraphIndex: p.paragraphIndex,
                        }),
                    }));

                    const response: SermonContentResponse = {
                        meta: slimMeta,
                        paragraphs,
                        totalParagraphs: rawParagraphs.length,
                        startParagraph: window[0]?.paragraphIndex ?? startParagraph,
                        hasMore: nextParagraph !== undefined,
                        nextStartParagraph: nextParagraph?.paragraphIndex,
                        requestedTranslationId,
                        resolvedTranslationId: meta.translationId,
                        fallbackTranslationId:
                            requestedTranslationId &&
                            !exactTranslationFound &&
                            requestedTranslationId !== meta.translationId
                                ? meta.translationId
                                : undefined,
                        translationWarning:
                            requestedTranslationId &&
                            !exactTranslationFound &&
                            requestedTranslationId !== meta.translationId
                                ? `Requested translation ${requestedTranslationId} was not found; using translation ${meta.translationId} instead.`
                                : undefined,
                    };
                    return response;
                } catch (err) {
                    return {
                        error: `Failed to retrieve sermon content: ${err instanceof Error ? err.message : String(err)}`,
                    };
                }
            },
        },
        searchContent: {
            description:
                'Full-text search inside sermon content. Use this when searching for specific words, ' +
                'phrases, or quotes within the text of sermons (not titles). ' +
                'Returns matching sermons with relevant paragraph snippets. ' +
                'Each match includes wmbUrl for markdown reference links. ' +
                'Mode controls precision: "exact" (default) finds words in order as a phrase, ' +
                '"all" requires all words present in any order, "any" matches at least one word. ' +
                'If nextCursor is returned, pass it back to continue from the next page instead of repeating page one. ' +
                'A page can come back with no results but hasMore true: that only means keep paging with nextCursor.',
            inputSchema: contentSearchToolInputSchema,
            execute: async ({ query, languageCode, mode: searchMode, limit, cursor }) => {
                const page = resolveContentSearchPage({
                    query,
                    languageCode,
                    mode: searchMode,
                    limit,
                    cursor,
                    defaultLanguageCode: defaultContentLanguage,
                    defaultLimit: 10,
                    defaultMode: 'exact',
                });
                if ('error' in page) {
                    return page;
                }

                const langError = validateLanguage(page.languageCode);
                if (langError) {
                    return langError;
                }

                if (tokenizeQuery(page.query, page.mode).length === 0) {
                    return {
                        error: `Query "${page.query}" contains no searchable word for mode "${page.mode}". Search for at least one word of two or more letters, or use mode "exact".`,
                    };
                }

                try {
                    const { matches, rawHitCount, total, totalIsExact } =
                        await searchService.searchSermons({
                            langCode: page.languageCode,
                            query: page.query,
                            mode: page.mode,
                            limit: page.limit,
                            offset: page.offset,
                        });

                    const items: SearchContentHit[] = matches.map((m) => ({
                        sermonId: m.sermonId,
                        translationId: m.translationId,
                        languageCode: page.languageCode,
                        title: m.title,
                        location:
                            referenceDataService.getSermonMeta(
                                m.translationId,
                                page.languageCode,
                                m.sermonId,
                            )?.location || undefined,
                        matches: m.snippets.slice(0, 5).map((p) => ({
                            paragraphNumber: p.paragraphIndex,
                            snippet: p.snippet,
                            wmbUrl: buildSermonWmbLink({
                                type: 'sermon',
                                sermonId: m.sermonId,
                                languageCode: page.languageCode,
                                translationId: m.translationId,
                                paragraphIndex: p.paragraphIndex,
                            }),
                        })),
                        totalMatches: m.snippets.length,
                    }));

                    const hasMore = rawHitCount > 0 && page.offset + rawHitCount < total;
                    const response: SearchContentToolResponse = {
                        results: items,
                        totalSermons: total,
                        totalIsExact,
                        returned: items.length,
                        hasMore,
                        nextCursor: hasMore
                            ? buildNextContentSearchCursor(page, rawHitCount)
                            : undefined,
                    };

                    return response;
                } catch (err) {
                    return {
                        error: `Full-text search failed: ${err instanceof Error ? err.message : String(err)}`,
                    };
                }
            },
        },
    };
}
