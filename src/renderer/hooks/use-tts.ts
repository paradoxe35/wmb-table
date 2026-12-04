import { useCallback, useEffect, useRef } from 'react';
import { message } from 'antd';
import i18next from 'i18next';
import { selectCanResume, useTtsStore } from '@renderer/stores/tts.store';
import { browserTts } from '@renderer/services/browser-tts';
import {
    clearBrowserTtsTimer,
    pauseBrowserReading,
    playBrowserSegment,
    resumeBrowserGapTimer,
    startBrowserReading,
    type BrowserPlaybackActions,
} from './browser-reading';
import { ttsAudioPlayer, stopAllTtsPlayback } from '@renderer/services/tts-audio-player';
import { getTtsPlaybackErrorMessage } from '@renderer/lib/tts-error';
import { describeTtsChoiceWarning } from '@renderer/lib/tts-choice-warning';
import { segmentParagraphsBySentence } from '@renderer/lib/tts-segmentation';
import {
    type TtsHighlightMode,
    type TtsSegment,
    type TtsSettings,
    type TtsPlaybackState,
    DEFAULT_TTS_PROVIDER,
    hasSpeakableContent,
} from '@shared/tts.types';

// ── Per-document TTS options ──

export interface UseTtsOptions {
    introText?: string;
    /** Null announces nothing, as for a book line, which the edition does not number. */
    getSegmentLabel?: (paragraphIndex: number) => string | null;
}

type PlaybackActions = BrowserPlaybackActions & {
    setDocumentKey(documentKey: string | null): void;
    setSegments(segments: TtsSegment[]): void;
};

// ── Segmentation ──

async function segmentText(
    paragraphs: { paragraphIndex: number; content: string }[],
    mode: TtsHighlightMode,
    language: string,
    getSegmentLabel?: UseTtsOptions['getSegmentLabel'],
    announceEnabled?: boolean,
): Promise<TtsSegment[]> {
    let contentSegments: TtsSegment[];

    if (mode === 'paragraph') {
        let index = 0;
        contentSegments = [];
        for (const p of paragraphs) {
            const text = p.content.replace(/[*^]/g, '').replace(/\s+/g, ' ').trim();
            if (!text || !hasSpeakableContent(text)) {
                continue;
            }
            contentSegments.push({
                index: index++,
                text,
                paragraphIndex: p.paragraphIndex,
                startOffset: 0,
                endOffset: p.content.length,
            });
        }
    } else {
        contentSegments = await segmentParagraphsBySentence(paragraphs, language);
    }

    if (!announceEnabled || !getSegmentLabel) {
        return contentSegments;
    }

    // Insert announcement segment before the first content segment of each paragraph
    const result: TtsSegment[] = [];
    let lastAnnouncedParagraph: number | null = null;
    for (const seg of contentSegments) {
        const label =
            seg.paragraphIndex !== lastAnnouncedParagraph
                ? getSegmentLabel(seg.paragraphIndex)
                : null;
        lastAnnouncedParagraph = seg.paragraphIndex;
        if (label !== null) {
            result.push({
                index: result.length,
                text: label,
                paragraphIndex: seg.paragraphIndex,
                startOffset: 0,
                endOffset: 0,
            });
        }
        result.push({ ...seg, index: result.length });
    }
    return result;
}

function buildPlaybackSegments(
    contentSegments: TtsSegment[],
    options?: UseTtsOptions,
    readIntroduction?: boolean,
): TtsSegment[] {
    const allSegments: TtsSegment[] = [];
    if (options?.introText && readIntroduction) {
        allSegments.push({
            index: 0,
            text: options.introText,
            paragraphIndex: -1,
            startOffset: 0,
            endOffset: 0,
        });
    }
    for (const seg of contentSegments) {
        allSegments.push({ ...seg, index: allSegments.length });
    }
    return allSegments;
}

export async function startTtsPlayback(
    paragraphs: { paragraphIndex: number; content: string }[],
    language: string,
    documentKey: string,
    options?: UseTtsOptions,
    startParagraphIndex?: number,
): Promise<void> {
    const settings = useTtsStore.getState().settings;
    if (!settings || !paragraphs.length) {
        return;
    }

    const contentSegments = await segmentText(
        paragraphs,
        settings.highlightMode,
        language,
        options?.getSegmentLabel,
        settings.announceSegmentNumbers,
    );
    if (!contentSegments.length) {
        return;
    }

    const allSegments = buildPlaybackSegments(contentSegments, options, settings.readIntroduction);
    const state = useTtsStore.getState();

    const savedIndex =
        startParagraphIndex == null &&
        state.lastStoppedDocumentKey === documentKey &&
        state.lastStoppedSegmentIndex > 0
            ? state.lastStoppedSegmentIndex
            : 0;

    const startIndex =
        startParagraphIndex == null
            ? savedIndex < allSegments.length
                ? savedIndex
                : 0
            : allSegments.findIndex((segment) => segment.paragraphIndex >= startParagraphIndex);

    if (startIndex < 0) {
        return;
    }

    startPlaybackAtIndex(
        allSegments,
        startIndex,
        settings,
        language,
        documentKey,
        {
            markCompletedNaturally: state.markCompletedNaturally,
            reset: state.reset,
            setDocumentKey: state.setDocumentKey,
            setPlaybackState: state.setPlaybackState,
            setSegments: state.setSegments,
        },
        getTtsStatusSnapshot,
    );
}

function getTtsStatusSnapshot(): 'idle' | 'loading' | 'playing' | 'paused' | 'error' {
    return useTtsStore.getState().status;
}

// ── Playback start ──

function startPlaybackAtIndex(
    segments: TtsSegment[],
    startIndex: number,
    settings: TtsSettings,
    language: string,
    documentKey: string,
    actions: PlaybackActions,
    getStatus: () => 'idle' | 'loading' | 'playing' | 'paused' | 'error',
): void {
    actions.setSegments(segments);
    actions.setDocumentKey(documentKey);
    // Set status eagerly so the mini-player subscriber pauses sermon audio
    actions.setPlaybackState({
        status: 'loading',
        currentSegmentIndex: startIndex,
        totalSegments: segments.length,
        provider: settings.activeProvider,
    });

    if (settings.activeProvider === 'browser') {
        startBrowserReading(segments, startIndex, language, actions, getStatus);
    } else {
        window.api.tts
            .startPlayback(segments, language, startIndex)
            .then((warnings) => {
                for (const warning of warnings ?? []) {
                    message.warning(describeTtsChoiceWarning(i18next.t, warning, i18next.language));
                }
            })
            .catch((error) => {
                message.error(getTtsPlaybackErrorMessage(i18next.t, error));
                actions.reset();
            });
    }
}

// ── Hook (per-document playback controls) ──

export function useTts(
    paragraphs: { paragraphIndex: number; content: string }[],
    language: string,
    documentKey: string,
    options?: UseTtsOptions,
) {
    const settings = useTtsStore((s) => s.settings);
    const status = useTtsStore((s) => s.status);
    const currentDocumentKey = useTtsStore((s) => s.documentKey);
    const currentSegmentIndex = useTtsStore((s) => s.currentSegmentIndex);
    const totalSegments = useTtsStore((s) => s.totalSegments);
    const setPlaybackState = useTtsStore((s) => s.setPlaybackState);
    const languageSupported = useTtsStore((s) => s.languageSupported);
    const incompatibleMessage = useTtsStore((s) => s.incompatibleMessage);
    const stopAndRemember = useTtsStore((s) => s.stopAndRemember);
    const reset = useTtsStore((s) => s.reset);
    const markCompletedNaturally = useTtsStore((s) => s.markCompletedNaturally);
    const canResume = useTtsStore((s) => selectCanResume(s, documentKey));
    const activeProvider = settings?.activeProvider;
    const pendingContentRebuildRef = useRef(false);

    const play = useCallback(async () => {
        await startTtsPlayback(paragraphs, language, documentKey, options);
    }, [documentKey, language, options, paragraphs]);

    const playFromParagraph = useCallback(
        async (paragraphIndex: number) => {
            await startTtsPlayback(paragraphs, language, documentKey, options, paragraphIndex);
        },
        [documentKey, language, options, paragraphs],
    );

    const replayFromCurrentParagraph = useCallback(() => {
        const state = useTtsStore.getState();
        const paragraphIndex = state.segments[state.currentSegmentIndex]?.paragraphIndex ?? 0;
        return playFromParagraph(Math.max(1, paragraphIndex));
    }, [playFromParagraph]);

    const pause = useCallback(() => {
        if (activeProvider === 'browser') {
            pauseBrowserReading();
            return;
        }
        window.api.tts.pausePlayback();
        ttsAudioPlayer.pause();
        setPlaybackState({
            status: 'paused',
            currentSegmentIndex,
            totalSegments,
            provider: activeProvider ?? DEFAULT_TTS_PROVIDER,
        });
    }, [activeProvider, currentSegmentIndex, setPlaybackState, totalSegments]);

    const playBrowserFrom = useCallback(
        (index: number) => {
            const segments = useTtsStore.getState().segments;
            if (!segments.length || !settings) return;
            playBrowserSegment(
                segments,
                index,
                { markCompletedNaturally, reset, setPlaybackState },
                getTtsStatusSnapshot,
            );
        },
        [markCompletedNaturally, reset, setPlaybackState, settings],
    );

    const resume = useCallback(() => {
        if (useTtsStore.getState().status !== 'paused') return;
        if (pendingContentRebuildRef.current) {
            pendingContentRebuildRef.current = false;
            void replayFromCurrentParagraph();
            return;
        }

        const playing: TtsPlaybackState = {
            status: 'playing',
            currentSegmentIndex,
            totalSegments,
            provider: activeProvider ?? DEFAULT_TTS_PROVIDER,
        };
        if (activeProvider === 'browser') {
            // Playing first, or a silence between segments that already ran out is dropped
            // as paused.
            setPlaybackState(playing);
            if (!resumeBrowserGapTimer()) {
                playBrowserFrom(currentSegmentIndex);
            }
            return;
        }
        // Main resumes before any segmentComplete; the store says playing before a segment that
        // already ended moves on, or that move is dropped as paused.
        window.api.tts.resumePlayback();
        setPlaybackState(playing);
        ttsAudioPlayer.resume();
    }, [
        activeProvider,
        currentSegmentIndex,
        playBrowserFrom,
        replayFromCurrentParagraph,
        setPlaybackState,
        totalSegments,
    ]);

    const stop = useCallback(() => {
        pendingContentRebuildRef.current = false;
        clearBrowserTtsTimer();
        browserTts.cancel();
        stopAllTtsPlayback();
        stopAndRemember();
    }, [stopAndRemember]);

    const seekToSegment = useCallback(
        (i: number) => {
            if (activeProvider === 'browser') {
                browserTts.cancel();
                playBrowserFrom(i);
            } else {
                window.api.tts.seekToSegment(i);
            }
        },
        [activeProvider, playBrowserFrom],
    );

    // readIntroduction excluded: the intro is at paragraphIndex -1, restarts resolve >= 1.
    const contentKey = `${settings?.announceSegmentNumbers}:${settings?.highlightMode}`;
    const contentKeyRef = useRef(contentKey);
    useEffect(() => {
        if (contentKeyRef.current === contentKey) return;
        contentKeyRef.current = contentKey;
        if (currentDocumentKey !== documentKey) return;

        if (status === 'playing') {
            void replayFromCurrentParagraph();
        } else if (status === 'paused') {
            pendingContentRebuildRef.current = true;
        }
    }, [contentKey, currentDocumentKey, documentKey, replayFromCurrentParagraph, status]);

    const isThisDocument = currentDocumentKey === documentKey;
    const isPlaying = isThisDocument && (status === 'playing' || status === 'loading');
    const isPaused = isThisDocument && status === 'paused';
    return {
        canSpeak: languageSupported,
        incompatibleMessage,
        isPlaying,
        isPaused,
        canResume,
        play,
        pause,
        resume,
        stop,
        seekToSegment,
        playFromParagraph,
    };
}
