// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { TtsSettings } from '@shared/tts.types';

const play = vi.fn(async () => {});

vi.mock('antd', () => ({ message: { error: vi.fn() } }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('@renderer/stores', () => ({
    useAppStore: (select: (state: unknown) => unknown) => select({ contentLanguage: 'fr' }),
}));
vi.mock('@renderer/services/browser-tts', () => ({ browserTts: {} }));
vi.mock('@renderer/services/tts-audio-player', () => ({
    stopAllTtsPlayback: vi.fn(),
    ttsAudioPlayer: {
        play: (...args: unknown[]) => play(...(args as [])),
        clearPreloaded: vi.fn(),
        setRate: vi.fn(),
        setOnError: vi.fn(),
        setOnEnded: vi.fn(),
    },
}));
vi.mock('@renderer/hooks/use-tts', () => ({ resyncBrowserGapTimer: vi.fn() }));
vi.mock('@renderer/views/document-view/hooks/finished-reading', () => ({
    resetFinishedDocument: vi.fn(),
}));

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

const settings = {
    activeProvider: 'sherpa',
    autoSwitchVoice: false,
    rate: 1.3,
    providers: { sherpa: { voiceId: 'vits-fr' } },
} as unknown as TtsSettings;

Object.assign(window, {
    api: {
        on,
        tts: {
            getSettings: vi.fn(async () => settings),
            getLastPosition: vi.fn(async () => null),
            setLastPosition: vi.fn(async () => {}),
            checkLanguageSupport: vi.fn(async () => ({ sherpa: { supported: true } })),
            resolveConfigForLanguage: vi.fn(async () => null),
        },
    },
});

const { useTtsStore } = await import('@renderer/stores/tts.store');
const { useTtsSetup } = await import('@renderer/hooks/use-tts-setup');

const FIRST_SEGMENT_AUDIO = {
    segmentIndex: 0,
    mimeType: 'audio/wav',
    audioUrl: 'tts-cache://0.wav',
    queued: false,
};

async function readingWithStatus(status: 'loading' | 'paused') {
    renderHook(() => useTtsSetup());
    await act(async () => {});
    act(() => {
        useTtsStore.getState().setSettings(settings);
        useTtsStore.getState().setPlaybackState({
            status,
            currentSegmentIndex: 0,
            totalSegments: 3,
            provider: 'sherpa',
        });
    });
}

beforeEach(() => {
    play.mockClear();
    useTtsStore.getState().reset();
});

describe('useTtsSetup first segment audio', () => {
    it('loads it without playing when the reader paused during synthesis', async () => {
        await readingWithStatus('paused');
        act(() => listeners.ttsSegmentAudio(FIRST_SEGMENT_AUDIO));
        expect(play).toHaveBeenCalledWith(undefined, 'audio/wav', 1.3, 'tts-cache://0.wav', true);
    });

    it('plays it at once otherwise', async () => {
        await readingWithStatus('loading');
        act(() => listeners.ttsSegmentAudio(FIRST_SEGMENT_AUDIO));
        expect(play).toHaveBeenCalledWith(undefined, 'audio/wav', 1.3, 'tts-cache://0.wav', false);
    });
});
