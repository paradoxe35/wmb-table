import { useTtsStore } from '@renderer/stores/tts.store';
import { browserTts } from '@renderer/services/browser-tts';
import { resetFinishedDocument } from '@renderer/views/document-view/hooks/finished-reading';
import { SEGMENT_GAP_MS, type TtsPlaybackState, type TtsSegment } from '@shared/tts.types';

export type BrowserPlaybackActions = {
    markCompletedNaturally(): void;
    reset(): void;
    setPlaybackState(state: TtsPlaybackState): void;
};

type TtsStatus = 'idle' | 'loading' | 'playing' | 'paused' | 'error';

let browserTtsGapTimer: ReturnType<typeof setTimeout> | null = null;
let readingLanguage = '';
let browserPendingGap: {
    segments: TtsSegment[];
    index: number;
    actions: BrowserPlaybackActions;
    getStatus: () => TtsStatus;
    waitedMs: number;
    startedAt: number | null;
} | null = null;

export function clearBrowserTtsTimer(): void {
    if (browserTtsGapTimer != null) {
        clearTimeout(browserTtsGapTimer);
        browserTtsGapTimer = null;
    }
    browserPendingGap = null;
}

function getBrowserGapRemainingMs(): number {
    if (!browserPendingGap) {
        return 0;
    }
    const gapMs = useTtsStore.getState().settings?.segmentGapMs ?? SEGMENT_GAP_MS;
    return Math.max(0, gapMs - browserPendingGap.waitedMs);
}

function captureBrowserGapProgress(): void {
    if (!browserPendingGap || browserPendingGap.startedAt == null) {
        return;
    }

    browserPendingGap.waitedMs += Date.now() - browserPendingGap.startedAt;
    browserPendingGap.startedAt = null;
}

function armBrowserGapTimer(): void {
    if (!browserPendingGap) {
        return;
    }

    if (browserTtsGapTimer != null) {
        clearTimeout(browserTtsGapTimer);
        browserTtsGapTimer = null;
    }

    const remainingMs = getBrowserGapRemainingMs();
    if (remainingMs <= 0) {
        const pending = browserPendingGap;
        browserPendingGap = null;
        if (pending.getStatus() === 'idle' || pending.getStatus() === 'paused') {
            return;
        }
        playBrowserSegment(pending.segments, pending.index, pending.actions, pending.getStatus);
        return;
    }

    browserPendingGap.startedAt = Date.now();
    browserTtsGapTimer = setTimeout(() => {
        browserTtsGapTimer = null;
        captureBrowserGapProgress();

        if (!browserPendingGap) {
            return;
        }
        if (browserPendingGap.getStatus() === 'idle') {
            browserPendingGap = null;
            return;
        }
        if (browserPendingGap.getStatus() === 'paused') {
            return;
        }

        if (getBrowserGapRemainingMs() > 0) {
            armBrowserGapTimer();
            return;
        }

        const pending = browserPendingGap;
        browserPendingGap = null;
        playBrowserSegment(pending.segments, pending.index, pending.actions, pending.getStatus);
    }, remainingMs);
}

function scheduleBrowserNextSegment(
    segments: TtsSegment[],
    index: number,
    actions: BrowserPlaybackActions,
    getStatus: () => TtsStatus,
    alreadyWaited = 0,
): void {
    browserPendingGap = {
        segments,
        index,
        actions,
        getStatus,
        waitedMs: alreadyWaited,
        startedAt: null,
    };
    armBrowserGapTimer();
}

function pauseBrowserGapTimer(): boolean {
    if (!browserPendingGap) {
        return false;
    }
    if (browserTtsGapTimer != null) {
        clearTimeout(browserTtsGapTimer);
        browserTtsGapTimer = null;
    }
    captureBrowserGapProgress();
    return true;
}

export function resumeBrowserGapTimer(): boolean {
    if (!browserPendingGap) {
        return false;
    }
    armBrowserGapTimer();
    return true;
}

export function resyncBrowserGapTimer(): void {
    if (!browserPendingGap) {
        return;
    }
    if (browserTtsGapTimer != null) {
        clearTimeout(browserTtsGapTimer);
        browserTtsGapTimer = null;
    }
    captureBrowserGapProgress();
    if (browserPendingGap.getStatus() === 'paused') {
        return;
    }
    armBrowserGapTimer();
}

export function playBrowserSegment(
    segments: TtsSegment[],
    index: number,
    actions: BrowserPlaybackActions,
    getStatus: () => TtsStatus,
): void {
    clearBrowserTtsTimer();

    const settings = useTtsStore.getState().settings;
    if (!settings) {
        actions.reset();
        return;
    }

    if (index >= segments.length) {
        actions.markCompletedNaturally();
        resetFinishedDocument(useTtsStore.getState().lastCompletedDocumentKey);
        actions.reset();
        return;
    }

    actions.setPlaybackState({
        status: 'playing',
        currentSegmentIndex: index,
        totalSegments: segments.length,
        provider: 'browser',
    });

    const cfg = settings.providers.browser;

    browserTts.speak(
        segments[index].text,
        cfg?.voiceId,
        {
            language: readingLanguage,
            rate: settings.rate,
            pitch: cfg?.pitch,
            volume: cfg?.volume,
        },
        () => {
            if (getStatus() === 'idle') return;
            scheduleBrowserNextSegment(segments, index + 1, actions, getStatus);
        },
    );
}

/**
 * Chromium's speechSynthesis.resume() often stays silent and fires no event with OS voices,
 * so a pause cancels and resume speaks the segment again.
 */
export function pauseBrowserReading(): void {
    const state = useTtsStore.getState();
    if (state.activeProvider !== 'browser') return;
    if (state.status !== 'playing' && state.status !== 'loading') return;
    if (!pauseBrowserGapTimer()) {
        browserTts.cancel();
    }
    state.setPlaybackState({
        status: 'paused',
        currentSegmentIndex: state.currentSegmentIndex,
        totalSegments: state.totalSegments,
        provider: 'browser',
    });
}

export function startBrowserReading(
    segments: TtsSegment[],
    startIndex: number,
    language: string,
    actions: BrowserPlaybackActions,
    getStatus: () => TtsStatus,
): void {
    readingLanguage = language;
    playBrowserSegment(segments, startIndex, actions, getStatus);
}
