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
    customServerDefaultModel,
    modelSpeaks,
    officialOpenAiConnection,
    type OpenAiServerCatalog,
    type OpenAiServerModel,
    type OpenAiTtsConnection,
} from '@shared/openai-tts-server';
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
                : (catalog?.models ?? []).map((model) => model.id),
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
        const { url, init } = speechRequest(connection, {
            model: await this.modelFor(connection, request.model, request.language),
            input: request.text,
            voice: await this.speechVoice(
                connection,
                await this.voiceFor(connection, request.voiceId, request.language),
            ),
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

    async resolveConfigForLanguage(
        langCode: string,
        cfg?: TtsProviderSettings,
    ): Promise<Partial<TtsProviderSettings> | null> {
        const connection = this.connectionFor(cfg ?? this.settings);
        if (!connection?.custom) return null;
        const catalog = await this.catalogOrNull(connection);
        const language = voiceLanguageCode(langCode);
        const patch = {
            ...voiceForLanguage(catalog?.voices ?? [], cfg?.voiceId, language),
            ...modelForLanguage(catalog?.models ?? [], cfg?.model, language),
        };
        return Object.keys(patch).length > 0 ? patch : null;
    }

    /** Custom servers pick their default model from their list, so it belongs in the key. */
    async cacheModelKey(cfg?: TtsProviderSettings, language?: string): Promise<string> {
        const connection = this.connectionFor(cfg ?? this.settings);
        if (!connection?.custom) return cfg?.model ?? '';
        return `${await this.modelFor(connection, cfg?.model, language)}@${connection.baseUrl}`;
    }

    async effectiveVoiceId(voiceId: string | undefined, language: string) {
        const connection = this.connectionFor(this.settings);
        if (voiceId || !connection?.custom) return voiceId;
        return this.voiceFor(connection, undefined, language);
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

    private async modelFor(
        connection: OpenAiTtsConnection,
        requested: string | undefined,
        language?: string,
    ) {
        const chosen = requested || this.settings.model;
        if (chosen) return chosen;
        if (!connection.custom) return OFFICIAL_DEFAULT_MODEL;
        const models = (await this.catalogOrNull(connection))?.models ?? [];
        return customServerDefaultModel(models, language);
    }

    /** OpenAI's custom voices start with `voice_`; a server may also mark them in its list. */
    private async speechVoice(connection: OpenAiTtsConnection, voiceId: string) {
        const known = connection.custom
            ? (await this.catalogOrNull(connection))?.voices
            : this.settings.clonedVoices;
        const listed = known?.find((voice) => voice.id === voiceId);
        const cloned = listed
            ? Boolean(listed.isCloned) || !connection.custom
            : voiceId.startsWith('voice_');
        return cloned ? { id: voiceId } : voiceId;
    }

    private async voiceFor(
        connection: OpenAiTtsConnection,
        requested: string | undefined,
        language: string,
    ) {
        const chosen = requested || this.settings.voiceId;
        if (chosen) return chosen;
        if (!connection.custom) return OFFICIAL_DEFAULT_VOICE;
        const voices = (await this.catalogOrNull(connection))?.voices ?? [];
        const code = voiceLanguageCode(language);
        return (
            (voices.find((voice) => speaks(voice, code)) ?? voices[0])?.id ?? CUSTOM_FALLBACK_VOICE
        );
    }

    private cachedCatalog(connection: OpenAiTtsConnection): OpenAiServerCatalog | null {
        const cache = this.catalogCache;
        return cache?.key === catalogKey(connection) ? cache.catalog : null;
    }

    /** A server that cannot list its voices can still read with the chosen one. */
    private async catalogOrNull(connection: OpenAiTtsConnection) {
        const cached = this.cachedCatalog(connection);
        if (cached) return cached;
        try {
            return await this.listServerCatalog(connection);
        } catch (error) {
            log.warn('OpenAI-compatible server listing failed', error);
            return null;
        }
    }
}

function catalogKey(connection: OpenAiTtsConnection): string {
    return `${connection.baseUrl}\n${connection.apiKey ?? ''}`;
}

/**
 * Only a listed, built-in voice whose languages leave out the document's may be replaced: a
 * typed, cloned or language-less voice is the reader's own choice.
 */
function voiceForLanguage(
    voices: TtsVoice[],
    voiceId: string | undefined,
    language: string,
): Partial<TtsProviderSettings> {
    const chosen = voices.find((voice) => voice.id === voiceId);
    const replaceable = !voiceId || (chosen && !chosen.isCloned && chosen.languageCodes.length > 0);
    if (!replaceable || (chosen && speaks(chosen, language))) return {};
    const match = voices.find((voice) => !voice.isCloned && speaks(voice, language));
    return match ? { voiceId: match.id } : {};
}

/** Pocket TTS picks the language by model, so a model of another language is switched too. */
function modelForLanguage(
    models: OpenAiServerModel[],
    modelId: string | undefined,
    language: string,
): Partial<TtsProviderSettings> {
    const chosen = models.find((model) => model.id === modelId);
    if (!chosen?.language || modelSpeaks(chosen, language)) return {};
    const match = models.find((model) => modelSpeaks(model, language));
    return match ? { model: match.id } : {};
}

function speaks(voice: TtsVoice, language: string): boolean {
    return voice.languageCodes.some((code) => voiceLanguageCode(code) === language);
}

function officialVoices(): TtsVoice[] {
    return OPENAI_VOICES.map((v) => ({
        id: v,
        name: v.charAt(0).toUpperCase() + v.slice(1),
        languageCodes: SUPPORTED_LANGUAGES,
    }));
}
