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
const ADD = 'Ajouter une voix clonée';

let catalog: OpenAiServerCatalog;
const api = {
    listOpenAiServerCatalog: vi.fn(async () => catalog),
    getOpenAiVoiceCloning: vi.fn<() => Promise<VoiceCloningSupport>>(),
    cloneVoice: vi.fn(async () => ({ voiceId: 'voice_9' })),
    deleteClonedVoice: vi.fn(async () => undefined),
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
    return screen.getByRole('button', { name: 'Créer la voix' }) as HTMLButtonElement;
}

async function openDialog(): Promise<void> {
    fireEvent.click(await screen.findByRole('button', { name: new RegExp(ADD) }));
    await screen.findByRole('dialog');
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
        expect(screen.queryByText(ADD)).toBeNull();
        expect(screen.queryByText('Voix clonées')).toBeNull();
    });

    it('adds a voice in one step, with the permission box, when no consent is needed', async () => {
        api.getOpenAiVoiceCloning.mockResolvedValue(OPEN);
        const onUpdate = renderConfig({ baseUrl: LOCAL, apiKey: 'k' });
        await openDialog();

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
        await openDialog();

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

    it('shows why the server refused the voice, and keeps the dialog open', async () => {
        api.getOpenAiVoiceCloning.mockResolvedValue(OPEN);
        api.cloneVoice.mockRejectedValueOnce(new Error(TTS_SERVER_ERRORS.auth));
        renderConfig({ baseUrl: LOCAL });
        await openDialog();
        fillNameAndSample();
        fireEvent.click(document.getElementById('tts-clone-permission') as HTMLInputElement);
        await waitFor(() => expect(createButton().disabled).toBe(false));
        fireEvent.click(createButton());

        const dialog = screen.getByRole('dialog');
        expect(await within(dialog).findByText(TTS_SERVER_ERRORS.auth)).toBeTruthy();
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
        expect(screen.queryByText(ADD)).toBeNull();
    });

    it('stays hidden for an account OpenAI does not offer cloning to', async () => {
        renderConfig({ apiKey: 'sk' });
        await act(async () => {});
        expect(api.getOpenAiVoiceCloning).toHaveBeenCalledWith({ kind: 'official' });
        expect(JSON.stringify(api.getOpenAiVoiceCloning.mock.calls)).not.toContain('sk');
        expect(screen.queryByText(ADD)).toBeNull();
    });

    it('keeps the voices it cloned, since OpenAI cannot list them', async () => {
        api.getOpenAiVoiceCloning.mockResolvedValue(CONSENT);
        const onUpdate = renderConfig({ apiKey: 'sk' });
        await openDialog();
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
        await screen.findByText('voice_1');

        fireEvent.click(screen.getByRole('button', { name: 'Supprimer' }));
        fireEvent.click(await screen.findByRole('button', { name: 'Oui' }));

        await waitFor(() => expect(savedOpenAi(onUpdate)).toMatchObject({ clonedVoices: [] }));
        expect(api.deleteClonedVoice).toHaveBeenCalledWith('openai', 'voice_1');
    });
});
