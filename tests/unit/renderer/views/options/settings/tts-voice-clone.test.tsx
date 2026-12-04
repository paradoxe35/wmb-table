// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '@renderer/i18n';
import type { TtsProviderInfo, TtsProviderSettings, TtsSettings } from '@shared/tts.types';
import {
    NO_VOICE_CLONING,
    TTS_SERVER_ERRORS,
    type OpenAiServerCatalog,
    type VoiceCloningSupport,
} from '@shared/openai-tts-server';

vi.mock('@renderer/stores/app.store', () => ({
    useAppStore: (select: (state: unknown) => unknown) => select({ contentLanguage: 'fr' }),
}));
vi.mock('@renderer/hooks', async (importOriginal) => ({
    ...(await importOriginal<typeof import('@renderer/hooks')>()),
    useResolvedUiLanguage: () => 'fr',
}));

const { default: OpenAIConfig } =
    await import('@renderer/views/options/settings/tts-provider-openai');
const { default: OpenAiCompatibleConfig } =
    await import('@renderer/views/options/settings/tts-provider-openai-compatible');
const { default: ElevenLabsConfig } =
    await import('@renderer/views/options/settings/tts-provider-elevenlabs');
const { default: CartesiaConfig } =
    await import('@renderer/views/options/settings/tts-provider-cartesia');

const LOCAL = 'http://127.0.0.1:8000/v1';
const INFO = {
    defaultModel: 'gpt-4o-mini-tts',
    availableModels: ['gpt-4o-mini-tts'],
    voices: [{ id: 'nova', name: 'Nova', languageCodes: ['fr'] }],
} as TtsProviderInfo;
const PHRASE = "Je, soussigné, autorise la création d'une voix à partir de ma voix.";
const CONSENT: VoiceCloningSupport = {
    supported: true,
    consentRequired: true,
    consentPhrases: [
        { language: 'en', text: 'I consent.' },
        { language: 'fr', text: PHRASE },
    ],
};
const OPEN: VoiceCloningSupport = { supported: true, consentRequired: false, consentPhrases: [] };
const OPTIONAL_CONSENT: VoiceCloningSupport = { ...CONSENT, consentRequired: false };
const ADD_CONSENT = 'tts-clone-add-consent';
const CLONE = 'Cloner une voix';

let catalog: OpenAiServerCatalog;
const api = {
    listOpenAiServerCatalog: vi.fn(async () => catalog),
    getOpenAiVoiceCloning: vi.fn<() => Promise<VoiceCloningSupport>>(),
    cloneVoice: vi.fn(async () => ({ voiceId: 'voice_9' })),
    deleteClonedVoice: vi.fn(async () => undefined),
    listClonedVoices: vi.fn(async () => []),
    getProviders: vi.fn(async () => []),
};

let shown: 'openai' | 'openai-compatible' = 'openai';

/** A config with an address is the OpenAI-compatible server's; one without is OpenAI's. */
function renderConfig(cfg: TtsProviderSettings) {
    const onUpdate = vi.fn();
    shown = cfg.baseUrl ? 'openai-compatible' : 'openai';
    const settings = { providers: { [shown]: cfg } } as unknown as TtsSettings;
    render(
        shown === 'openai' ? (
            <OpenAIConfig settings={settings} info={INFO} onUpdate={onUpdate} />
        ) : (
            <OpenAiCompatibleConfig settings={settings} onUpdate={onUpdate} />
        ),
    );
    return onUpdate;
}

const savedOpenAi = (onUpdate: ReturnType<typeof vi.fn>) =>
    onUpdate.mock.calls.at(-1)![0].providers[shown] as TtsProviderSettings;

function wav(name: string): File {
    return new File([new Uint8Array([82, 73, 70, 70, 1, 2, 3, 4])], name, { type: 'audio/wav' });
}

function pick(id: string, file: File): void {
    fireEvent.change(document.getElementById(id) as HTMLInputElement, {
        target: { files: [file] },
    });
}

function createButton(): HTMLButtonElement {
    const form = document.querySelector('.tts-voice-clone-form') as HTMLElement;
    return within(form).getByRole('button', { name: 'Cloner' }) as HTMLButtonElement;
}

/** Cloning sits in "Paramètres avancés", closed at first, as on ElevenLabs. */
async function openAdvanced(): Promise<void> {
    fireEvent.click(await screen.findByText('Paramètres avancés'));
    await act(async () => {});
}

async function openForm(): Promise<void> {
    await openAdvanced();
    await screen.findByText(CLONE);
}

function addConsentBox(): HTMLInputElement {
    return document.getElementById(ADD_CONSENT) as HTMLInputElement;
}

function fillNameAndSample(): void {
    fireEvent.change(document.getElementById('tts-clone-name') as HTMLInputElement, {
        target: { value: 'Voix de Papa' },
    });
    pick('tts-clone-sample', wav('papa.wav'));
}

beforeEach(async () => {
    await i18n.changeLanguage('fr');
    catalog = { models: ['pocket-tts'], voices: [] };
    Object.values(api).forEach((fn) => fn.mockClear());
    api.getOpenAiVoiceCloning.mockResolvedValue(NO_VOICE_CLONING);
    vi.stubGlobal('api', { tts: api, app: { openExternal: vi.fn() } });
});

afterEach(() => {
    vi.unstubAllGlobals();
});

describe('cloned voices on a custom server', () => {
    it('stays hidden when the server cannot clone', async () => {
        renderConfig({ baseUrl: LOCAL });
        await act(async () => {});

        expect(api.getOpenAiVoiceCloning).toHaveBeenCalledWith({
            kind: 'compatible',
            baseUrl: LOCAL,
            apiKey: undefined,
        });
        expect(screen.queryByText(CLONE)).toBeNull();
        expect(screen.queryByText('Voix clonées')).toBeNull();
    });

    it('adds a voice in one step, with the permission box, when no consent is needed', async () => {
        api.getOpenAiVoiceCloning.mockResolvedValue(OPEN);
        const onUpdate = renderConfig({ baseUrl: LOCAL, apiKey: 'k' });
        await openForm();

        expect(screen.queryByText('Enregistrement du consentement')).toBeNull();
        fillNameAndSample();
        expect(createButton().disabled).toBe(true);
        fireEvent.click(document.getElementById('tts-clone-permission') as HTMLInputElement);
        await waitFor(() => expect(createButton().disabled).toBe(false));

        catalog = {
            models: [],
            voices: [
                { id: 'voice_9', name: 'Voix de Papa', languageCodes: ['fr'], isCloned: true },
            ],
        };
        fireEvent.click(createButton());

        await waitFor(() => expect(api.cloneVoice).toHaveBeenCalledTimes(1));
        expect(api.cloneVoice).toHaveBeenCalledWith('openai-compatible', {
            name: 'Voix de Papa',
            language: 'fr',
            audioBase64: Buffer.from([82, 73, 70, 70, 1, 2, 3, 4]).toString('base64'),
            sample: { mimeType: 'audio/wav', fileName: 'papa.wav' },
            consent: undefined,
        });
        await waitFor(() => expect(savedOpenAi(onUpdate)).toMatchObject({ voiceId: 'voice_9' }));
        await waitFor(() => expect(api.listOpenAiServerCatalog).toHaveBeenCalledTimes(2));
        expect(await screen.findByText('voice_9')).toBeTruthy();
    });

    it('asks for the consent recording and shows the phrase in the voice language', async () => {
        api.getOpenAiVoiceCloning.mockResolvedValue(CONSENT);
        renderConfig({ baseUrl: LOCAL });
        await openForm();

        expect(screen.getByText('Enregistrement du consentement')).toBeTruthy();
        expect(screen.getByText(PHRASE)).toBeTruthy();
        fillNameAndSample();
        fireEvent.click(document.getElementById('tts-clone-permission') as HTMLInputElement);
        expect(createButton().disabled).toBe(true);

        pick('tts-clone-consent', wav('accord.wav'));
        await waitFor(() => expect(createButton().disabled).toBe(false));
        fireEvent.click(createButton());

        await waitFor(() => expect(api.cloneVoice).toHaveBeenCalledTimes(1));
        expect(api.cloneVoice.mock.calls[0][1]).toMatchObject({
            consent: { mimeType: 'audio/wav', fileName: 'accord.wav' },
        });
    });

    it('shows why the server refused the voice, in the form', async () => {
        api.getOpenAiVoiceCloning.mockResolvedValue(OPEN);
        api.cloneVoice.mockRejectedValueOnce(new Error(TTS_SERVER_ERRORS.auth));
        renderConfig({ baseUrl: LOCAL });
        await openForm();
        fillNameAndSample();
        fireEvent.click(document.getElementById('tts-clone-permission') as HTMLInputElement);
        await waitFor(() => expect(createButton().disabled).toBe(false));
        fireEvent.click(createButton());

        const form = document.querySelector('.tts-voice-clone-form') as HTMLElement;
        expect(await within(form).findByText(TTS_SERVER_ERRORS.auth)).toBeTruthy();
    });

    it('deletes a cloned voice after confirmation and forgets it as the chosen voice', async () => {
        api.getOpenAiVoiceCloning.mockResolvedValue(OPEN);
        catalog = {
            models: [],
            voices: [
                { id: 'fr_anne', name: 'Anne', languageCodes: ['fr'] },
                { id: 'voice_1', name: 'Papa', languageCodes: ['fr'], isCloned: true },
            ],
        };
        const onUpdate = renderConfig({ baseUrl: LOCAL, voiceId: 'voice_1' });
        await openAdvanced();
        expect(await screen.findByText('voice_1')).toBeTruthy();
        expect(screen.queryByText('fr_anne')).toBeNull();

        fireEvent.click(screen.getByRole('button', { name: 'Supprimer' }));
        expect(api.deleteClonedVoice).not.toHaveBeenCalled();
        fireEvent.click(await screen.findByRole('button', { name: 'Oui' }));

        await waitFor(() =>
            expect(api.deleteClonedVoice).toHaveBeenCalledWith('openai-compatible', 'voice_1'),
        );
        await waitFor(() => expect(savedOpenAi(onUpdate)).toMatchObject({ voiceId: undefined }));
    });
});

describe('cloned voices on OpenAI', () => {
    it('does not ask OpenAI without a key', async () => {
        renderConfig({});
        await act(async () => {});
        expect(api.getOpenAiVoiceCloning).not.toHaveBeenCalled();
        expect(screen.queryByText(CLONE)).toBeNull();
    });

    it('stays hidden for an account OpenAI does not offer cloning to', async () => {
        renderConfig({ apiKey: 'sk' });
        await act(async () => {});
        expect(api.getOpenAiVoiceCloning).toHaveBeenCalledWith({ kind: 'official' });
        expect(JSON.stringify(api.getOpenAiVoiceCloning.mock.calls)).not.toContain('sk');
        expect(screen.queryByText(CLONE)).toBeNull();
    });

    it('keeps the voices it cloned, since OpenAI cannot list them', async () => {
        api.getOpenAiVoiceCloning.mockResolvedValue(CONSENT);
        const onUpdate = renderConfig({ apiKey: 'sk' });
        await openForm();
        fillNameAndSample();
        pick('tts-clone-consent', wav('accord.wav'));
        fireEvent.click(document.getElementById('tts-clone-permission') as HTMLInputElement);
        await waitFor(() => expect(createButton().disabled).toBe(false));
        fireEvent.click(createButton());

        await waitFor(() =>
            expect(savedOpenAi(onUpdate)).toMatchObject({
                apiKey: 'sk',
                voiceId: 'voice_9',
                clonedVoices: [
                    { id: 'voice_9', name: 'Voix de Papa', languageCodes: ['fr'], isCloned: true },
                ],
            }),
        );
    });

    it('deletes a voice cloned on OpenAI and drops it from the saved list', async () => {
        api.getOpenAiVoiceCloning.mockResolvedValue(CONSENT);
        const papa = { id: 'voice_1', name: 'Papa', languageCodes: ['fr'], isCloned: true };
        const onUpdate = renderConfig({ apiKey: 'sk', clonedVoices: [papa] });
        await openAdvanced();
        await screen.findByText('voice_1');

        fireEvent.click(screen.getByRole('button', { name: 'Supprimer' }));
        fireEvent.click(await screen.findByRole('button', { name: 'Oui' }));

        await waitFor(() => expect(savedOpenAi(onUpdate)).toMatchObject({ clonedVoices: [] }));
        expect(api.deleteClonedVoice).toHaveBeenCalledWith('openai', 'voice_1');
    });
});

describe('one clone form for every provider', () => {
    it('is the form ElevenLabs uses, on an OpenAI-compatible server too', async () => {
        const settings = { providers: { elevenlabs: {} } } as unknown as TtsSettings;
        const { unmount } = render(
            <ElevenLabsConfig settings={settings} info={INFO} onUpdate={vi.fn()} />,
        );
        fireEvent.click(screen.getByText('Paramètres avancés'));
        const elevenLabsForm = await waitFor(() => {
            const form = document.querySelector('.tts-voice-clone-form');
            expect(form).toBeTruthy();
            return form as HTMLElement;
        });
        expect(within(elevenLabsForm).queryByText('Enregistrement du consentement')).toBeNull();
        unmount();

        api.getOpenAiVoiceCloning.mockResolvedValue(CONSENT);
        renderConfig({ baseUrl: LOCAL });
        await openForm();
        const serverForm = document.querySelector('.tts-voice-clone-form') as HTMLElement;
        expect(within(serverForm).getByRole('button', { name: 'Cloner' })).toBeTruthy();
        expect(within(serverForm).getByText('Enregistrement du consentement')).toBeTruthy();
    });

    it.each(['elevenlabs', 'cartesia'] as const)(
        'shows no consent or permission box on %s',
        async (provider) => {
            const settings = {
                providers: { [provider]: { apiKey: 'k' } },
            } as unknown as TtsSettings;
            const Config = provider === 'elevenlabs' ? ElevenLabsConfig : CartesiaConfig;
            render(<Config settings={settings} info={INFO} onUpdate={vi.fn()} />);
            fireEvent.click(screen.getByText('Paramètres avancés'));
            await screen.findByText(CLONE);

            expect(addConsentBox()).toBeNull();
            expect(document.getElementById('tts-clone-permission')).toBeNull();
            expect(document.getElementById('tts-clone-consent')).toBeNull();
            expect(screen.queryByText('Enregistrement du consentement')).toBeNull();
        },
    );

    it('says which models can use a cloned voice, and starts in their language', async () => {
        api.getOpenAiVoiceCloning.mockResolvedValue({ ...OPEN, cloningModels: ['africa-swh'] });
        catalog = {
            models: [
                { id: 'french', language: 'fr', voiceCloning: false },
                { id: 'africa-swh', language: 'sw', voiceCloning: true },
            ],
            voices: [],
        };
        renderConfig({ baseUrl: LOCAL });
        await openAdvanced();

        expect(
            await screen.findByText(
                'Les voix clonées ne fonctionnent qu’avec ces modèles : africa-swh.',
            ),
        ).toBeTruthy();
        const form = document.querySelector('.tts-voice-clone-form') as HTMLElement;
        expect(within(form).getByText('Swahili')).toBeTruthy();
    });

    it('cuts a long list of models short', async () => {
        const cloningModels = ['africa-a', 'africa-b', 'africa-c', 'africa-d', 'africa-e'];
        api.getOpenAiVoiceCloning.mockResolvedValue({ ...OPEN, cloningModels });
        renderConfig({ baseUrl: LOCAL });
        await openAdvanced();

        expect(
            await screen.findByText(
                'Les voix clonées ne fonctionnent qu’avec 5 modèles de ce serveur, par exemple : africa-a, africa-b, africa-c.',
            ),
        ).toBeTruthy();
    });
});

describe('cloning a voice on ElevenLabs and Cartesia', () => {
    function renderProvider(provider: 'elevenlabs' | 'cartesia') {
        const onUpdate = vi.fn();
        const settings = { providers: { [provider]: { apiKey: 'k' } } } as unknown as TtsSettings;
        const info = { ...INFO, supportedLanguages: ['en', 'de', 'fr'] };
        render(
            provider === 'elevenlabs' ? (
                <ElevenLabsConfig settings={settings} info={info} onUpdate={onUpdate} />
            ) : (
                <CartesiaConfig settings={settings} info={info} onUpdate={onUpdate} />
            ),
        );
        fireEvent.click(screen.getByText('Paramètres avancés'));
        return onUpdate;
    }

    function fill(name: string): void {
        fireEvent.change(document.getElementById('tts-clone-name') as HTMLInputElement, {
            target: { value: name },
        });
        pick('tts-clone-sample', wav('papa.wav'));
    }

    it.each(['elevenlabs', 'cartesia'] as const)(
        'sends the %s sample with its type and chooses the new voice',
        async (provider) => {
            const onUpdate = renderProvider(provider);
            await screen.findByText(CLONE);
            expect((document.getElementById('tts-clone-sample') as HTMLInputElement).accept).toBe(
                '.wav,.mp3,.m4a,audio/wav,audio/mpeg,audio/mp4',
            );
            fill('Voix de Papa');
            await waitFor(() => expect(createButton().disabled).toBe(false));
            fireEvent.click(createButton());

            await waitFor(() => expect(api.cloneVoice).toHaveBeenCalledTimes(1));
            expect(api.cloneVoice).toHaveBeenCalledWith(provider, {
                name: 'VoixdePapa',
                audioBase64: Buffer.from([82, 73, 70, 70, 1, 2, 3, 4]).toString('base64'),
                ...(provider === 'cartesia' ? { language: 'fr' } : {}),
                sample: { mimeType: 'audio/wav', fileName: 'papa.wav' },
            });
            await waitFor(() =>
                expect(onUpdate.mock.calls.at(-1)![0].providers[provider]).toMatchObject({
                    voiceId: 'voice_9',
                }),
            );
        },
    );

    it.each(['elevenlabs', 'cartesia'] as const)(
        'shows why %s refused the voice, in the form',
        async (provider) => {
            api.cloneVoice.mockRejectedValueOnce(new Error("La clé API n'est pas valide."));
            const onUpdate = renderProvider(provider);
            await screen.findByText(CLONE);
            fill('Papa');
            await waitFor(() => expect(createButton().disabled).toBe(false));
            fireEvent.click(createButton());

            const form = document.querySelector('.tts-voice-clone-form') as HTMLElement;
            expect(await within(form).findByText("La clé API n'est pas valide.")).toBeTruthy();
            expect(onUpdate).not.toHaveBeenCalled();
        },
    );
});

describe('the optional consent recording', () => {
    async function openServerForm(support: VoiceCloningSupport): Promise<void> {
        api.getOpenAiVoiceCloning.mockResolvedValue(support);
        renderConfig({ baseUrl: LOCAL, apiKey: 'k' });
        await openForm();
    }

    async function cloneWithPermission(): Promise<void> {
        fireEvent.click(document.getElementById('tts-clone-permission') as HTMLInputElement);
        await waitFor(() => expect(createButton().disabled).toBe(false));
        fireEvent.click(createButton());
        await waitFor(() => expect(api.cloneVoice).toHaveBeenCalledTimes(1));
    }

    it('starts unchecked and hides the consent part when the server does not need it', async () => {
        await openServerForm(OPTIONAL_CONSENT);

        expect(addConsentBox().checked).toBe(false);
        expect(addConsentBox().disabled).toBe(false);
        expect(screen.getByText('Ajouter un enregistrement du consentement')).toBeTruthy();
        expect(screen.queryByText('Enregistrement du consentement')).toBeNull();
        expect(screen.queryByText(PHRASE)).toBeNull();
        expect(document.getElementById('tts-clone-consent')).toBeNull();
    });

    it('sends no consent while the box is unchecked', async () => {
        await openServerForm(OPTIONAL_CONSENT);
        fillNameAndSample();
        await cloneWithPermission();

        expect(api.cloneVoice.mock.calls[0][1]).not.toHaveProperty('consent');
    });

    it('shows the phrase in the voice language and sends the recording once checked', async () => {
        await openServerForm(OPTIONAL_CONSENT);
        fireEvent.click(addConsentBox());

        expect(await screen.findByText('Enregistrement du consentement')).toBeTruthy();
        expect(screen.getByText(PHRASE)).toBeTruthy();
        fillNameAndSample();
        fireEvent.click(document.getElementById('tts-clone-permission') as HTMLInputElement);
        expect(createButton().disabled).toBe(true);

        pick('tts-clone-consent', wav('accord.wav'));
        await waitFor(() => expect(createButton().disabled).toBe(false));
        fireEvent.click(createButton());

        await waitFor(() => expect(api.cloneVoice).toHaveBeenCalledTimes(1));
        expect(api.cloneVoice.mock.calls[0][1]).toMatchObject({
            consent: { mimeType: 'audio/wav', fileName: 'accord.wav' },
        });
    });

    it('drops the picked recording when the box is unchecked again', async () => {
        await openServerForm(OPTIONAL_CONSENT);
        fireEvent.click(addConsentBox());
        pick('tts-clone-consent', wav('accord.wav'));
        fireEvent.click(addConsentBox());
        expect(document.getElementById('tts-clone-consent')).toBeNull();
        fillNameAndSample();
        await cloneWithPermission();

        expect(api.cloneVoice.mock.calls[0][1]).not.toHaveProperty('consent');
    });

    it('is checked and locked when the server needs the consent', async () => {
        await openServerForm(CONSENT);

        expect(addConsentBox().checked).toBe(true);
        expect(addConsentBox().disabled).toBe(true);
        expect(screen.getByText(PHRASE)).toBeTruthy();
        fireEvent.click(addConsentBox());
        expect(addConsentBox().checked).toBe(true);
        expect(document.getElementById('tts-clone-consent')).toBeTruthy();
    });

    it('copies the phrase text itself', async () => {
        const writeText = vi.fn(async () => undefined);
        vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
        await openServerForm(CONSENT);

        const phrase = document.querySelector('.tts-clone-consent-phrase') as HTMLElement;
        fireEvent.click(within(phrase).getByRole('button'));

        await waitFor(() => expect(writeText).toHaveBeenCalledWith(PHRASE));
    });
});
