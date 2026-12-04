import { useEffect, useLayoutEffect, useMemo } from 'react';
import { useSearchStore, useDocumentTabsStore, selectActiveTabKey } from '@renderer/stores';
import type { DocumentIdentity } from '@shared/types';
import { pendingNavigationMatchesDocument } from '@renderer/utils/pending-navigation';
import { paragraphContainsAllWords } from '@renderer/utils/searchable';
import { scrollToDocumentStart, scrollToParagraph } from '@renderer/utils/scroll-to-paragraph';
import type { DocumentSearchParagraphMatch, HighlightRange, SearchMode } from '@shared/types';
import { isParagraphReference } from '@shared/types';
import { scrollToBookPage } from '../book-page-jump';

// ---------------------------------------------------------------------------
// Search highlight query
// ---------------------------------------------------------------------------

export interface SearchHighlightState {
    term: string;
    mode: SearchMode;
    matchedParagraphIndices: number[] | null;
    highlightsByParagraph: Map<number, HighlightRange[]>;
}

function buildSearchHighlightMaps(matches: DocumentSearchParagraphMatch[] | undefined) {
    if (!matches || matches.length === 0) {
        return {
            matchedParagraphIndices: null,
            highlightsByParagraph: new Map<number, HighlightRange[]>(),
        };
    }

    return {
        matchedParagraphIndices: matches.map((match) => match.paragraphIndex),
        highlightsByParagraph: new Map(
            matches.map((match) => [match.paragraphIndex, match.highlights ?? []]),
        ),
    };
}

export function useSearchHighlight(): SearchHighlightState | null {
    const activeTabKey = useDocumentTabsStore(selectActiveTabKey);
    const query = useSearchStore((s) =>
        activeTabKey ? s.documentViewQueries[activeTabKey] : null,
    );
    return useMemo(() => {
        if (!query?.term) return null;
        const { matchedParagraphIndices, highlightsByParagraph } = buildSearchHighlightMaps(
            query.matchedParagraphs,
        );
        return {
            term: query.term,
            mode: query.mode,
            matchedParagraphIndices,
            highlightsByParagraph,
        };
    }, [query]);
}

// ---------------------------------------------------------------------------
// Reference navigation (highlights, notes, subjects, links)
// ---------------------------------------------------------------------------

export type ReferenceNavigationOptions = {
    contentReady: boolean;
    documentIdentity: DocumentIdentity | null;
};

export function useReferenceNavigation(
    containerRef: React.RefObject<HTMLDivElement | null>,
    options: ReferenceNavigationOptions,
) {
    const pendingNavigation = useDocumentTabsStore((s) => s.pendingNavigation);
    const clearPendingNavigation = useDocumentTabsStore((s) => s.setPendingNavigation);

    useLayoutEffect(() => {
        if (!pendingNavigation || !options.contentReady || !options.documentIdentity) return;
        if (!pendingNavigationMatchesDocument(pendingNavigation, options.documentIdentity)) return;
        if (!containerRef.current) return;

        const ref = pendingNavigation.documentReference;
        const paragraphIndex = ref
            ? isParagraphReference(ref)
                ? ref.paragraphIndex
                : ref.tree[0]
            : undefined;
        if (paragraphIndex == null) {
            clearPendingNavigation(null);
            return;
        }

        const { bookPage, atStart } = pendingNavigation;
        const land = () => {
            if (atStart) return scrollToDocumentStart(containerRef.current);
            return bookPage
                ? scrollToBookPage(containerRef.current, bookPage)
                : scrollToParagraph(containerRef.current, paragraphIndex);
        };

        // Try immediate scroll (before paint)
        land();

        // Fallback: retry with rAF if DOM isn't ready yet
        let raf = 0;
        let attemptsLeft = 120;
        const tryScroll = () => {
            if (land()) {
                clearPendingNavigation(null);
                return;
            }
            if (attemptsLeft <= 0) return;
            attemptsLeft -= 1;
            raf = requestAnimationFrame(tryScroll);
        };
        raf = requestAnimationFrame(tryScroll);
        return () => cancelAnimationFrame(raf);
    }, [
        pendingNavigation,
        options.contentReady,
        options.documentIdentity,
        clearPendingNavigation,
        containerRef,
    ]);
}

// ---------------------------------------------------------------------------
// Search match navigation (paragraph-based)
// ---------------------------------------------------------------------------

export function useMatchNavigation(
    containerRef: React.RefObject<HTMLDivElement | null>,
    tabKey: string | null,
    search: SearchHighlightState | null,
    paragraphs: { paragraphIndex: number; content: string }[],
    enabled = true,
) {
    const setTotalMatches = useSearchStore((s) => s.setTotalMatches);
    const setCurrentMatchIndex = useSearchStore((s) => s.setCurrentMatchIndex);
    const setCurrentParagraphIndex = useSearchStore((s) => s.setCurrentParagraphIndex);
    const clearScrollToMatchRequest = useSearchStore((s) => s.clearScrollToMatchRequest);
    const uiState = useSearchStore((s) => (tabKey ? s.searchUiByTab[tabKey] : undefined));

    const matchingParagraphIndices = useMemo(() => {
        if (!enabled || !search || paragraphs.length === 0) return [] as number[];
        if (search.matchedParagraphIndices) return search.matchedParagraphIndices;
        return paragraphs
            .filter((p) => paragraphContainsAllWords(p.content, search.term, search.mode))
            .map((p) => p.paragraphIndex);
    }, [enabled, search, paragraphs]);

    const total = matchingParagraphIndices.length;
    const currentMatchIndex = uiState?.currentMatchIndex ?? 0;
    const requestedParagraphIndex = uiState?.requestedParagraphIndex ?? null;
    const requestedMatchIndex = uiState?.requestedMatchIndex ?? null;

    const resolvedMatchIndex = useMemo(() => {
        if (requestedParagraphIndex != null) {
            const paragraphMatchIndex = matchingParagraphIndices.indexOf(requestedParagraphIndex);
            return paragraphMatchIndex >= 0 ? paragraphMatchIndex : null;
        }
        if (requestedMatchIndex != null) {
            return total > 0 ? Math.min(requestedMatchIndex, total - 1) : requestedMatchIndex;
        }
        return null;
    }, [requestedParagraphIndex, requestedMatchIndex, matchingParagraphIndices, total]);

    const requestedTargetParagraphIndex = useMemo(() => {
        if (requestedParagraphIndex != null) return requestedParagraphIndex;
        if (requestedMatchIndex == null || total === 0) return null;
        return matchingParagraphIndices[Math.min(requestedMatchIndex, total - 1)] ?? null;
    }, [requestedParagraphIndex, requestedMatchIndex, matchingParagraphIndices, total]);

    useEffect(() => {
        if (!enabled || !tabKey) return;
        setTotalMatches(tabKey, total);
    }, [enabled, tabKey, total, setTotalMatches]);

    useEffect(() => {
        if (!enabled || !tabKey || total === 0 || resolvedMatchIndex == null) return;
        if (currentMatchIndex !== resolvedMatchIndex) {
            setCurrentMatchIndex(tabKey, resolvedMatchIndex);
        }
    }, [enabled, tabKey, total, resolvedMatchIndex, currentMatchIndex, setCurrentMatchIndex]);

    useEffect(() => {
        if (
            !enabled ||
            !tabKey ||
            total === 0 ||
            resolvedMatchIndex == null ||
            requestedTargetParagraphIndex == null
        ) {
            return;
        }

        let raf = 0;
        let attemptsLeft = 120;
        let cancelled = false;

        const tryScroll = () => {
            if (cancelled) return;
            if (scrollToParagraph(containerRef.current, requestedTargetParagraphIndex)) {
                clearScrollToMatchRequest(tabKey);
                return;
            }
            if (attemptsLeft <= 0) return;
            attemptsLeft -= 1;
            raf = requestAnimationFrame(tryScroll);
        };

        raf = requestAnimationFrame(tryScroll);
        return () => {
            cancelled = true;
            cancelAnimationFrame(raf);
        };
    }, [
        enabled,
        tabKey,
        total,
        resolvedMatchIndex,
        requestedTargetParagraphIndex,
        clearScrollToMatchRequest,
        containerRef,
    ]);

    const activeParagraphIndex =
        requestedTargetParagraphIndex ?? matchingParagraphIndices[currentMatchIndex] ?? -1;

    useEffect(() => {
        if (!enabled || !tabKey) return;
        const nextParagraphIndex = activeParagraphIndex >= 0 ? activeParagraphIndex : null;
        if (uiState?.currentParagraphIndex !== nextParagraphIndex) {
            setCurrentParagraphIndex(tabKey, nextParagraphIndex);
        }
    }, [
        enabled,
        tabKey,
        activeParagraphIndex,
        uiState?.currentParagraphIndex,
        setCurrentParagraphIndex,
    ]);

    return { activeParagraphIndex };
}
