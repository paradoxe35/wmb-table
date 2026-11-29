import { useCallback } from 'react';
import type { DocumentSearchParagraphMatch, SearchMode } from '@shared/types';
import { useSearchStore } from '@renderer/stores';

export type SearchMatchTarget = {
    tabKey: string;
    documentTitle: string;
    term: string;
    mode: SearchMode;
    matchedParagraphs: DocumentSearchParagraphMatch[];
    paragraphIndex: number;
    matchIndex: number;
};

/** Primes the document's search bar so the opened tab highlights the hits and scrolls to one. */
export function useFocusSearchMatch() {
    const setDocumentViewQuery = useSearchStore((s) => s.setDocumentViewQuery);
    const openSearchBar = useSearchStore((s) => s.openSearchBar);
    const setCurrentMatchIndex = useSearchStore((s) => s.setCurrentMatchIndex);
    const setCurrentParagraphIndex = useSearchStore((s) => s.setCurrentParagraphIndex);
    const requestScrollToMatch = useSearchStore((s) => s.requestScrollToMatch);

    return useCallback(
        (target: SearchMatchTarget) => {
            const { tabKey, paragraphIndex, matchIndex } = target;
            setDocumentViewQuery(tabKey, {
                documentTitle: target.documentTitle,
                textContentLength: 0,
                matches: [],
                matchedParagraphs: target.matchedParagraphs,
                term: target.term,
                mode: target.mode,
            });
            openSearchBar(tabKey, true);
            setCurrentMatchIndex(tabKey, matchIndex);
            setCurrentParagraphIndex(tabKey, paragraphIndex);
            requestScrollToMatch(tabKey, matchIndex, paragraphIndex);
        },
        [
            openSearchBar,
            requestScrollToMatch,
            setCurrentMatchIndex,
            setCurrentParagraphIndex,
            setDocumentViewQuery,
        ],
    );
}
