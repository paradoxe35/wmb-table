// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '@renderer/i18n';
import type { TtsProviderSettings, TtsSettings } from '@shared/tts.types';
import type { OpenAiServerCatalog, OpenAiServerTarget } from '@shared/openai-tts-server';
import { NO_VOICE_CLONING, TTS_SERVER_ERRORS } from '@shared/openai-tts-server';

vi.mock('@renderer/stores/app.store', () => ({
    useAppStore: (select: (state: unknown) => unknown) => select({ contentLanguage: 'fr' }),
}));
vi.mock('@renderer/hooks', async (importOriginal) => ({
    ...(await importOriginal<typeof import('@renderer/hooks')>()),
    useResolvedUiLanguage: () => 'fr',
}));

const { default: OpenAiCompatibleConfig } =
    await import('@renderer/views/options/settings/tts-provider-openai-compatible');

const LOCAL = 'http://127.0.0.1:8000/v1';
const URL_FIELD = 'tts-openai-base-url';
const INPUT_DELAY_MS = 700;

const listCatalog = vi.fn<(target: OpenAiServerTarget) => Promise<OpenAiServerCatalog>>();

function renderConfig(compatible: TtsProviderSettings, onUpdate = vi.fn()) {
    const settings = {
        providers: { openai: { apiKey: 'sk-1' }, 'openai-compatible': compatible },
    } as unknown as TtsSettings;
    render(<OpenAiCompatibleConfig settings={settings} onUpdate={onUpdate} />);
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
    onUpdate.mock.calls[call][0].providers['openai-compatible'] as TtsProviderSettings;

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

describe('OpenAI-compatible server address', () => {
    it('starts not configured, with an example address and no request', () => {
        renderConfig({});

        expect(urlField().value).toBe('');
        expect(urlField().placeholder).toBe('http://localhost:8000/v1');
        expect(
            screen.getByText(
                "Indiquez l'adresse de votre serveur de voix pour commencer, par exemple http://localhost:8000/v1.",
            ),
        ).toBeTruthy();
        expect(screen.queryByText('Obtenir une clé API')).toBeNull();
        expect(listCatalog).not.toHaveBeenCalled();
    });

    it('saves the address, normalised, and starts over with the server defaults', () => {
        const onUpdate = renderConfig({ apiKey: 'k', model: 'tts-1', voiceId: 'v' });

        typeUrl(' http://127.0.0.1:8000/v1/audio/speech/ ');
        act(() => vi.advanceTimersByTime(INPUT_DELAY_MS));

        expect(onUpdate).toHaveBeenCalledTimes(1);
        expect(savedOpenAi(onUpdate)).toEqual({
            apiKey: 'k',
            baseUrl: LOCAL,
            model: undefined,
            voiceId: undefined,
        });
    });

    it('goes back to not configured when the address is cleared', () => {
        const onUpdate = renderConfig({ baseUrl: LOCAL, voiceId: 'v' });
        listCatalog.mockResolvedValue({ models: [], voices: [] });

        typeUrl('');
        act(() => vi.advanceTimersByTime(INPUT_DELAY_MS));

        expect(savedOpenAi(onUpdate)).toMatchObject({ baseUrl: undefined, voiceId: undefined });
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

describe('OpenAI-compatible server lists', () => {
    it('asks for its own optional key, with no OpenAI key or link', async () => {
        listCatalog.mockResolvedValue({ models: [], voices: [] });
        renderConfig({ baseUrl: LOCAL, apiKey: 'local' });
        await act(async () => {});

        expect(screen.getByText('Clé API')).toBeTruthy();
        expect(screen.queryByText('Clé API OpenAI')).toBeNull();
        expect(screen.queryByText('Obtenir une clé API')).toBeNull();
        expect(listCatalog).toHaveBeenCalledWith({
            kind: 'compatible',
            baseUrl: LOCAL,
            apiKey: 'local',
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

        expect(document.getElementById('tts-openai-model')).toBeNull();
        openAdvanced();
        const model = document.getElementById('tts-openai-model') as HTMLInputElement;
        fireEvent.focus(model);
        fireEvent.change(model, { target: { value: 'pocket-tts' } });
        act(() => vi.advanceTimersByTime(INPUT_DELAY_MS));

        expect(savedOpenAi(onUpdate, 1)).toMatchObject({ model: 'pocket-tts' });
    });
});

const BOTH = ['english', 'french'];
const POCKET: OpenAiServerCatalog = {
    models: [
        { id: 'english', language: 'en', defaultVoice: 'alba', voiceCloning: false },
        { id: 'french', language: 'fr', defaultVoice: 'estelle', voiceCloning: false },
        { id: 'africa-swh', language: 'sw', defaultVoice: 'swh', voiceCloning: true },
        { id: 'tts-1', aliasOf: 'english' },
        { id: 'pocket-tts', aliasOf: 'english' },
    ],
    voices: [
        { id: 'alba', name: 'Alba', languageCodes: ['en'], gender: 'female', models: BOTH },
        { id: 'jane', name: 'Jane', languageCodes: ['en'], gender: 'female', models: BOTH },
        { id: 'michael', name: 'Michael', languageCodes: ['en'], gender: 'male', models: BOTH },
        { id: 'estelle', name: 'Estelle', languageCodes: ['fr'], gender: 'female', models: BOTH },
        { id: 'swh', name: 'swh', languageCodes: ['sw'], models: ['africa-swh'] },
    ],
};
const KOKORO: OpenAiServerCatalog = {
    models: [{ id: 'kokoro' }, { id: 'tts-1' }],
    voices: [
        { id: 'af_bella', name: 'af_bella', languageCodes: [] },
        { id: 'ff_siwis', name: 'ff_siwis', languageCodes: [] },
    ],
};

function field(id: string): HTMLInputElement {
    return document.getElementById(id) as HTMLInputElement;
}

function openList(id: string): string {
    fireEvent.mouseDown(field(id));
    const lists = document.querySelectorAll('.ant-select-dropdown');
    return (lists[lists.length - 1] as HTMLElement).textContent ?? '';
}

async function showServer(catalog: OpenAiServerCatalog, cfg: TtsProviderSettings = {}) {
    listCatalog.mockResolvedValue(catalog);
    renderConfig({ baseUrl: LOCAL, ...cfg });
    await act(async () => {});
    openAdvanced();
}

/** The model sits in "Paramètres avancés", closed at first, as on the other providers. */
function openAdvanced(): void {
    fireEvent.click(screen.getByText('Paramètres avancés'));
}

const WARNING = '.ant-alert-warning';

describe('a server that says what each model and voice speaks (Pocket TTS)', () => {
    it('lists its own models with their language, without the OpenAI aliases', async () => {
        await showServer(POCKET);
        const models = openList('tts-openai-model');
        expect(models).toContain('french (Français)');
        expect(models).toContain('africa-swh (Swahili)');
        expect(models).not.toContain('tts-1');
        expect(models).not.toContain('pocket-tts');
    });

    it('shows the automatic model and voice of the document language', async () => {
        await showServer(POCKET);
        expect(screen.getByText('Automatique : french (Français)')).toBeTruthy();
        expect(screen.getByText('Automatique : Estelle (estelle) · Femme')).toBeTruthy();
    });

    it('shows the gender of each voice', async () => {
        await showServer(POCKET);
        const voices = openList('tts-openai-voice');
        expect(voices).toContain('Jane (jane) · Femme');
        expect(voices).toContain('Michael (michael) · Homme');
    });

    it('has no warning for jane reading French', async () => {
        await showServer(POCKET, { voiceId: 'jane' });
        expect(document.querySelector(WARNING)).toBeNull();
    });

    it('warns about a voice the French model cannot use', async () => {
        await showServer(POCKET, { voiceId: 'swh' });
        expect(document.querySelector(WARNING)?.textContent).toContain(
            'La voix « swh » ne peut pas lire la langue de ce texte (Français).',
        );
    });

    it('warns about a chosen model of another language', async () => {
        await showServer(POCKET, { voiceId: 'jane', model: 'tts-1' });
        expect(document.querySelector(WARNING)?.textContent).toContain(
            'Le modèle « tts-1 » lit en Anglais, pas dans la langue de ce texte (Français).',
        );
    });

    it('only notes a voice the server does not list', async () => {
        await showServer(POCKET, { voiceId: 'nobody' });
        expect(document.querySelector(WARNING)).toBeNull();
        expect(document.querySelector('.ant-alert-info')?.textContent).toContain(
            "La voix « nobody » n'est pas dans la liste du serveur.",
        );
    });

    it('says the empty model follows the document language', async () => {
        await showServer(POCKET);
        expect(
            screen.getByText('Laissez vide pour lire chaque document avec le modèle de sa langue.'),
        ).toBeTruthy();
        expect(
            screen.getByText('Choisissez une voix du serveur, ou saisissez son identifiant.'),
        ).toBeTruthy();
    });
});

describe('a server that lists plain names only (Kokoro)', () => {
    it('shows every model, reads with its first one, and warns about nothing', async () => {
        await showServer(KOKORO, { voiceId: 'ff_siwis' });
        const models = openList('tts-openai-model');
        expect(models).toContain('kokoro');
        expect(models).toContain('tts-1');
        expect(screen.getByText('Automatique : kokoro')).toBeTruthy();
        expect(document.querySelector(WARNING)).toBeNull();
    });

    it('still works when it has no voice list', async () => {
        await showServer({ models: KOKORO.models, voices: [] }, { voiceId: 'af_bella' });
        expect(field('tts-openai-voice').value).toBe('af_bella');
        expect(
            screen.getByText('Laissez vide pour lire avec le premier modèle du serveur.'),
        ).toBeTruthy();
        expect(document.querySelector(WARNING)).toBeNull();
    });
});

describe('a server that lists nothing', () => {
    it('keeps what the reader typed and warns about nothing', async () => {
        await showServer({ models: [], voices: [] }, { voiceId: 'ma_voix', model: 'mon_modele' });
        expect(field('tts-openai-voice').value).toBe('ma_voix');
        expect(field('tts-openai-model').value).toBe('mon_modele');
        expect(document.querySelector(WARNING)).toBeNull();
    });
});
