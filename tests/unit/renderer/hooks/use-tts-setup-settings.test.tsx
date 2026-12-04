// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { TtsSettings } from '@shared/tts.types';

const stopAllTtsPlayback = vi.fn();

vi.mock('antd', () => ({ message: { error: vi.fn() } }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('@renderer/stores', () => ({
    useAppStore: (select: (state: unknown) => unknown) => select({ contentLanguage: 'fr' }),
}));
vi.mock('@renderer/services/browser-tts', () => ({ browserTts: {} }));
vi.mock('@renderer/services/tts-audio-player', () => ({
    stopAllTtsPlayback: () => stopAllTtsPlayback(),
    ttsAudioPlayer: { setRate: vi.fn(), setOnError: vi.fn(), setOnEnded: vi.fn() },
}));
vi.mock('@renderer/hooks/browser-reading', () => ({ resyncBrowserGapTimer: vi.fn() }));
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

const withVoice = (voiceId: string): TtsSettings =>
    ({
        activeProvider: 'edge',
        autoSwitchVoice: false,
        rate: 1,
        providers: { edge: { voiceId } },
    }) as unknown as TtsSettings;

Object.assign(window, {
    api: {
        on,
        tts: {
            getSettings: vi.fn(async () => withVoice('fr-FR-DeniseNeural')),
            getLastPosition: vi.fn(async () => null),
            setLastPosition: vi.fn(async () => {}),
            checkLanguageSupport: vi.fn(async () => ({ edge: { supported: true } })),
            resolveConfigForLanguage: vi.fn(async () => null),
        },
    },
});

const { useTtsStore } = await import('@renderer/stores/tts.store');
const { useTtsSetup } = await import('@renderer/hooks/use-tts-setup');

async function playing() {
    renderHook(() => useTtsSetup());
    await act(async () => {});
    act(() => {
        useTtsStore.getState().setSettings(withVoice('fr-FR-DeniseNeural'));
        useTtsStore.getState().setPlaybackState({
            status: 'playing',
            currentSegmentIndex: 2,
            totalSegments: 10,
            provider: 'edge',
        });
    });
    stopAllTtsPlayback.mockClear();
}

beforeEach(() => {
    useTtsStore.getState().reset();
});

describe('useTtsSetup settings saved by the main process', () => {
    it('shows the voice the main process picked without stopping the reading', async () => {
        await playing();
        act(() => listeners.ttsSettingsChanged(withVoice('fr-BE-CharlineNeural')));
        expect(useTtsStore.getState().settings?.providers.edge?.voiceId).toBe(
            'fr-BE-CharlineNeural',
        );
        expect(useTtsStore.getState().status).toBe('playing');
        expect(stopAllTtsPlayback).not.toHaveBeenCalled();
    });

    it('still stops the reading when the reader picks another voice', async () => {
        await playing();
        act(() => useTtsStore.getState().setSettings(withVoice('fr-CA-SylvieNeural')));
        expect(stopAllTtsPlayback).toHaveBeenCalled();
        expect(useTtsStore.getState().status).toBe('idle');
    });
});
