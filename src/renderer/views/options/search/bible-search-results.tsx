import { memo, useCallback } from 'react';
import { List } from 'antd';
import { useTranslation } from 'react-i18next';
import type {
    BibleBook,
    BibleSearchResult,
    DocumentSearchParagraphMatch,
    SearchMode,
} from '@shared/types';
import { buildBibleDocumentId, buildBibleDocumentTitle, getTabKey } from '@shared/types';
import { getHighlightRanges } from '@shared/searchable';
import HighlightedText from '@renderer/components/highlighted-text';
import { useOpenDocumentRequest } from '@renderer/hooks';
import { useAppStore, useSearchStore } from '@renderer/stores';
import { useFocusSearchMatch } from './use-focus-search-match';
import PagedResults from './paged-results';

/** The page's hits in the clicked verse's chapter, so the chapter's search bar steps through them. */
export function buildBibleChapterMatches(
    verses: BibleBook[],
    clicked: BibleBook,
    query: string,
    mode: SearchMode,
): DocumentSearchParagraphMatch[] {
    return verses
        .filter((verse) => verse.book === clicked.book && verse.chapter === clicked.chapter)
        .sort((a, b) => +a.verse - +b.verse)
        .map((verse) => ({
            paragraphIndex: +verse.verse,
            highlights: getHighlightRanges(verse.content, query, mode),
        }));
}

function useOpenBibleHit(results: BibleSearchResult) {
    const abbreviation = useAppStore((s) => s.activeBibleVersion?.abbreviation ?? '');
    const searchMode = useSearchStore((s) => s.searchMode);
    const focusSearchMatch = useFocusSearchMatch();
    const openDocumentRequest = useOpenDocumentRequest();

    return useCallback(
        (verse: BibleBook) => {
            const title = buildBibleDocumentTitle(verse.bookName, verse.chapter, abbreviation);
            const matchedParagraphs = buildBibleChapterMatches(
                results.data.map((hit) => hit.item),
                verse,
                results.query,
                searchMode,
            );
            focusSearchMatch({
                tabKey: getTabKey({
                    type: 'bible',
                    documentId: buildBibleDocumentId(verse.book, verse.chapter),
                    bibleVersionAbbreviation: abbreviation,
                }),
                documentTitle: title,
                term: results.query,
                mode: searchMode,
                matchedParagraphs,
                paragraphIndex: +verse.verse,
                matchIndex: matchedParagraphs.findIndex((m) => m.paragraphIndex === +verse.verse),
            });
            void openDocumentRequest({
                title,
                documentType: 'bible',
                bibleBook: verse.book,
                bibleChapter: verse.chapter,
                bibleVersionAbbreviation: abbreviation,
            });
        },
        [abbreviation, focusSearchMatch, openDocumentRequest, results, searchMode],
    );
}

const BibleSearchResultItem = memo(function BibleSearchResultItem({
    verse,
    query,
    onOpen,
}: {
    verse: BibleBook;
    query: string;
    onOpen: (verse: BibleBook) => void;
}) {
    const searchMode = useSearchStore((s) => s.searchMode);
    const open = () => onOpen(verse);

    return (
        <List.Item>
            <div className="w-100">
                <div className="search-result-header">
                    <a className="underline" onClick={open}>
                        {verse.bookName} {verse.chapter}:{verse.verse}
                    </a>
                </div>
                <div className="search-result-snippets">
                    <div className="search-snippet-row" onClick={open}>
                        <span className="snippet-paragraph-badge">{verse.verse}</span>
                        <HighlightedText
                            text={verse.content}
                            query={query}
                            mode={searchMode}
                            className="search-highlight-mark"
                        />
                    </div>
                </div>
            </div>
        </List.Item>
    );
});

export default function BibleSearchResults({
    results,
    onPageChange,
}: {
    results: BibleSearchResult;
    onPageChange: (page: number) => void;
}) {
    const { t } = useTranslation();
    const openHit = useOpenBibleHit(results);

    return (
        <PagedResults
            foundLabel={t(
                results.total > 1
                    ? 'Trouvé dans {{count}} versets'
                    : 'Trouvé dans {{count}} verset',
                { count: results.total },
            )}
            page={results.pageNumber}
            pageSize={results.itemsPerPage}
            total={results.total}
            onPageChange={onPageChange}
        >
            <List
                className="mt-2"
                itemLayout="vertical"
                dataSource={results.data}
                rowKey={(hit) => hit.item.id}
                renderItem={(hit) => (
                    <BibleSearchResultItem
                        verse={hit.item}
                        query={results.query}
                        onOpen={openHit}
                    />
                )}
            />
        </PagedResults>
    );
}
