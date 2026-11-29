import { memo, useCallback, useMemo, useState } from 'react';
import { List, Typography } from 'antd';
import { useTranslation } from 'react-i18next';
import type { SearchMode } from '@shared/types';
import type { BookSearchHit, BookSearchLine } from '@shared/books.types';
import { buildBookDocumentId, getTabKey } from '@shared/types';
import HighlightedText from '@renderer/components/highlighted-text';
import { useOpenDocumentRequest } from '@renderer/hooks';
import { buildBookChapterTabTitle } from '@renderer/lib/book-display';
import { useFocusSearchMatch } from './use-focus-search-match';
import { buildBookCitation, formatBookCitation } from '@shared/book-citation';

const { Text } = Typography;

const INITIAL_LINES = 2;

export function formatBookChapterHeading(hit: BookSearchHit, chapterName: string | null): string {
    if (!hit.chapterLabel) return hit.chapterTitle;
    const label = chapterName ? `${chapterName} ${hit.chapterLabel}` : hit.chapterLabel;
    return hit.chapterTitle ? `${label} · ${hit.chapterTitle}` : label;
}

function useOpenBookLine(
    hit: BookSearchHit,
    chapterName: string | null,
    query: string,
    mode: SearchMode,
) {
    const focusSearchMatch = useFocusSearchMatch();
    const openDocumentRequest = useOpenDocumentRequest();
    const title = buildBookChapterTabTitle(
        { chapterName, shortChapterName: null },
        { label: hit.chapterLabel, title: hit.chapterTitle },
    );

    return useCallback(
        (line: BookSearchLine) => {
            focusSearchMatch({
                tabKey: getTabKey({
                    type: 'book',
                    documentId: buildBookDocumentId(hit.bookId, hit.chapter),
                    bookLanguageCode: hit.languageCode,
                }),
                documentTitle: title,
                term: query,
                mode,
                matchedParagraphs: hit.lines.map((l) => ({
                    paragraphIndex: l.lineIndex,
                    highlights: l.highlights,
                })),
                paragraphIndex: line.lineIndex,
                matchIndex: hit.lines.indexOf(line),
            });
            void openDocumentRequest({
                title,
                documentType: 'book',
                bookId: hit.bookId,
                bookChapter: hit.chapter,
                bookLanguageCode: hit.languageCode,
            });
        },
        [focusSearchMatch, hit, mode, openDocumentRequest, query, title],
    );
}

/** "p. 135", "¶ 88 (p. 21)" or "No. 62 · [4]": what the edition cites the line by. */
function citeSearchLine(hit: BookSearchHit, line: BookSearchLine): string {
    return formatBookCitation(
        buildBookCitation(hit.bookId, hit.languageCode, hit.chapterLabel, line.reference),
    );
}

function BookLineRow({
    line,
    citation,
    showSection,
    query,
    mode,
    onOpen,
}: {
    line: BookSearchLine;
    citation: string;
    showSection: boolean;
    query: string;
    mode: SearchMode;
    onOpen: (line: BookSearchLine) => void;
}) {
    return (
        <>
            {showSection && line.sectionTitle && (
                <Text type="secondary" className="search-result-section">
                    {line.sectionTitle}
                </Text>
            )}
            <div className="search-snippet-row" onClick={() => onOpen(line)}>
                {citation && <span className="snippet-paragraph-badge">{citation}</span>}
                <HighlightedText
                    text={line.snippet}
                    query={query}
                    mode={mode}
                    className="search-highlight-mark"
                    highlights={line.highlights}
                    maxChars={350}
                />
            </div>
        </>
    );
}

function BookSearchResultItem({
    hit,
    query,
    mode,
    chapterName,
}: {
    hit: BookSearchHit;
    query: string;
    mode: SearchMode;
    chapterName: string | null;
}) {
    const { t } = useTranslation();
    const [expanded, setExpanded] = useState(false);
    const openLine = useOpenBookLine(hit, chapterName, query, mode);
    const visibleLines = useMemo(
        () => (expanded ? hit.lines : hit.lines.slice(0, INITIAL_LINES)),
        [expanded, hit.lines],
    );

    return (
        <List.Item>
            <div className="w-100">
                <Text type="secondary" className="search-result-book">
                    {hit.bookTitle}
                </Text>
                <div className="search-result-header">
                    <a className="underline" onClick={() => hit.lines[0] && openLine(hit.lines[0])}>
                        {formatBookChapterHeading(hit, chapterName)}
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
                    {visibleLines.map((line, i) => (
                        <BookLineRow
                            key={line.lineIndex}
                            line={line}
                            citation={citeSearchLine(hit, line)}
                            showSection={
                                i === 0 || visibleLines[i - 1].sectionTitle !== line.sectionTitle
                            }
                            query={query}
                            mode={mode}
                            onOpen={openLine}
                        />
                    ))}
                    {hit.lines.length > INITIAL_LINES && (
                        <a className="search-result-toggle" onClick={() => setExpanded(!expanded)}>
                            {expanded
                                ? t('Voir moins')
                                : t('Voir tout ({{count}})', { count: hit.lines.length })}
                        </a>
                    )}
                </div>
            </div>
        </List.Item>
    );
}

export default memo(BookSearchResultItem);
