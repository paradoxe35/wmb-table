import log from 'electron-log';
import type { TtsProvider } from './provider';
import type {
    TtsProviderType,
    TtsProviderInfo,
    TtsProviderSettings,
    TtsSynthesizeRequest,
    TtsSynthesizeResult,
    TtsCompatibilityResult,
    TtsVoice,
    TtsVoiceCloneRequest,
    TtsVoiceCloneResult,
} from '@shared/tts.types';
import { voiceLanguageCode } from '@shared/tts.types';
import {
    TTS_SERVER_ERRORS,
    compatibleServerConnection,
    compatibleServerLocality,
    officialOpenAiConnection,
    type OpenAiServerCatalog,
    type OpenAiTtsConnection,
} from '@shared/openai-tts-server';
import {
    customServerDefaultModel,
    customServerDefaultVoice,
    languageChoicePatch,
    listedModels,
    type OpenAiServerChoice,
} from '@shared/openai-tts-choice';
import { createClonedVoice, deleteClonedVoice, listClonedVoices } from './openai-voice-cloning';
import { fetchWithRetry } from '@main/lib/network-retry';
import { trimMp3Silence, trimWavSilence } from './silence';
import {
    detectAudioMimeType,
    fetchServerCatalog,
    httpFailureMessage,
    speechRequest,
    transportFailure,
} from './openai-server';

const OPENAI_VOICES = [
    'alloy',
    'ash',
    'ballad',
    'coral',
    'echo',
    'fable',
    'nova',
    'onyx',
    'sage',
    'shimmer',
    'verse',
    'marin',
    'cedar',
] as const;

const OPENAI_MODELS = ['gpt-4o-mini-tts', 'tts-1', 'tts-1-hd'] as const;
const OFFICIAL_DEFAULT_MODEL = 'gpt-4o-mini-tts';
const OFFICIAL_DEFAULT_VOICE = 'nova';
const CUSTOM_FALLBACK_VOICE = 'alloy';
const FAILED_LOOKUP_MEMORY_MS = 30_000;
const LOOKUP_WAIT_MS = 1_500;

// OpenAI TTS supports 50+ languages (Whisper coverage)
const SUPPORTED_LANGUAGES = [
    'en',
    'fr',
    'de',
    'es',
    'it',
    'pt',
    'zh',
    'ja',
    'ko',
    'hi',
    'ar',
    'ru',
    'nl',
    'pl',
    'sv',
    'da',
    'no',
    'fi',
    'tr',
    'cs',
    'ro',
    'hu',
    'el',
    'he',
    'th',
    'vi',
    'id',
    'ms',
    'uk',
    'bg',
    'hr',
    'sk',
    'sl',
    'lt',
    'lv',
    'et',
    'sr',
    'mk',
    'sw',
    'ta',
    'te',
    'bn',
    'ur',
    'ml',
    'kn',
    'gu',
    'mr',
    'pa',
    'af',
];

export type OpenAiProviderKind = 'official' | 'compatible';

/**
 * OpenAI's speech API, read from api.openai.com (`official`) or from the reader's own
 * OpenAI-compatible server (`compatible`). Each kind has its own saved settings and key.
 */
export class OpenAiProvider implements TtsProvider {
    readonly type: TtsProviderType;
    private readonly kind: OpenAiProviderKind;
    private settings: TtsProviderSettings = {};
    private catalogCache: { key: string; catalog: OpenAiServerCatalog } | null = null;
    private failedLookup: { key: string; at: number } | null = null;

    constructor(kind: OpenAiProviderKind = 'official') {
        this.kind = kind;
        this.type = kind === 'official' ? 'openai' : 'openai-compatible';
    }

    async getInfo(): Promise<TtsProviderInfo> {
        const connection = this.connectionFor(this.settings);
        const catalog = connection?.custom ? this.cachedCatalog(connection) : null;
        const official = this.kind === 'official';
        return {
            type: this.type,
            locality: official ? 'remote' : compatibleServerLocality(this.settings),
            displayName: official ? 'OpenAI TTS' : 'OpenAI-compatible TTS',
            supportedLanguages: SUPPORTED_LANGUAGES,
            supportsVoiceCloning: false,
            supportsStreaming: true,
            voices: official ? officialVoices() : (catalog?.voices ?? []),
            defaultModel: official
                ? OFFICIAL_DEFAULT_MODEL
                : customServerDefaultModel(catalog?.models ?? []),
            availableModels: official
                ? [...OPENAI_MODELS]
                : listedModels(catalog?.models ?? []).map((model) => model.id),
            requiresApiKey: official,
            requiresModelDownload: false,
        };
    }

    async checkCompatibility(
        langCode: string,
        cfg?: TtsProviderSettings,
    ): Promise<TtsCompatibilityResult> {
        const connection = this.connectionFor(cfg ?? this.settings);
        if (!connection) return { supported: false, reason: 'not_configured' };
        if (connection.custom) return { supported: true };
        if (!connection.apiKey) return { supported: false, reason: 'not_configured' };
        if (!SUPPORTED_LANGUAGES.includes(voiceLanguageCode(langCode))) {
            return { supported: false, reason: 'unsupported_language' };
        }
        return { supported: true };
    }

    async synthesize(request: TtsSynthesizeRequest): Promise<TtsSynthesizeResult> {
        const connection = this.requireConnection();
        const { model, voice } = await this.speechChoice(
            connection,
            {
                model: request.model || this.settings.model,
                voiceId: request.voiceId || this.settings.voiceId,
            },
            request.language,
        );
        const { url, init } = speechRequest(connection, {
            model,
            input: request.text,
            voice: await this.speechVoice(connection, voice),
            speed: request.rate ?? 1,
        });
        const response = await this.send(connection, url, init);
        if (!response.ok) {
            const body = await response.text().catch(() => '');
            throw new Error(httpFailureMessage(response.status, body));
        }

        const bytes = new Uint8Array(await response.arrayBuffer());
        return {
            audioBase64: Buffer.from(bytes).toString('base64'),
            mimeType: detectAudioMimeType(response.headers.get('content-type'), bytes),
        };
    }

    trimSilence(result: TtsSynthesizeResult): Promise<TtsSynthesizeResult> {
        return result.mimeType === 'audio/wav' ? trimWavSilence(result) : trimMp3Silence(result);
    }

    async listServerCatalog(connection: OpenAiTtsConnection): Promise<OpenAiServerCatalog> {
        const catalog = await fetchServerCatalog(connection);
        this.catalogCache = { key: catalogKey(connection), catalog };
        this.failedLookup = null;
        return catalog;
    }

    async cloneVoice(request: TtsVoiceCloneRequest): Promise<TtsVoiceCloneResult> {
        const voiceId = await createClonedVoice(this.requireConnection(), {
            name: request.name,
            language: request.language ?? 'en',
            sample: {
                audioBase64: request.audioBase64,
                mimeType: request.sample?.mimeType ?? 'audio/wav',
                fileName: request.sample?.fileName ?? 'sample.wav',
            },
            consent: request.consent,
        });
        this.catalogCache = null;
        return { voiceId };
    }

    async listClonedVoices(): Promise<TtsVoice[]> {
        const connection = this.requireConnection();
        if (!connection.custom) return this.settings.clonedVoices ?? [];
        return listClonedVoices(connection);
    }

    async deleteClonedVoice(voiceId: string): Promise<void> {
        await deleteClonedVoice(this.requireConnection(), voiceId);
        this.catalogCache = null;
    }

    /** The model of the document language, as the voice switch does for the other providers. */
    async resolveConfigForLanguage(
        langCode: string,
        cfg?: TtsProviderSettings,
    ): Promise<Partial<TtsProviderSettings> | null> {
        const connection = this.connectionFor(cfg ?? this.settings);
        if (!connection?.custom) return null;
        const catalog = await this.catalogForSwitch(connection, cfg);
        if (!catalog) throw new Error(TTS_SERVER_ERRORS.unreachable);
        return languageChoicePatch(catalog, { model: cfg?.model, voiceId: cfg?.voiceId }, langCode);
    }

    /** Custom servers pick their default model from their list, so it belongs in the key. */
    async cacheModelKey(cfg?: TtsProviderSettings, language?: string): Promise<string> {
        const connection = this.connectionFor(cfg ?? this.settings);
        if (!connection?.custom) return cfg?.model ?? '';
        const { model } = await this.speechChoice(
            connection,
            { model: cfg?.model, voiceId: cfg?.voiceId },
            language ?? '',
        );
        return `${model}@${connection.baseUrl}`;
    }

    /** Only fills in a voice the reader has not chosen; a chosen voice is never replaced. */
    async effectiveVoiceId(voiceId: string | undefined, language: string) {
        const connection = this.connectionFor(this.settings);
        if (voiceId || !connection?.custom) return voiceId;
        return (await this.speechChoice(connection, { model: this.settings.model }, language))
            .voice;
    }

    setConfig(settings: TtsProviderSettings): void {
        this.settings = { ...settings };
    }

    async previewVoice(request: TtsSynthesizeRequest): Promise<TtsSynthesizeResult> {
        return this.synthesize(request);
    }

    dispose(): void {
        log.info(`${this.type} TTS provider disposed`);
    }

    private connectionFor(cfg: TtsProviderSettings): OpenAiTtsConnection | null {
        return this.kind === 'official'
            ? officialOpenAiConnection(cfg)
            : compatibleServerConnection(cfg);
    }

    private requireConnection(): OpenAiTtsConnection {
        const connection = this.connectionFor(this.settings);
        if (!connection) throw new Error(TTS_SERVER_ERRORS.notConfigured);
        if (!connection.custom && !connection.apiKey) {
            throw new Error("La clé API OpenAI n'est pas configurée.");
        }
        return connection;
    }

    private async send(
        connection: OpenAiTtsConnection,
        url: string,
        init: RequestInit,
    ): Promise<Response> {
        try {
            return await fetchWithRetry(url, init, { label: 'OpenAI TTS synthesis' });
        } catch (error) {
            throw connection.custom ? transportFailure(error) : error;
        }
    }

    /** The reader's choice as it is; the server's list only fills in what was left empty. */
    private async speechChoice(
        connection: OpenAiTtsConnection,
        choice: OpenAiServerChoice,
        language: string,
    ): Promise<{ model: string; voice: string }> {
        if (!connection.custom) {
            return {
                model: choice.model || OFFICIAL_DEFAULT_MODEL,
                voice: choice.voiceId || OFFICIAL_DEFAULT_VOICE,
            };
        }
        if (choice.model && choice.voiceId) return { model: choice.model, voice: choice.voiceId };
        const catalog = (await this.catalogOrNull(connection)) ?? { models: [], voices: [] };
        const chosenVoice = catalog.voices.find((voice) => voice.id === choice.voiceId);
        const model =
            choice.model || customServerDefaultModel(catalog.models, language, chosenVoice);
        const voice =
            choice.voiceId ||
            customServerDefaultVoice(catalog, model, language) ||
            CUSTOM_FALLBACK_VOICE;
        return { model, voice };
    }

    /** OpenAI's custom voices start with `voice_`; a server may also mark them in its list. */
    private async speechVoice(connection: OpenAiTtsConnection, voiceId: string) {
        const known = connection.custom
            ? (await this.catalogWithin(connection))?.voices
            : this.settings.clonedVoices;
        const listed = known?.find((voice) => voice.id === voiceId);
        const cloned = listed
            ? Boolean(listed.isCloned) || !connection.custom
            : voiceId.startsWith('voice_');
        return cloned ? { id: voiceId } : voiceId;
    }

    private cachedCatalog(connection: OpenAiTtsConnection): OpenAiServerCatalog | null {
        const cache = this.catalogCache;
        return cache?.key === catalogKey(connection) ? cache.catalog : null;
    }

    /**
     * With a model and a voice already set, reading starts without waiting long for the lists:
     * a slow server is asked in the background and the switch uses its lists once known.
     */
    private async catalogForSwitch(connection: OpenAiTtsConnection, cfg?: TtsProviderSettings) {
        if (!cfg?.model || !cfg.voiceId) return this.catalogOrNull(connection);
        return this.catalogWithin(connection);
    }

    private async catalogWithin(connection: OpenAiTtsConnection) {
        const cached = this.cachedCatalog(connection);
        if (cached) return cached;
        const late = new Promise<null>((done) => setTimeout(() => done(null), LOOKUP_WAIT_MS));
        return Promise.race([this.catalogOrNull(connection), late]);
    }

    /**
     * A server that cannot list its voices can still read with the chosen one. A failed lookup
     * is remembered for a short while, so a server that is down fails fast.
     */
    private async catalogOrNull(connection: OpenAiTtsConnection) {
        const cached = this.cachedCatalog(connection);
        if (cached) return cached;
        const key = catalogKey(connection);
        const failed = this.failedLookup;
        if (failed?.key === key && Date.now() - failed.at < FAILED_LOOKUP_MEMORY_MS) return null;
        try {
            return await this.listServerCatalog(connection);
        } catch (error) {
            this.failedLookup = { key, at: Date.now() };
            log.warn('OpenAI-compatible server listing failed', error);
            return null;
        }
    }
}

function catalogKey(connection: OpenAiTtsConnection): string {
    return `${connection.baseUrl}\n${connection.apiKey ?? ''}`;
}

function officialVoices(): TtsVoice[] {
    return OPENAI_VOICES.map((v) => ({
        id: v,
        name: v.charAt(0).toUpperCase() + v.slice(1),
        languageCodes: SUPPORTED_LANGUAGES,
    }));
}
