// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createDefaultTtsSettings, type TtsSettings } from '@shared/tts.types';

let contentLanguage = 'fr';
const appStore = Object.assign(
    (select: (state: unknown) => unknown) => select({ contentLanguage }),
    { getState: () => ({ contentLanguage }) },
);

vi.mock('antd', () => ({ message: { error: vi.fn() } }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('@renderer/stores', () => ({ useAppStore: appStore }));
vi.mock('@renderer/stores/app.store', () => ({ useAppStore: appStore }));
vi.mock('@renderer/views/document-view/hooks/finished-reading', () => ({
    resetFinishedDocument: vi.fn(),
}));

const englishModel = { model: 'english', baseUrl: 'http://127.0.0.1:8000/v1' };
let settings: TtsSettings;
const tts = {
    getSettings: vi.fn(async () => settings),
    getLastPosition: vi.fn(async () => null),
    checkLanguageSupport: vi.fn(async () => ({ 'openai-compatible': { supported: true } })),
    resolveConfigForLanguage: vi.fn(async (language: string) => ({
        ...settings,
        providers: { ...settings.providers, 'openai-compatible': { model: language } },
    })),
    startPlayback: vi.fn(async () => {}),
    stopPlayback: vi.fn(),
};
Object.assign(window, {
    speechSynthesis: { cancel: vi.fn(), getVoices: () => [] },
    api: { on: new Proxy({}, { get: () => () => () => {} }), tts },
});

const { useTtsStore } = await import('@renderer/stores/tts.store');
const { useTtsSetup } = await import('@renderer/hooks/use-tts-setup');
const { useTts } = await import('@renderer/hooks/use-tts');

const PARAGRAPHS = [{ paragraphIndex: 1, content: 'In the beginning was the Word.' }];

function chooseEnglishModel(autoSwitchVoice = true, voiceLanguage?: string) {
    settings = {
        ...createDefaultTtsSettings(),
        activeProvider: 'openai-compatible',
        highlightMode: 'paragraph',
        readIntroduction: false,
        autoSwitchVoice,
    };
    settings.providers['openai-compatible'] = { ...englishModel, voiceLanguage };
    useTtsStore.getState().setSettings(settings);
}

beforeEach(() => {
    vi.clearAllMocks();
    contentLanguage = 'fr';
    useTtsStore.getState().reset();
});

describe('a reading tells the main process the library language', () => {
    it.each([
        ['fr', 'fr'],
        ['en', 'fr'],
    ])('a %s document in a %s library', async (documentLanguage, library) => {
        chooseEnglishModel();
        contentLanguage = library;
        const reader = renderHook(() => useTts(PARAGRAPHS, documentLanguage, 'doc:1'));

        await act(() => reader.result.current.play());

        expect(tts.startPlayback).toHaveBeenCalledWith(
            expect.any(Array),
            documentLanguage,
            0,
            library,
        );
    });
});

describe('the automatic switch in the settings hook', () => {
    it('runs when the library language changes, and only then', async () => {
        chooseEnglishModel();
        const setup = renderHook(() => useTtsSetup());
        await act(async () => {});
        tts.resolveConfigForLanguage.mockClear();

        setup.rerender();
        await act(async () => {});
        expect(tts.resolveConfigForLanguage).not.toHaveBeenCalled();

        contentLanguage = 'en';
        setup.rerender();
        await act(async () => {});
        expect(tts.resolveConfigForLanguage).toHaveBeenCalledExactlyOnceWith('en');
        expect(useTtsStore.getState().settings?.providers['openai-compatible']).toEqual({
            model: 'en',
        });
    });

    it('does not run on start when the choice was made for the library language', async () => {
        chooseEnglishModel(true, 'fr');
        renderHook(() => useTtsSetup());
        await act(async () => {});
        expect(tts.resolveConfigForLanguage).not.toHaveBeenCalled();
    });

    it.each([undefined, 'en'])(
        'runs on start when the choice was made for another library (%s)',
        async (voiceLanguage) => {
            chooseEnglishModel(true, voiceLanguage);
            renderHook(() => useTtsSetup());
            await act(async () => {});
            expect(tts.resolveConfigForLanguage).toHaveBeenCalledExactlyOnceWith('fr');
        },
    );

    it('tries again after a switch that failed', async () => {
        chooseEnglishModel(true, 'fr');
        const setup = renderHook(() => useTtsSetup());
        await act(async () => {});
        tts.resolveConfigForLanguage.mockRejectedValueOnce(new Error('server down'));

        contentLanguage = 'en';
        setup.rerender();
        await act(async () => {});
        expect(useTtsStore.getState().settings?.providers['openai-compatible'].model).toBe(
            'english',
        );

        act(() => useTtsStore.getState().setSettings({ ...settings, autoSwitchVoice: false }));
        act(() => useTtsStore.getState().setSettings({ ...settings, autoSwitchVoice: true }));
        await act(async () => {});
        expect(tts.resolveConfigForLanguage).toHaveBeenCalledTimes(2);
        expect(tts.resolveConfigForLanguage).toHaveBeenLastCalledWith('en');
    });

    it('never runs with the switch off', async () => {
        chooseEnglishModel(false);
        const setup = renderHook(() => useTtsSetup());
        contentLanguage = 'en';
        setup.rerender();
        await act(async () => {});
        expect(tts.resolveConfigForLanguage).not.toHaveBeenCalled();
    });
});
