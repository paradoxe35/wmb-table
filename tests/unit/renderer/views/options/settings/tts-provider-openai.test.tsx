// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '@renderer/i18n';
import type { TtsProviderInfo, TtsProviderSettings, TtsSettings } from '@shared/tts.types';
import type { OpenAiServerCatalog, OpenAiServerTarget } from '@shared/openai-tts-server';
import { NO_VOICE_CLONING, TTS_SERVER_ERRORS } from '@shared/openai-tts-server';

vi.mock('@renderer/stores/app.store', () => ({
    useAppStore: (select: (state: unknown) => unknown) => select({ contentLanguage: 'fr' }),
}));
vi.mock('@renderer/hooks', async (importOriginal) => ({
    ...(await importOriginal<typeof import('@renderer/hooks')>()),
    useResolvedUiLanguage: () => 'fr',
}));

const { default: OpenAIConfig } =
    await import('@renderer/views/options/settings/tts-provider-openai');

const INFO = {
    defaultModel: 'gpt-4o-mini-tts',
    availableModels: ['gpt-4o-mini-tts', 'tts-1'],
    voices: [{ id: 'nova', name: 'Nova', languageCodes: ['fr'] }],
} as TtsProviderInfo;
const LOCAL = 'http://127.0.0.1:8000/v1';
const URL_FIELD = 'tts-openai-base-url';
const INPUT_DELAY_MS = 700;

const listCatalog = vi.fn<(target: OpenAiServerTarget) => Promise<OpenAiServerCatalog>>();

function renderConfig(openai: TtsProviderSettings, onUpdate = vi.fn()) {
    const settings = { providers: { openai } } as unknown as TtsSettings;
    render(<OpenAIConfig settings={settings} info={INFO} onUpdate={onUpdate} />);
    return onUpdate;
}

function urlField(): HTMLInputElement {
    return document.getElementById(URL_FIELD) as HTMLInputElement;
}

function typeUrl(value: string): void {
    fireEvent.focus(urlField());
    fireEvent.change(urlField(), { target: { value } });
}

const savedOpenAi = (onUpdate: ReturnType<typeof vi.fn>, call = 0) =>
    onUpdate.mock.calls[call][0].providers.openai as TtsProviderSettings;

beforeEach(async () => {
    vi.useFakeTimers();
    await i18n.changeLanguage('fr');
    listCatalog.mockReset();
    vi.stubGlobal('api', {
        tts: {
            listOpenAiServerCatalog: listCatalog,
            getOpenAiVoiceCloning: vi.fn(async () => NO_VOICE_CLONING),
        },
        app: { openExternal: vi.fn() },
    });
});

afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
});

describe('OpenAIConfig with the official server', () => {
    it('shows the OpenAI address, key and key link, without Restore default', () => {
        renderConfig({ apiKey: 'sk-1' });

        expect(urlField().value).toBe('https://api.openai.com/v1');
        expect(screen.queryByRole('button', { name: /Rétablir/ })).toBeNull();
        expect(screen.getByText('Clé API OpenAI')).toBeTruthy();
        expect(screen.getByText('Obtenir une clé API')).toBeTruthy();
        expect(listCatalog).not.toHaveBeenCalled();
    });

    it('saves a custom address, normalised, and starts over with the server defaults', () => {
        const onUpdate = renderConfig({ apiKey: 'sk-1', model: 'tts-1', voiceId: 'nova' });

        typeUrl(' http://127.0.0.1:8000/v1/audio/speech/ ');
        act(() => vi.advanceTimersByTime(INPUT_DELAY_MS));

        expect(onUpdate).toHaveBeenCalledTimes(1);
        expect(savedOpenAi(onUpdate)).toEqual({
            apiKey: 'sk-1',
            baseUrl: LOCAL,
            model: undefined,
            voiceId: undefined,
        });
    });

    it('shows an inline error and saves nothing for an invalid address', () => {
        const onUpdate = renderConfig({ apiKey: 'sk-1' });

        typeUrl('localhost:8000');
        act(() => vi.advanceTimersByTime(INPUT_DELAY_MS));

        expect(screen.getByText("L'URL doit commencer par http:// ou https://.")).toBeTruthy();
        expect(onUpdate).not.toHaveBeenCalled();
    });

    it.each(['http://localhost:8000/v1?key=1', 'http://me:pw@localhost:8000/v1'])(
        'explains that %s cannot carry credentials or parameters, in English too',
        async (url) => {
            await i18n.changeLanguage('en');
            const onUpdate = renderConfig({ apiKey: 'sk-1' });

            typeUrl(url);
            act(() => vi.advanceTimersByTime(INPUT_DELAY_MS));

            expect(screen.getByText(/must not contain credentials/)).toBeTruthy();
            expect(onUpdate).not.toHaveBeenCalled();
        },
    );
});

describe('OpenAIConfig with a custom server', () => {
    it('offers Restore default, which brings back OpenAI and its key', async () => {
        listCatalog.mockResolvedValue({ models: [], voices: [] });
        const onUpdate = renderConfig({
            apiKey: 'sk-1',
            baseUrl: LOCAL,
            serverApiKey: 'local',
            voiceId: 'fr_anne',
            model: 'kokoro',
        });
        await act(async () => {});

        fireEvent.click(screen.getByRole('button', { name: /Rétablir la valeur par défaut/ }));

        expect(savedOpenAi(onUpdate)).toEqual({
            apiKey: 'sk-1',
            serverApiKey: 'local',
            baseUrl: undefined,
            model: undefined,
            voiceId: undefined,
        });
    });

    it('asks for the server key, optional, with no OpenAI key link', async () => {
        listCatalog.mockResolvedValue({ models: [], voices: [] });
        renderConfig({ apiKey: 'sk-1', baseUrl: LOCAL, serverApiKey: 'local' });
        await act(async () => {});

        expect(screen.getByText('Clé API du serveur')).toBeTruthy();
        expect(screen.queryByText('Clé API OpenAI')).toBeNull();
        expect(screen.queryByText('Obtenir une clé API')).toBeNull();
        expect(listCatalog).toHaveBeenCalledWith({
            kind: 'custom',
            baseUrl: LOCAL,
            serverApiKey: 'local',
        });
    });

    it('never asks the server with the OpenAI key', async () => {
        listCatalog.mockResolvedValue({ models: [], voices: [] });
        renderConfig({ apiKey: 'sk-1', baseUrl: LOCAL });
        await act(async () => {});

        expect(listCatalog).toHaveBeenCalledWith({
            kind: 'custom',
            baseUrl: LOCAL,
            serverApiKey: undefined,
        });
        expect(JSON.stringify(listCatalog.mock.calls)).not.toContain('sk-1');
    });

    it('shows that it is looking while the server answers', () => {
        listCatalog.mockReturnValue(new Promise(() => {}));
        renderConfig({ baseUrl: LOCAL });

        expect(screen.getByText('Connexion au serveur…')).toBeTruthy();
    });

    it('shows a server error, and tries again on request', async () => {
        listCatalog.mockRejectedValueOnce(new Error(TTS_SERVER_ERRORS.unreachable));
        renderConfig({ baseUrl: LOCAL });
        await act(async () => {});

        expect(screen.getByText(TTS_SERVER_ERRORS.unreachable)).toBeTruthy();

        listCatalog.mockResolvedValueOnce({ models: ['kokoro'], voices: [] });
        fireEvent.click(screen.getByRole('button', { name: /Tester la connexion/ }));
        await act(async () => {});

        expect(listCatalog).toHaveBeenCalledTimes(2);
        expect(screen.queryByText(TTS_SERVER_ERRORS.unreachable)).toBeNull();
    });

    it('translates the error in English', async () => {
        await i18n.changeLanguage('en');
        listCatalog.mockRejectedValueOnce(
            new Error(`Error invoking remote method 'x': Error: ${TTS_SERVER_ERRORS.timeout}`),
        );
        renderConfig({ baseUrl: LOCAL });
        await act(async () => {});

        expect(screen.getByText(/The voice server did not answer in time/)).toBeTruthy();
    });

    it('says what the server lists', async () => {
        listCatalog.mockResolvedValue({
            models: ['kokoro'],
            voices: [
                { id: 'fr_anne', name: 'Anne', languageCodes: ['fr'] },
                { id: 'en_bob', name: 'Bob', languageCodes: ['en'] },
            ],
        });
        renderConfig({ baseUrl: LOCAL });
        await act(async () => {});

        expect(screen.getByText('Le serveur répond : 1 modèle(s), 2 voix.')).toBeTruthy();
    });

    it('lets the reader type a voice and a model the server does not list', async () => {
        listCatalog.mockResolvedValue({ models: [], voices: [] });
        const onUpdate = renderConfig({ baseUrl: LOCAL });
        await act(async () => {});

        expect(
            screen.getByText(
                'Le serveur ne liste ni modèle ni voix. Saisissez-les tels que le serveur les attend.',
            ),
        ).toBeTruthy();

        const voice = document.getElementById('tts-openai-voice') as HTMLInputElement;
        fireEvent.focus(voice);
        fireEvent.change(voice, { target: { value: 'ma_voix' } });
        act(() => vi.advanceTimersByTime(INPUT_DELAY_MS));
        fireEvent.blur(voice);

        expect(savedOpenAi(onUpdate)).toMatchObject({ baseUrl: LOCAL, voiceId: 'ma_voix' });

        const model = document.getElementById('tts-openai-model') as HTMLInputElement;
        fireEvent.focus(model);
        fireEvent.change(model, { target: { value: 'pocket-tts' } });
        act(() => vi.advanceTimersByTime(INPUT_DELAY_MS));

        expect(savedOpenAi(onUpdate, 1)).toMatchObject({ model: 'pocket-tts' });
    });
});
