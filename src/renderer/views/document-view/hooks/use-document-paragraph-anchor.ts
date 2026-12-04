import { useEffect, useLayoutEffect, useRef } from 'react';
import type { RefObject } from 'react';
import { getDocumentIdentityKey, type DocumentIdentity } from '@shared/types';
import { useAppStore } from '@renderer/stores/app.store';
import { useDocumentViewStore } from '@renderer/stores/document-view.store';
import { useThemeStore } from '@renderer/stores/theme.store';
import { msSinceUserScroll } from '@renderer/utils/user-scroll';
import {
    captureReadingAnchor,
    hasReadingAnchorDrifted,
    isVoiceReadingInView,
    placeAtReadingAnchor,
    type ReadingAnchor,
} from './reading-anchor';

interface UseDocumentParagraphAnchorOptions {
    containerRef: RefObject<HTMLDivElement | null>;
    documentIdentity: DocumentIdentity | null;
    pendingParagraphIndex: number | null;
    scrollerShown: boolean;
}

/** Frames in a row the text must stay put before a layout change counts as settled. */
const SETTLED_FRAMES = 3;
const MAX_SETTLE_FRAMES = 60;
const SCROLL_TOLERANCE_PX = 1;

/** Settings that reflow the document; the anchor is taken before React applies them. */
function subscribeToReflowingSettings(onBeforeReflow: () => void): () => void {
    const unsubscribers = [
        useAppStore.subscribe((state, previous) => {
            if (
                state.readingMode !== previous.readingMode ||
                state.sidebarHidden !== previous.sidebarHidden
            ) {
                onBeforeReflow();
            }
        }),
        useDocumentViewStore.subscribe((state, previous) => {
            if (state.zoom !== previous.zoom) onBeforeReflow();
        }),
        useThemeStore.subscribe((state, previous) => {
            if (state.fontSizeOption !== previous.fontSizeOption) onBeforeReflow();
        }),
    ];
    return () => unsubscribers.forEach((unsubscribe) => unsubscribe());
}

function isAtScrollEnd(scroller: HTMLElement): boolean {
    return scroller.scrollTop >= scroller.scrollHeight - scroller.clientHeight - 1;
}

/**
 * Keeps the text the reader is on at the same place on screen while the layout around it
 * changes: reading mode, the sidebar, the text size, the window size, the search bar.
 * The anchor follows every scroll, and is placed back after each resize of the view and over
 * the frames that follow a reflowing setting, until the layout is still.
 */
function keepReadingPlace(
    scroller: HTMLElement,
    targetParagraphIndex: () => number | null,
): () => void {
    let anchor: ReadingAnchor | null = null;
    let settleFrame = 0;
    let settleStartedAt = 0;

    const capture = () => {
        anchor = captureReadingAnchor(scroller, targetParagraphIndex());
    };

    const place = (): number => {
        if (!anchor) return 0;
        const placed = placeAtReadingAnchor(scroller, anchor);
        anchor = placed.anchor;
        return placed.moved;
    };

    /** Something other than this keeper moved the view since: its place is the one to keep. */
    const movedByOthers = () => {
        if (!anchor) return true;
        const shift = scroller.scrollTop - anchor.scrollTop;
        const clampedAtEnd = shift < 0 && isAtScrollEnd(scroller);
        return Math.abs(shift) > SCROLL_TOLERANCE_PX && !clampedAtEnd;
    };

    const isSettling = () => settleFrame !== 0;

    const stopSettling = () => {
        cancelAnimationFrame(settleFrame);
        settleFrame = 0;
    };

    const settle = () => {
        stopSettling();
        settleStartedAt = performance.now();
        let frames = 0;
        let stillFrames = 0;
        const step = () => {
            frames += 1;
            stillFrames = place() === 0 ? stillFrames + 1 : 0;
            settleFrame =
                stillFrames < SETTLED_FRAMES && frames < MAX_SETTLE_FRAMES
                    ? requestAnimationFrame(step)
                    : 0;
        };
        settleFrame = requestAnimationFrame(step);
    };

    // While the layout changes, the browser clamps the view to the passing heights; only the
    // reader's own wheel, keys or drag may take over then
    const readerScrolledWhileSettling = () =>
        msSinceUserScroll(scroller) < performance.now() - settleStartedAt;

    const onScroll = () => {
        if (scroller.clientHeight <= 0) return;
        if (isSettling() ? !readerScrolledWhileSettling() : !movedByOthers()) return;
        stopSettling();
        capture();
    };

    const onResize = () => {
        if (scroller.clientHeight <= 0) return;
        if (!isSettling() && movedByOthers()) capture();
        else place();
    };

    const isStale = () =>
        !anchor ||
        movedByOthers() ||
        hasReadingAnchorDrifted(scroller, anchor) ||
        isVoiceReadingInView(scroller);

    // A toggle and its way back keep the same anchor, so the reader lands where they started
    const beforeReflow = () => {
        if (!isSettling() && isStale()) capture();
        settle();
    };

    scroller.addEventListener('scroll', onScroll, { passive: true });
    const resizeObserver = new ResizeObserver(onResize);
    resizeObserver.observe(scroller);
    const unsubscribe = subscribeToReflowingSettings(beforeReflow);

    return () => {
        stopSettling();
        unsubscribe();
        resizeObserver.disconnect();
        scroller.removeEventListener('scroll', onScroll);
    };
}

/**
 * Every document type renders its paragraphs through DocumentBody as `[data-paragraph-index]`
 * elements inside its scroller, and that is all this needs, so a new type keeps the reader's
 * place without code of its own.
 */
export function useDocumentParagraphAnchor({
    containerRef,
    documentIdentity,
    pendingParagraphIndex,
    scrollerShown,
}: UseDocumentParagraphAnchorOptions): void {
    const documentKey = documentIdentity ? getDocumentIdentityKey(documentIdentity) : null;
    const pendingParagraphIndexRef = useRef(pendingParagraphIndex);

    useLayoutEffect(() => {
        pendingParagraphIndexRef.current = pendingParagraphIndex;
    }, [pendingParagraphIndex]);

    useEffect(() => {
        const scroller = containerRef.current;
        if (!scrollerShown || !scroller || !documentKey) return;
        return keepReadingPlace(scroller, () => pendingParagraphIndexRef.current);
    }, [containerRef, documentKey, scrollerShown]);
}
