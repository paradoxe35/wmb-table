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
    customServerDefaultModel,
    openAiTtsLocality,
    resolveOpenAiTtsConnection,
    type OpenAiServerCatalog,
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

export class OpenAiProvider implements TtsProvider {
    readonly type: TtsProviderType = 'openai';
    private settings: TtsProviderSettings = {};
    private catalogCache: { key: string; catalog: OpenAiServerCatalog } | null = null;

    async getInfo(): Promise<TtsProviderInfo> {
        const connection = this.connection();
        const catalog = connection.custom ? this.cachedCatalog(connection) : null;
        return {
            type: 'openai',
            locality: openAiTtsLocality(this.settings),
            displayName: 'OpenAI TTS',
            supportedLanguages: SUPPORTED_LANGUAGES,
            supportsVoiceCloning: false,
            supportsStreaming: true,
            voices: connection.custom ? (catalog?.voices ?? []) : officialVoices(),
            defaultModel: connection.custom
                ? customServerDefaultModel(catalog?.models ?? [])
                : OFFICIAL_DEFAULT_MODEL,
            availableModels: connection.custom ? (catalog?.models ?? []) : [...OPENAI_MODELS],
            requiresApiKey: !connection.custom,
            requiresModelDownload: false,
        };
    }

    async checkCompatibility(
        langCode: string,
        cfg?: TtsProviderSettings,
    ): Promise<TtsCompatibilityResult> {
        const connection = resolveOpenAiTtsConnection(cfg ?? this.settings);
        if (connection.custom) return { supported: true };
        if (!connection.apiKey) {
            return { supported: false, reason: 'not_configured' };
        }
        const code = voiceLanguageCode(langCode);
        if (!SUPPORTED_LANGUAGES.includes(code)) {
            return { supported: false, reason: 'unsupported_language' };
        }
        return { supported: true };
    }

    async synthesize(request: TtsSynthesizeRequest): Promise<TtsSynthesizeResult> {
        const connection = this.connection();
        if (!connection.custom && !connection.apiKey) {
            throw new Error("La clé API OpenAI n'est pas configurée.");
        }

        const { url, init } = speechRequest(connection, {
            model: await this.modelFor(connection, request.model),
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
        const voiceId = await createClonedVoice(this.connection(), {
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
        const connection = this.connection();
        if (!connection.custom) return this.settings.clonedVoices ?? [];
        return listClonedVoices(connection);
    }

    async deleteClonedVoice(voiceId: string): Promise<void> {
        await deleteClonedVoice(this.connection(), voiceId);
        this.catalogCache = null;
    }

    async resolveConfigForLanguage(
        langCode: string,
        cfg?: TtsProviderSettings,
    ): Promise<Partial<TtsProviderSettings> | null> {
        const connection = resolveOpenAiTtsConnection(cfg ?? this.settings);
        if (!connection.custom) return null;
        const voices = (await this.catalogOrNull(connection))?.voices ?? [];
        const language = voiceLanguageCode(langCode);
        if (cfg?.voiceId && !speaksOtherLanguages(voices, cfg.voiceId, language)) return null;
        const match = voices.find((voice) => !voice.isCloned && speaks(voice, language));
        return match ? { voiceId: match.id } : null;
    }

    /** Custom servers pick their default model from their list, so it belongs in the key. */
    async cacheModelKey(cfg?: TtsProviderSettings): Promise<string> {
        const connection = resolveOpenAiTtsConnection(cfg ?? this.settings);
        if (!connection.custom) return cfg?.model ?? '';
        return `${await this.modelFor(connection, cfg?.model)}@${connection.baseUrl}`;
    }

    async effectiveVoiceId(voiceId: string | undefined, language: string) {
        const connection = this.connection();
        if (voiceId || !connection.custom) return voiceId;
        return this.voiceFor(connection, undefined, language);
    }

    setConfig(settings: TtsProviderSettings): void {
        this.settings = { ...settings };
    }

    async previewVoice(request: TtsSynthesizeRequest): Promise<TtsSynthesizeResult> {
        return this.synthesize(request);
    }

    dispose(): void {
        log.info('OpenAI TTS provider disposed');
    }

    private connection(): OpenAiTtsConnection {
        return resolveOpenAiTtsConnection(this.settings);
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

    private async modelFor(connection: OpenAiTtsConnection, requested?: string) {
        const chosen = requested || this.settings.model;
        if (chosen) return chosen;
        if (!connection.custom) return OFFICIAL_DEFAULT_MODEL;
        return customServerDefaultModel((await this.catalogOrNull(connection))?.models ?? []);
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
function speaksOtherLanguages(voices: TtsVoice[], voiceId: string, language: string): boolean {
    const chosen = voices.find((voice) => voice.id === voiceId);
    if (!chosen || chosen.isCloned || chosen.languageCodes.length === 0) return false;
    return !speaks(chosen, language);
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
