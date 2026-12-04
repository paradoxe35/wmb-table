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
        {
            id: 'papa',
            name: 'Papa',
            languageCodes: ['sw'],
            models: ['africa-swh'],
            isCloned: true,
        },
    ],
};
const KOKORO: OpenAiServerCatalog = {
    models: [{ id: 'kokoro' }, { id: 'tts-1' }],
    voices: [
        { id: 'af_bella', name: 'af_bella', languageCodes: [] },
        { id: 'ff_siwis', name: 'ff_siwis', languageCodes: [] },
    ],
};
const MODEL_HINT =
    'Suit la langue de la bibliothèque quand « Changer la voix automatiquement » est activé.';
const PLAIN_MODEL_HINT = 'Le choix par défaut convient pour la plupart des usages.';
const VOICE_HINT = 'Les voix marquées « cloné » sont vos voix personnalisées.';

async function showServer(catalog: OpenAiServerCatalog, cfg: TtsProviderSettings = {}) {
    listCatalog.mockResolvedValue(catalog);
    const onUpdate = renderConfig({ baseUrl: LOCAL, ...cfg });
    await act(async () => {});
    openAdvanced();
    return onUpdate;
}

/** The model sits in "Paramètres avancés", closed at first, as on the other providers. */
function openAdvanced(): void {
    fireEvent.click(screen.getByText('Paramètres avancés'));
}

function selectOf(id: string): HTMLElement {
    return document.getElementById(id)!.closest('.ant-select') as HTMLElement;
}

/** What the select shows as chosen. */
function shownIn(id: string): string {
    const select = selectOf(id);
    return (
        select.querySelector('.ant-select-content-value, .ant-select-selection-item')
            ?.textContent ??
        select.textContent ??
        ''
    );
}

function openList(id: string): HTMLElement {
    fireEvent.mouseDown(selectOf(id).querySelector('input') ?? selectOf(id));
    const lists = document.querySelectorAll('.ant-select-dropdown');
    return lists[lists.length - 1] as HTMLElement;
}

function choose(id: string, option: string): void {
    const list = openList(id);
    const item = [...list.querySelectorAll('.ant-select-item-option')].find(
        (node) => node.textContent === option,
    ) as HTMLElement;
    fireEvent.click(item);
}

const lastSaved = (onUpdate: ReturnType<typeof vi.fn>) =>
    onUpdate.mock.calls.at(-1)![0].providers['openai-compatible'] as TtsProviderSettings;

describe('choosing a voice and a model from a server that lists them (Pocket TTS)', () => {
    it('shows the real model and voice the reading will use, with the usual hints', async () => {
        await showServer(POCKET);
        expect(shownIn('tts-openai-voice')).toBe('Estelle · Femme · français');
        expect(shownIn('tts-openai-model')).toBe('french (Français)');
        expect(screen.getByText(MODEL_HINT)).toBeTruthy();
        expect(screen.getByText(VOICE_HINT)).toBeTruthy();
        expect(screen.queryByText(/Automatique/)).toBeNull();
    });

    it('shows a saved choice as it is', async () => {
        await showServer(POCKET, { model: 'english', voiceId: 'jane' });
        expect(shownIn('tts-openai-voice')).toBe('Jane · Femme · anglais');
        expect(shownIn('tts-openai-model')).toBe('english (Anglais)');
    });

    it('lists the real models with their language, no aliases', async () => {
        await showServer(POCKET);
        const labels = [
            ...openList('tts-openai-model').querySelectorAll('.ant-select-item-option'),
        ].map((node) => node.textContent);
        expect(labels).toEqual(['english (Anglais)', 'french (Français)', 'africa-swh (Swahili)']);
    });

    function voiceGroups(): Array<[string, string[]]> {
        const list = openList('tts-openai-voice');
        const groups: Array<[string, string[]]> = [];
        for (const node of list.querySelectorAll('.ant-select-item')) {
            if (node.classList.contains('ant-select-item-group')) {
                groups.push([node.textContent ?? '', []]);
            } else {
                groups.at(-1)?.[1].push(node.textContent ?? '');
            }
        }
        return groups;
    }

    it('lists the voices the French model can use first, together, then the others', async () => {
        await showServer(POCKET);
        expect(voiceGroups()).toEqual([
            [
                'Voix pour cette langue',
                [
                    'Alba · Femme · anglais',
                    'Jane · Femme · anglais',
                    'Michael · Homme · anglais',
                    'Estelle · Femme · français',
                ],
            ],
            ['Autres voix', ['swh · swahili']],
            ['Voix clonées', ['Papa · swahiliClonée']],
        ]);
    });

    it('puts the cloned voices the chosen model can use right after its voices', async () => {
        await showServer(POCKET, { model: 'africa-swh' });
        expect(voiceGroups().map(([title]) => title)).toEqual([
            'Voix pour cette langue',
            'Voix clonées',
            'Autres voix',
        ]);
    });

    it('saves a voice and a model picked by hand', async () => {
        const onUpdate = await showServer(POCKET);
        choose('tts-openai-voice', 'Jane · Femme · anglais');
        expect(lastSaved(onUpdate)).toMatchObject({ voiceId: 'jane' });
        choose('tts-openai-model', 'english (Anglais)');
        expect(lastSaved(onUpdate)).toMatchObject({ model: 'english' });
    });

    it.each([
        ['a voice of another language', { voiceId: 'swh' }],
        ['a model of another language', { model: 'english' }],
        ['an OpenAI alias', { model: 'tts-1', voiceId: 'jane' }],
        ['a voice the server does not list', { voiceId: 'nobody' }],
    ])('respects %s silently', async (_label, cfg) => {
        await showServer(POCKET, cfg);
        expect(document.querySelector('.ant-alert-warning, .ant-alert-info')).toBeNull();
    });
});

describe('a voice or model the server does not list', () => {
    /** Picks from the list already open, so the typed search stays. */
    function pickOpen(option: string): void {
        const lists = document.querySelectorAll('.ant-select-dropdown');
        const item = [...lists[lists.length - 1].querySelectorAll('.ant-select-item-option')].find(
            (node) => node.textContent === option,
        ) as HTMLElement;
        fireEvent.click(item);
    }

    function typeIn(id: string, text: string): void {
        openList(id);
        fireEvent.change(document.getElementById(id) as HTMLInputElement, {
            target: { value: text },
        });
    }

    it('takes a typed Kokoro blend, from a select that looks like the others', async () => {
        const onUpdate = await showServer(KOKORO);
        typeIn('tts-openai-voice', 'af_bella+af_sky');
        pickOpen('Utiliser « af_bella+af_sky »');
        expect(lastSaved(onUpdate)).toMatchObject({ voiceId: 'af_bella+af_sky' });
    });

    it('takes a typed model too', async () => {
        const onUpdate = await showServer(POCKET);
        typeIn('tts-openai-model', 'french-beta');
        pickOpen('Utiliser « french-beta »');
        expect(lastSaved(onUpdate)).toMatchObject({ model: 'french-beta' });
    });

    it('shows a saved id the server does not list as it is', async () => {
        await showServer(POCKET, { voiceId: 'af_bella+af_sky', model: 'french-beta' });
        expect(shownIn('tts-openai-voice')).toBe('af_bella+af_sky');
        expect(shownIn('tts-openai-model')).toBe('french-beta');
    });
});

describe('a server that lists plain names only (Kokoro)', () => {
    it('lists every model and shows the first, without warnings', async () => {
        await showServer(KOKORO, { voiceId: 'ff_siwis' });
        expect(screen.getByText(PLAIN_MODEL_HINT)).toBeTruthy();
        expect(shownIn('tts-openai-model')).toBe('kokoro');
        const labels = [
            ...openList('tts-openai-model').querySelectorAll('.ant-select-item-option'),
        ].map((node) => node.textContent);
        expect(labels).toEqual(['kokoro', 'tts-1']);
        expect(document.querySelector('.ant-alert-warning')).toBeNull();
    });

    it('lets the reader type a voice when it has no voice list', async () => {
        await showServer({ models: KOKORO.models, voices: [] }, { voiceId: 'af_bella' });
        expect((document.getElementById('tts-openai-voice') as HTMLInputElement).value).toBe(
            'af_bella',
        );
        expect(shownIn('tts-openai-model')).toBe('kokoro');
    });
});

describe('a server that lists nothing', () => {
    it('keeps what the reader typed, in plain text fields', async () => {
        await showServer({ models: [], voices: [] }, { voiceId: 'ma_voix', model: 'mon_modele' });
        expect((document.getElementById('tts-openai-voice') as HTMLInputElement).value).toBe(
            'ma_voix',
        );
        expect((document.getElementById('tts-openai-model') as HTMLInputElement).value).toBe(
            'mon_modele',
        );
        expect(document.querySelector('.ant-alert-warning')).toBeNull();
    });
});
