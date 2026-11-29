import { memo, useCallback, useMemo, useState } from 'react';
import { List, Typography } from 'antd';
import { useTranslation } from 'react-i18next';
import type { TantivySearchHit, SearchSnippet, SearchMode } from '@shared/types';
import { buildSermonDocumentIdentity, getTabKey } from '@shared/types';
import SermonDocumentLink from '@renderer/components/viewer/sermon-document-link';
import HighlightedText from '@renderer/components/highlighted-text';
import { useSearchStore } from '@renderer/stores';
import { useDocumentPresentation } from '@renderer/hooks';
import { useFocusSearchMatch } from './use-focus-search-match';

const { Text } = Typography;

const INITIAL_SNIPPETS = 2;

function SnippetRow({
    snippet,
    query,
    searchMode,
    hitTitle,
    sermonId,
    translationId,
    languageCode,
    onNavigate,
}: {
    snippet: SearchSnippet;
    query: string;
    searchMode: SearchMode;
    hitTitle: string;
    sermonId: string;
    translationId: number;
    languageCode: string;
    onNavigate: (paragraphIndex: number, matchIndex: number) => void;
}) {
    return (
        <SermonDocumentLink
            onItemClick={() => onNavigate(snippet.paragraphIndex, snippet.matchIndex)}
            name={hitTitle}
            sermonId={sermonId}
            translationId={translationId}
            languageCode={languageCode}
        >
            <div className="search-snippet-row">
                <span className="snippet-paragraph-badge">{snippet.paragraphIndex}</span>
                <HighlightedText
                    text={snippet.snippet}
                    query={query}
                    mode={searchMode}
                    className="search-highlight-mark"
                    highlights={snippet.highlights}
                    maxChars={350}
                />
            </div>
        </SermonDocumentLink>
    );
}

function SearchResultItem({ hit, query }: { hit: TantivySearchHit; query: string }) {
    const { t } = useTranslation();
    const focusSearchMatch = useFocusSearchMatch();
    const { resolveTitle } = useDocumentPresentation();
    const [expanded, setExpanded] = useState(false);

    const searchMode = useSearchStore((s) => s.searchMode);
    const documentIdentity = buildSermonDocumentIdentity(
        hit.sermonId,
        hit.translationId,
        hit.languageCode,
    );

    const displayTitle = resolveTitle(hit.title, documentIdentity);
    const matchedParagraphs = useMemo(
        () =>
            hit.snippets.map((snippet) => ({
                paragraphIndex: snippet.paragraphIndex,
                highlights: snippet.highlights,
            })),
        [hit.snippets],
    );

    const navigateTo = useCallback(
        (paragraphIndex: number, matchIndex: number) => {
            const tabKey = getTabKey({
                type: 'sermon',
                documentId: hit.sermonId,
                translationId: hit.translationId,
                languageCode: hit.languageCode,
            });

            focusSearchMatch({
                tabKey,
                documentTitle: displayTitle,
                term: query,
                mode: searchMode,
                matchedParagraphs,
                paragraphIndex,
                matchIndex,
            });
        },
        [displayTitle, hit, focusSearchMatch, query, searchMode, matchedParagraphs],
    );

    const handleTitleClick = useCallback(() => {
        const targetSnippet = hit.snippets.find(
            (snippet) => snippet.paragraphIndex === hit.paragraphIndex,
        );
        navigateTo(hit.paragraphIndex, targetSnippet?.matchIndex ?? 0);
    }, [navigateTo, hit.paragraphIndex, hit.snippets]);

    const snippets = hit.snippets ?? [];
    const visibleSnippets = expanded ? snippets : snippets.slice(0, INITIAL_SNIPPETS);
    const hasMore = snippets.length > INITIAL_SNIPPETS;

    return (
        <List.Item>
            <div className="w-100">
                <div className="search-result-header">
                    <a className="underline">
                        <SermonDocumentLink
                            onItemClick={handleTitleClick}
                            name={displayTitle}
                            sermonId={hit.sermonId}
                            translationId={hit.translationId}
                            languageCode={hit.languageCode}
                        >
                            {displayTitle}
                        </SermonDocumentLink>
                    </a>
                    {hit.hitCount > 0 && (
                        <Text type="secondary" className="search-result-hit-count">
                            {hit.hitCount > 1
                                ? t('{{count}} correspondances', { count: hit.hitCount })
                                : t('{{count}} correspondance', { count: hit.hitCount })}
                        </Text>
                    )}
                </div>
                <div className="search-result-snippets">
                    {visibleSnippets.map((s) => (
                        <SnippetRow
                            key={`${s.paragraphIndex}:${s.matchIndex}`}
                            snippet={s}
                            query={query}
                            searchMode={searchMode}
                            hitTitle={displayTitle}
                            sermonId={hit.sermonId}
                            translationId={hit.translationId}
                            languageCode={hit.languageCode}
                            onNavigate={navigateTo}
                        />
                    ))}
                    {hasMore && (
                        <a
                            className="search-result-toggle"
                            onClick={(e) => {
                                e.stopPropagation();
                                setExpanded(!expanded);
                            }}
                        >
                            {expanded
                                ? t('Voir moins')
                                : t('Voir tout ({{count}})', { count: snippets.length })}
                        </a>
                    )}
                </div>
            </div>
        </List.Item>
    );
}

export default memo(SearchResultItem);
