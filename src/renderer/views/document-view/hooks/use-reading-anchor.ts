import { useEffect, useLayoutEffect, useRef } from 'react';
import type { RefObject } from 'react';
import { getDocumentIdentityKey, type DocumentIdentity } from '@shared/types';
import { useAppStore } from '@renderer/stores/app.store';
import { useDocumentViewStore } from '@renderer/stores/document-view.store';
import { useThemeStore } from '@renderer/stores/theme.store';
import { isGliding, stopGlide } from '@renderer/utils/scroll-glide';
import { isJumpMoving, msSinceUserScroll } from '@renderer/utils/user-scroll';
import {
    captureReadingAnchor,
    hasReadingAnchorDrifted,
    isVoiceReadingInView,
    placeAtReadingAnchor,
    type ReadingAnchor,
} from '../reading-anchor';

interface UseReadingAnchorOptions {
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

function isMovedByOtherCode(scroller: HTMLElement): boolean {
    return isGliding(scroller) || isJumpMoving(scroller);
}

/**
 * Keeps the text the reader is on at the same place on screen while the layout around it
 * changes: reading mode, the sidebar, the text size, the window size, the search bar.
 * The anchor follows the scroll, and is placed back after each resize of the view and over
 * the frames that follow a reflowing setting, until the layout is still or other code moves
 * the view.
 */
function keepReadingPlace(
    scroller: HTMLElement,
    targetParagraphIndex: () => number | null,
): () => void {
    let anchor: ReadingAnchor | null = null;
    let settleFrame = 0;
    let settleStartedAt = 0;
    let placedWhileSettling = false;
    let frameWork = 0;
    let captureDue = false;
    let driftCheckDue = false;

    const capture = () => {
        captureDue = false;
        anchor = captureReadingAnchor(scroller, targetParagraphIndex());
    };

    const place = (): number => {
        if (!anchor) return 0;
        const placed = placeAtReadingAnchor(scroller, anchor);
        anchor = placed.anchor;
        return placed.moved;
    };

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

    const doFrameWork = () => {
        frameWork = 0;
        if (captureDue) capture();
        if (driftCheckDue) {
            driftCheckDue = false;
            if (!isSettling() && anchor && hasReadingAnchorDrifted(scroller, anchor)) capture();
        }
    };

    const scheduleFrameWork = () => {
        frameWork ||= requestAnimationFrame(doFrameWork);
    };

    const flushCapture = () => {
        if (!captureDue) return;
        cancelAnimationFrame(frameWork);
        frameWork = 0;
        capture();
    };

    const queueCapture = () => {
        captureDue = true;
        scheduleFrameWork();
    };

    const settle = () => {
        stopSettling();
        settleStartedAt = performance.now();
        placedWhileSettling = false;
        let frames = 0;
        let stillFrames = 0;
        const step = () => {
            frames += 1;
            if (isMovedByOtherCode(scroller)) {
                settleFrame = 0;
                return;
            }
            stillFrames = place() === 0 ? stillFrames + 1 : 0;
            placedWhileSettling = true;
            settleFrame =
                stillFrames < SETTLED_FRAMES && frames < MAX_SETTLE_FRAMES
                    ? requestAnimationFrame(step)
                    : 0;
        };
        settleFrame = requestAnimationFrame(step);
    };

    const readerScrolledWhileSettling = () =>
        msSinceUserScroll(scroller) < performance.now() - settleStartedAt;

    // Until the first placing after a reflow, the browser clamps the view to the passing
    // heights; those moves are not anyone's, so only the reader's own scroll counts then
    const isOthersScroll = () => {
        if (!movedByOthers()) return false;
        return !isSettling() || placedWhileSettling || readerScrolledWhileSettling();
    };

    const onScroll = () => {
        if (scroller.clientHeight <= 0 || !isOthersScroll()) return;
        stopSettling();
        queueCapture();
    };

    const onResize = () => {
        if (scroller.clientHeight <= 0) return;
        if (captureDue) flushCapture();
        else if (!isSettling() && movedByOthers()) capture();
        else place();
    };

    const onContentChange = () => {
        driftCheckDue = true;
        scheduleFrameWork();
    };

    const isStale = () =>
        !anchor ||
        movedByOthers() ||
        hasReadingAnchorDrifted(scroller, anchor) ||
        isVoiceReadingInView(scroller);

    // A toggle and its way back keep the same anchor, so the reader lands where they started
    const beforeReflow = () => {
        stopGlide(scroller);
        flushCapture();
        if (!isSettling() && isStale()) capture();
        settle();
    };

    scroller.addEventListener('scroll', onScroll, { passive: true });
    const resizeObserver = new ResizeObserver(onResize);
    resizeObserver.observe(scroller);
    const mutationObserver = new MutationObserver(onContentChange);
    mutationObserver.observe(scroller, { childList: true, subtree: true, characterData: true });
    const unsubscribe = subscribeToReflowingSettings(beforeReflow);

    return () => {
        stopSettling();
        cancelAnimationFrame(frameWork);
        unsubscribe();
        mutationObserver.disconnect();
        resizeObserver.disconnect();
        scroller.removeEventListener('scroll', onScroll);
    };
}

/**
 * Every document type renders its paragraphs through DocumentBody as `[data-paragraph-index]`
 * elements inside its scroller, and that is all this needs, so a new type keeps the reader's
 * place without code of its own.
 */
export function useReadingAnchor({
    containerRef,
    documentIdentity,
    pendingParagraphIndex,
    scrollerShown,
}: UseReadingAnchorOptions): void {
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
