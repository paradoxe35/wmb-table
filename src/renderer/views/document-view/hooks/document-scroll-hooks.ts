import { type RefObject, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
    useAppStore,
    useSearchStore,
    useDocumentTabsStore,
    useDocumentViewStore,
    selectActiveTab,
    selectActiveTabKey,
} from '@renderer/stores';
import { pendingNavigationMatchesTab } from '@renderer/utils/pending-navigation';
import { debounce } from '@renderer/utils/functions';
import type { ReadingPosition } from '@shared/types';
import { followPause, msSinceUserScroll } from '@renderer/utils/user-scroll';
import { clearReadingFinished, isReadingFinished } from './finished-reading';

/** A scroll this soon after wheel, keys or drag is the reader's own. */
const OWN_SCROLL_WINDOW_MS = 1_000;

type ScrollRestoreOptions = {
    contentReady?: boolean;
    restoreIdentity?: string | null;
    readingPositionKey?: string | null;
};

type ResolvedScrollRestoreOptions = {
    contentReady: boolean;
    restoreIdentity: string | null;
    readingPositionKey: string | null;
};

type RestoreState = {
    restoreScrollRatio: number;
    restoreToken: string | null;
    saveToken: string | null;
};

function resolveScrollRestoreOptions(
    options: ScrollRestoreOptions,
    rememberReadingPosition: boolean,
): ResolvedScrollRestoreOptions {
    return {
        contentReady: options.contentReady ?? true,
        restoreIdentity: options.restoreIdentity ?? null,
        readingPositionKey: rememberReadingPosition ? (options.readingPositionKey ?? null) : null,
    };
}

function buildRestoreState({
    activeTabKey,
    activeTabScrollY,
    contentReady,
    rememberReadingPosition,
    readingPositionKey,
    restoreIdentity,
    savedPosition,
    savedPositionLoaded,
}: {
    activeTabKey: string | null;
    activeTabScrollY: number | undefined;
    contentReady: boolean;
    rememberReadingPosition: boolean;
    readingPositionKey: string | null;
    restoreIdentity: string | null;
    savedPosition: ReadingPosition | null;
    savedPositionLoaded: boolean;
}): RestoreState {
    const restoreScrollRatio = rememberReadingPosition
        ? (savedPosition?.scrollY ?? activeTabScrollY ?? 0)
        : 0;

    const hasImmediateScroll = activeTabScrollY != null;
    const waitingOnPersistedPosition = !!readingPositionKey && !savedPositionLoaded;
    const canRestore =
        contentReady && !!restoreIdentity && (hasImmediateScroll || !waitingOnPersistedPosition);

    const restoreSource = rememberReadingPosition ? (hasImmediateScroll ? 'tab' : 'saved') : 'top';

    return {
        restoreScrollRatio,
        restoreToken:
            canRestore && activeTabKey && restoreIdentity
                ? `${activeTabKey}::${restoreIdentity}::${restoreSource}`
                : null,
        saveToken:
            rememberReadingPosition && contentReady && activeTabKey && restoreIdentity
                ? `${activeTabKey}::${restoreIdentity}`
                : null,
    };
}

export function useDocumentZoom(zoom: number) {
    const setZoom = useDocumentViewStore((s) => s.setZoom);

    const zoomIn = useCallback(() => {
        setZoom(Math.min(zoom + 10, 200));
    }, [zoom, setZoom]);

    const zoomOut = useCallback(() => {
        setZoom(Math.max(zoom - 10, 50));
    }, [zoom, setZoom]);

    return { zoomIn, zoomOut };
}

export function useScrollAndZoom(
    containerRef: React.RefObject<HTMLDivElement | null>,
    options: ScrollRestoreOptions = {},
) {
    const activeTab = useDocumentTabsStore(selectActiveTab);
    const updateTabScroll = useDocumentTabsStore((s) => s.updateTabScroll);
    const activeTabKey = useDocumentTabsStore(selectActiveTabKey);
    const rememberReadingPosition = useAppStore((s) => s.rememberReadingPosition);
    const zoom = useDocumentViewStore((s) => s.zoom);
    const lastRestoredKeyRef = useRef<string | null>(null);
    const [savedPosition, setSavedPosition] = useState<ReadingPosition | null>(null);
    const [savedPositionLoaded, setSavedPositionLoaded] = useState(false);
    const resolvedOptions = resolveScrollRestoreOptions(options, rememberReadingPosition);
    const { contentReady, restoreIdentity, readingPositionKey } = resolvedOptions;

    const { restoreScrollRatio, restoreToken, saveToken } = buildRestoreState({
        activeTabKey,
        activeTabScrollY: activeTab?.scrollY,
        contentReady,
        rememberReadingPosition,
        readingPositionKey,
        restoreIdentity,
        savedPosition,
        savedPositionLoaded,
    });

    useEffect(() => {
        if (!readingPositionKey) {
            setSavedPosition(null);
            setSavedPositionLoaded(true);
            return;
        }

        let cancelled = false;
        setSavedPosition(null);
        setSavedPositionLoaded(false);

        window.api.documents
            .getReadingPosition(readingPositionKey)
            .then((position) => {
                if (!cancelled) setSavedPosition(position);
            })
            .catch(() => {
                if (!cancelled) setSavedPosition(null);
            })
            .finally(() => {
                if (!cancelled) setSavedPositionLoaded(true);
            });

        return () => {
            cancelled = true;
        };
    }, [readingPositionKey]);

    // Reset the restore guard when the active tab changes so scroll is
    // re-applied when the user switches back to a previously viewed tab.
    useEffect(() => {
        lastRestoredKeyRef.current = null;
    }, [activeTabKey]);

    // A link or page jump can land before the saved position has loaded; restoring it then would undo the landing.
    const shownDocumentKey =
        contentReady && activeTabKey && restoreIdentity
            ? `${activeTabKey}::${restoreIdentity}`
            : null;
    const navigatedDocumentKeyRef = useRef<string | null>(null);
    useLayoutEffect(() => {
        const state = useDocumentTabsStore.getState();
        navigatedDocumentKeyRef.current =
            shownDocumentKey &&
            pendingNavigationMatchesTab(state.pendingNavigation, selectActiveTab(state))
                ? shownDocumentKey
                : null;
    }, [shownDocumentKey]);

    useLayoutEffect(() => {
        if (!restoreToken || !containerRef.current || !activeTab) {
            return;
        }
        if (lastRestoredKeyRef.current === restoreToken) {
            return;
        }

        lastRestoredKeyRef.current = restoreToken;

        // Skip scroll restoration when a pending navigation will handle scrolling.
        // Read as snapshot to avoid re-running this effect when pending state clears.
        const pending = useDocumentTabsStore.getState().pendingNavigation;
        if (
            pendingNavigationMatchesTab(pending, activeTab) ||
            navigatedDocumentKeyRef.current === shownDocumentKey
        ) {
            return;
        }
        const pendingSearch = activeTabKey
            ? useSearchStore.getState().searchUiByTab[activeTabKey]
            : undefined;

        if (
            pendingSearch?.requestedParagraphIndex != null ||
            pendingSearch?.requestedMatchIndex != null
        ) {
            return;
        }
        const el = containerRef.current;
        let frameId = 0;
        let attemptsLeft = 12;

        const restoreScroll = () => {
            const maxScroll = Math.max(0, el.scrollHeight - el.clientHeight);
            const targetScrollTop = restoreScrollRatio * maxScroll;
            el.scrollTop = targetScrollTop;

            if (
                maxScroll === 0 ||
                Math.abs(el.scrollTop - targetScrollTop) <= 1 ||
                attemptsLeft <= 0
            ) {
                return;
            }

            attemptsLeft -= 1;
            frameId = requestAnimationFrame(restoreScroll);
        };

        restoreScroll();
        return () => cancelAnimationFrame(frameId);
    }, [activeTab, activeTabKey, restoreScrollRatio, restoreToken, shownDocumentKey, containerRef]);

    useLayoutEffect(() => {
        const el = containerRef.current;
        if (!el || !saveToken || !activeTabKey || !rememberReadingPosition) {
            return;
        }

        const getScrollRatio = () => {
            const maxScroll = Math.max(0, el.scrollHeight - el.clientHeight);
            return maxScroll === 0 ? 0 : el.scrollTop / maxScroll;
        };

        // Opening the document again (a search hit, a link) saves where the reader goes; only a view
        // already open when the voice finished is held at the start
        clearReadingFinished(readingPositionKey);
        let lastScrollRatio = getScrollRatio();
        // Read to the end by the voice: the document opens at the start next time
        const ratioToSave = () => (isReadingFinished(readingPositionKey) ? 0 : lastScrollRatio);
        const handler = debounce(() => {
            if (readingPositionKey) {
                void window.api.documents.saveReadingPosition(readingPositionKey, ratioToSave());
            }
        }, 500);

        const onScroll = () => {
            // Ignore scroll resets caused by parent becoming display:none
            if (!el.offsetParent) return;
            if (isReadingFinished(readingPositionKey)) {
                // Follow reading's last glide is not the reader moving on; a jump to a paragraph is
                const moved =
                    msSinceUserScroll(el) <= OWN_SCROLL_WINDOW_MS || followPause(el) === 'jump';
                if (!moved) return;
                clearReadingFinished(readingPositionKey);
            }
            lastScrollRatio = getScrollRatio();
            handler();
        };
        el.addEventListener('scroll', onScroll, { passive: true });
        return () => {
            handler.cancel();
            el.removeEventListener('scroll', onScroll);
            const ratio = ratioToSave();
            updateTabScroll(activeTabKey, ratio);
            setSavedPosition((prev) => (prev ? { ...prev, scrollY: ratio } : prev));
            if (readingPositionKey) {
                void window.api.documents.saveReadingPosition(readingPositionKey, ratio);
            }
            clearReadingFinished(readingPositionKey);
        };
    }, [
        activeTabKey,
        readingPositionKey,
        rememberReadingPosition,
        saveToken,
        updateTabScroll,
        containerRef,
    ]);

    return { zoom };
}

export function useScrolledPastTitle(
    containerRef: RefObject<HTMLElement | null>,
    contentReady: boolean,
    titleSelector: string = '.sermon-content-header',
): boolean {
    const [scrolledPast, setScrolledPast] = useState(false);
    const mainView = useAppStore((s) => s.mainView);

    const measureTitleVisibility = useCallback(() => {
        const container = containerRef.current;
        if (!container) {
            return false;
        }

        const titleEl = container.querySelector<HTMLElement>(titleSelector);
        if (!titleEl) {
            return false;
        }

        const containerRect = container.getBoundingClientRect();
        const titleRect = titleEl.getBoundingClientRect();
        const isIntersecting =
            titleRect.bottom > containerRect.top && titleRect.top < containerRect.bottom;

        return !isIntersecting;
    }, [containerRef, titleSelector]);

    useLayoutEffect(() => {
        if (!contentReady || mainView !== 'document') {
            setScrolledPast(false);
            return;
        }

        setScrolledPast(measureTitleVisibility());
    }, [contentReady, mainView, measureTitleVisibility]);

    useEffect(() => {
        if (!contentReady || mainView !== 'document') {
            setScrolledPast(false);
            return;
        }

        const container = containerRef.current;
        if (!container) return;

        const titleEl = container.querySelector(titleSelector);
        if (!titleEl) return;

        const observer = new IntersectionObserver(
            (entries) => {
                const entry = entries[0];
                if (entry) setScrolledPast(!entry.isIntersecting);
            },
            { root: container, threshold: 0 },
        );
        observer.observe(titleEl);

        return () => observer.disconnect();
    }, [contentReady, containerRef, mainView, titleSelector]);

    return scrolledPast;
}
