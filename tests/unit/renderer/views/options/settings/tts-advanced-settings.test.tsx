// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '@renderer/i18n';
import type { TtsProviderInfo, TtsProviderSettings, TtsSettings } from '@shared/tts.types';
import {
    NO_VOICE_CLONING,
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
    defaultModel: 'm1',
    availableModels: ['m1'],
    supportedLanguages: ['en', 'fr'],
    voices: [{ id: 'nova', name: 'Nova', languageCodes: ['fr'] }],
} as TtsProviderInfo;
const OPEN: VoiceCloningSupport = { supported: true, consentRequired: false, consentPhrases: [] };
const CONSENT: VoiceCloningSupport = { ...OPEN, consentRequired: true };
const ADVANCED = 'Paramètres avancés';
const REFERENCE = 'François Lepicard';
const REFERENCE_AUDIO = { audioBase64: 'SUQz', mimeType: 'audio/mpeg' };

let catalog: OpenAiServerCatalog;
const api = {
    listOpenAiServerCatalog: vi.fn(async () => catalog),
    getOpenAiVoiceCloning: vi.fn<() => Promise<VoiceCloningSupport>>(),
    getReferenceVoiceAudio: vi.fn(async () => REFERENCE_AUDIO),
    cloneVoice: vi.fn(async () => ({ voiceId: 'voice_ref' })),
    deleteClonedVoice: vi.fn(async () => undefined),
    listClonedVoices: vi.fn(async () => []),
    getProviders: vi.fn(async () => []),
};

type Shown = 'elevenlabs' | 'cartesia' | 'openai' | 'openai-compatible';

function renderProvider(provider: Shown, cfg: TtsProviderSettings = {}) {
    const onUpdate = vi.fn();
    const settings = { providers: { [provider]: cfg } } as unknown as TtsSettings;
    const props = { settings, info: INFO, onUpdate };
    const views: Record<Shown, React.ReactElement> = {
        elevenlabs: <ElevenLabsConfig {...props} />,
        cartesia: <CartesiaConfig {...props} />,
        openai: <OpenAIConfig {...props} />,
        'openai-compatible': <OpenAiCompatibleConfig settings={settings} onUpdate={onUpdate} />,
    };
    render(views[provider]);
    return onUpdate;
}

const DIVIDER = '—';
const SECTION_HINT =
    "Créez une voix à partir d'une voix fournie ou de votre propre enregistrement.";
const OLD_REFERENCE_HINT = 'Voix intégrées pour le clonage vocal. Clonez-les pour les utiliser.';
const CONSENT_REASON =
    "Le clonage demande l'enregistrement du consentement de la personne : utilisez le formulaire ci-dessous.";

/** The section titles inside "Paramètres avancés" and the dividers between them, in order. */
function advancedSections(): string[] {
    const panel = document.querySelector('.ant-collapse-body') as HTMLElement;
    return [...panel.querySelectorAll('.ant-typography > strong, .ant-divider')]
        .map((node) =>
            node.classList.contains('ant-divider') ? DIVIDER : (node.textContent?.trim() ?? ''),
        )
        .filter(Boolean);
}

async function openAdvanced(): Promise<void> {
    fireEvent.click(await screen.findByText(ADVANCED));
    await act(async () => {});
}

function referenceRow(): HTMLElement {
    return screen.getByText(REFERENCE).parentElement as HTMLElement;
}

beforeEach(async () => {
    await i18n.changeLanguage('fr');
    catalog = { models: [{ id: 'english', language: 'en' }], voices: [] };
    Object.values(api).forEach((fn) => fn.mockClear());
    api.getOpenAiVoiceCloning.mockResolvedValue(NO_VOICE_CLONING);
    vi.stubGlobal('api', { tts: api, app: { openExternal: vi.fn() } });
});

afterEach(() => {
    vi.unstubAllGlobals();
});

describe('"Paramètres avancés" on every provider that clones voices', () => {
    it.each([
        ['openai-compatible', { baseUrl: LOCAL }],
        ['openai', { apiKey: 'sk' }],
    ] as const)('keeps cloning and the model of %s in the closed collapse', async (p, cfg) => {
        api.getOpenAiVoiceCloning.mockResolvedValue(OPEN);
        renderProvider(p, cfg);
        expect(await screen.findByText(ADVANCED)).toBeTruthy();
        await act(async () => {});

        expect(screen.queryByText(REFERENCE)).toBeNull();
        expect(screen.queryByText('Cloner une voix')).toBeNull();
        expect(screen.queryByText('Modèle')).toBeNull();
        expect(screen.getByText('Voix')).toBeTruthy();
    });

    it.each(['elevenlabs', 'cartesia', 'openai', 'openai-compatible'] as const)(
        'shows the model first, then cloning, on %s',
        async (p) => {
            api.getOpenAiVoiceCloning.mockResolvedValue(OPEN);
            renderProvider(p, p === 'openai-compatible' ? { baseUrl: LOCAL } : { apiKey: 'k' });
            await openAdvanced();
            await waitFor(() => expect(screen.getByText(REFERENCE)).toBeTruthy());

            expect(advancedSections()).toEqual([
                'Modèle',
                DIVIDER,
                'Cloner une voix',
                'Voix fournies',
                'Votre enregistrement',
            ]);
            expect(screen.getByText(SECTION_HINT)).toBeTruthy();
            expect(screen.queryByText('Voix de référence')).toBeNull();
            expect(screen.queryByText(OLD_REFERENCE_HINT)).toBeNull();
        },
    );

    it('puts a divider between the model and the cloned voices list too', async () => {
        api.getOpenAiVoiceCloning.mockResolvedValue(OPEN);
        catalog = {
            models: [{ id: 'english', language: 'en' }],
            voices: [{ id: 'voice_1', name: 'Papa', languageCodes: ['fr'], isCloned: true }],
        };
        renderProvider('openai-compatible', { baseUrl: LOCAL });
        await openAdvanced();
        await screen.findByText('voice_1');

        expect(advancedSections()).toEqual([
            'Modèle',
            DIVIDER,
            'Cloner une voix',
            'Voix fournies',
            'Votre enregistrement',
            DIVIDER,
            'Voix clonées',
        ]);
    });

    it.each([
        ['openai-compatible', { baseUrl: LOCAL }],
        ['openai', { apiKey: 'sk' }],
    ] as const)(
        'still has the model, alone and without a divider, when %s cannot clone',
        async (p, cfg) => {
            renderProvider(p, cfg);
            await openAdvanced();

            expect(advancedSections()).toEqual(['Modèle']);
            expect(screen.queryByText(REFERENCE)).toBeNull();
            expect(screen.queryByText('Cloner une voix')).toBeNull();
        },
    );
});

describe('the reference voice on an OpenAI-compatible server', () => {
    it('clones the bundled voice in one click when the server needs no consent', async () => {
        api.getOpenAiVoiceCloning.mockResolvedValue(OPEN);
        const onUpdate = renderProvider('openai-compatible', { baseUrl: LOCAL });
        await openAdvanced();
        const clone = await waitFor(() =>
            within(referenceRow()).getByRole('button', { name: /Cloner/ }),
        );
        expect((clone as HTMLButtonElement).disabled).toBe(false);

        fireEvent.click(clone);

        await waitFor(() => expect(api.cloneVoice).toHaveBeenCalledTimes(1));
        expect(api.getReferenceVoiceAudio).toHaveBeenCalledWith('francois_lepicard');
        expect(api.cloneVoice).toHaveBeenCalledWith('openai-compatible', {
            name: 'francois_lepicard',
            audioBase64: REFERENCE_AUDIO.audioBase64,
            language: 'fr',
            sample: { mimeType: 'audio/mpeg', fileName: 'francois-lepicard-voice.mp3' },
        });
        await waitFor(() =>
            expect(onUpdate.mock.calls.at(-1)![0].providers['openai-compatible'].voiceId).toBe(
                'voice_ref',
            ),
        );
        await waitFor(() => expect(api.listOpenAiServerCatalog).toHaveBeenCalledTimes(2));
    });

    it('cannot clone it, and says why in a tooltip, when the server asks for consent', async () => {
        api.getOpenAiVoiceCloning.mockResolvedValue(CONSENT);
        renderProvider('openai-compatible', { baseUrl: LOCAL });
        await openAdvanced();
        await waitFor(() => expect(screen.getByText(REFERENCE)).toBeTruthy());

        const clone = within(referenceRow()).getByRole('button', { name: /Cloner/ });
        expect((clone as HTMLButtonElement).disabled).toBe(true);
        expect(screen.queryByText(CONSENT_REASON)).toBeNull();
        fireEvent.mouseEnter(clone.parentElement as HTMLElement);
        expect(await screen.findByText(CONSENT_REASON)).toBeTruthy();
        fireEvent.click(clone);
        expect(api.cloneVoice).not.toHaveBeenCalled();
    });

    it('keeps the cloned voice OpenAI cannot list in the saved settings', async () => {
        api.getOpenAiVoiceCloning.mockResolvedValue(OPEN);
        const onUpdate = renderProvider('openai', { apiKey: 'sk' });
        await openAdvanced();
        fireEvent.click(
            await waitFor(() => within(referenceRow()).getByRole('button', { name: /Cloner/ })),
        );

        await waitFor(() =>
            expect(onUpdate.mock.calls.at(-1)![0].providers.openai).toMatchObject({
                voiceId: 'voice_ref',
                clonedVoices: [
                    {
                        id: 'voice_ref',
                        name: 'francois_lepicard',
                        languageCodes: ['fr'],
                        isCloned: true,
                    },
                ],
            }),
        );
    });
});
