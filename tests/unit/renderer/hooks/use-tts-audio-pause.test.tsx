// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createDefaultTtsSettings, type TtsSettings } from '@shared/tts.types';

vi.mock('antd', () => ({ message: { error: vi.fn() } }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('@renderer/stores', () => ({
    useAppStore: (select: (state: unknown) => unknown) => select({ contentLanguage: 'fr' }),
}));
vi.mock('@renderer/views/document-view/hooks/finished-reading', () => ({
    resetFinishedDocument: vi.fn(),
}));

class FakeAudio {
    static created: FakeAudio[] = [];
    playbackRate = 1;
    preservesPitch = false;
    preload = '';
    ended = false;
    onended: (() => void) | null = null;
    onerror: (() => void) | null = null;
    oncanplaythrough: (() => void) | null = null;
    play = vi.fn(async () => {});
    pause = vi.fn();
    removeAttribute = vi.fn();
    constructor(readonly src: string) {
        FakeAudio.created.push(this);
    }
    load(): void {
        queueMicrotask(() => this.oncanplaythrough?.());
    }
}
vi.stubGlobal('Audio', FakeAudio);

const listeners: Record<string, (payload: unknown) => void> = {};
const on = new Proxy(
    {},
    {
        get: (_target, channel: string) => (callback: (payload: unknown) => void) => {
            listeners[channel] = callback;
            return () => delete listeners[channel];
        },
    },
);
const calls: string[] = [];
const settings: TtsSettings = {
    ...createDefaultTtsSettings(),
    activeProvider: 'sherpa',
    highlightMode: 'paragraph',
    segmentGapMs: 0,
    readIntroduction: false,
    autoSwitchVoice: false,
};

Object.assign(window, {
    speechSynthesis: { cancel: vi.fn(), getVoices: () => [] },
    api: {
        on,
        tts: {
            getSettings: vi.fn(async () => settings),
            getLastPosition: vi.fn(async () => null),
            setLastPosition: vi.fn(async () => {}),
            checkLanguageSupport: vi.fn(async () => ({ sherpa: { supported: true } })),
            resolveConfigForLanguage: vi.fn(async () => null),
            getChoiceWarnings: vi.fn(async () => []),
            startPlayback: vi.fn(async () => {}),
            pausePlayback: vi.fn(async () => calls.push('pause')),
            resumePlayback: vi.fn(async () => calls.push('resume')),
            segmentComplete: vi.fn(async () => calls.push('segmentComplete')),
            seekToSegment: vi.fn(async () => {}),
            stopPlayback: vi.fn(),
        },
    },
});

const { useTtsStore } = await import('@renderer/stores/tts.store');
const { useTtsSetup } = await import('@renderer/hooks/use-tts-setup');
const { useTts } = await import('@renderer/hooks/use-tts');

const PARAGRAPHS = [
    { paragraphIndex: 1, content: 'Premier.' },
    { paragraphIndex: 2, content: 'Deuxième.' },
];

function audio(segmentIndex: number, queued: boolean) {
    return {
        segmentIndex,
        mimeType: 'audio/wav',
        audioUrl: `tts-cache://${segmentIndex}.wav`,
        queued,
    };
}

beforeEach(() => {
    FakeAudio.created = [];
    calls.length = 0;
    useTtsStore.getState().reset();
    useTtsStore.getState().restoreLastPosition(null);
    useTtsStore.getState().setSettings(settings);
});

describe('audio voice: pause and resume without a gap between segments', () => {
    it('plays the next segment when the paused one had already ended', async () => {
        renderHook(() => useTtsSetup());
        const tts = renderHook(() => useTts(PARAGRAPHS, 'fr', 'sermon:1'));
        await act(() => tts.result.current.play());
        act(() => listeners.ttsSegmentAudio(audio(0, false)));
        act(() =>
            listeners.ttsPlaybackState({
                status: 'playing',
                currentSegmentIndex: 0,
                totalSegments: 2,
                provider: 'sherpa',
            }),
        );
        await act(async () => listeners.ttsSegmentAudio(audio(1, true)));
        await act(async () => {});
        const [first] = FakeAudio.created;

        act(() => tts.result.current.pause());
        first.ended = true;
        first.onended?.();

        act(() => tts.result.current.resume());
        const second = FakeAudio.created.find((a) => a.src.endsWith('1.wav'))!;
        expect(second.play).toHaveBeenCalled();
        expect(useTtsStore.getState().status).toBe('playing');
        expect(calls.indexOf('resume')).toBeLessThan(calls.indexOf('segmentComplete'));
    });
});
