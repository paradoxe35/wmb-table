import { voiceLanguageCode } from './tts.types';
import type { TtsProviderLocality, TtsProviderSettings, TtsVoice } from './tts.types';
import {
    isLocalNetworkBaseUrl,
    normalizeApiKey,
    normalizeBaseUrl,
    type BaseUrlCheck,
} from './ai-provider-input';

export const OPENAI_TTS_DEFAULT_BASE_URL = 'https://api.openai.com/v1';
const CUSTOM_SERVER_FALLBACK_MODEL = 'tts-1';
const SPEECH_PATH = /\/audio\/speech\/*$/i;

/** Where a voice reads from, and the only key that travels there. */
export interface OpenAiTtsConnection {
    baseUrl: string;
    apiKey?: string;
    custom: boolean;
}

/** What an OpenAI-compatible server lists; an endpoint it lacks gives an empty list. */
export interface OpenAiServerModel {
    id: string;
    /** Pocket TTS names the language each model speaks; most servers do not. */
    language?: string;
}

export interface OpenAiServerCatalog {
    models: OpenAiServerModel[];
    voices: TtsVoice[];
}

export interface ConsentPhrase {
    text: string;
    language?: string;
}

/**
 * Whether a server can clone a voice. OpenAI asks for a consent recording first (read from a
 * consent phrase); a self-hosted server may say it needs none.
 */
export interface VoiceCloningSupport {
    supported: boolean;
    consentRequired: boolean;
    consentPhrases: ConsentPhrase[];
}

export const NO_VOICE_CLONING: VoiceCloningSupport = {
    supported: false,
    consentRequired: false,
    consentPhrases: [],
};

/**
 * Trims, drops trailing slashes and a pasted `/audio/speech`, and checks the URL is http(s).
 * Credentials, a query or a fragment would be lost on `${baseUrl}/audio/speech`, so they are refused.
 */
export function normalizeOpenAiTtsBaseUrl(raw: string | undefined): BaseUrlCheck {
    const check = normalizeBaseUrl(raw);
    if (!check.ok) return check;
    const parsed = new URL(check.url);
    const hasExtras =
        parsed.username || parsed.password || check.url.includes('?') || check.url.includes('#');
    if (hasExtras) return { ok: false, problem: 'extra' };
    return normalizeBaseUrl(check.url.replace(SPEECH_PATH, ''));
}

export function officialOpenAiConnection(cfg: TtsProviderSettings): OpenAiTtsConnection {
    return {
        baseUrl: OPENAI_TTS_DEFAULT_BASE_URL,
        apiKey: normalizeApiKey(cfg.apiKey),
        custom: false,
    };
}

/** Null until a usable address is saved: the provider is not configured yet. */
export function compatibleServerConnection(cfg: TtsProviderSettings): OpenAiTtsConnection | null {
    const check = normalizeOpenAiTtsBaseUrl(cfg.baseUrl);
    if (!check.ok) return null;
    return { baseUrl: check.url, apiKey: normalizeApiKey(cfg.apiKey), custom: true };
}

/**
 * Which server the settings ask about. The OpenAI key is never sent by the renderer: main reads
 * the saved one, so no caller can pair it with another server's address.
 */
export type OpenAiServerTarget =
    { kind: 'official' } | { kind: 'compatible'; baseUrl: string; apiKey?: string };

export function openAiServerConnection(
    target: OpenAiServerTarget,
    savedOfficial: TtsProviderSettings,
): OpenAiTtsConnection {
    if (target.kind === 'official') return officialOpenAiConnection(savedOfficial);
    const connection = compatibleServerConnection(target);
    if (!connection) throw new Error("Cette URL n'est pas valide.");
    return connection;
}

export const TTS_CLONE_MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

export function compatibleServerLocality(cfg: TtsProviderSettings): TtsProviderLocality {
    const connection = compatibleServerConnection(cfg);
    return connection && isLocalNetworkBaseUrl(connection.baseUrl) ? 'local' : 'remote';
}

export function modelSpeaks(model: OpenAiServerModel, language: string): boolean {
    if (!model.language) return false;
    return voiceLanguageCode(model.language) === voiceLanguageCode(language);
}

/** The model of the reading language when the server names them, else its first model. */
export function customServerDefaultModel(
    models: readonly OpenAiServerModel[],
    language?: string,
): string {
    const spoken = language ? models.find((model) => modelSpeaks(model, language)) : undefined;
    return (spoken ?? models[0])?.id ?? CUSTOM_SERVER_FALLBACK_MODEL;
}

/** Thrown by the main process and translated by the renderer, like the other voice errors. */
export const TTS_SERVER_ERRORS = {
    unreachable: "Le serveur de voix est injoignable. Vérifiez son adresse et qu'il est démarré.",
    timeout: "Le serveur de voix n'a pas répondu à temps. Réessayez dans un instant.",
    auth: 'Le serveur de voix a refusé la clé API. Vérifiez-la dans les paramètres de Lecture audio.',
    notFound:
        'Le serveur de voix ne trouve pas ce modèle ou cette voix. Vérifiez-les dans les paramètres de Lecture audio.',
    cloningUnsupported: 'Ce serveur de voix ne permet pas de cloner des voix.',
    cloningNotEnabled: "Le clonage de voix n'est pas activé pour ce compte OpenAI.",
    notConfigured:
        "Le serveur compatible OpenAI n'est pas configuré. Indiquez son adresse dans les paramètres de Lecture audio.",
} as const;

/** Prefix of a server's own error text; the renderer shows it with `TTS_SERVER_REPLY_KEY`. */
export const TTS_SERVER_REPLY_PREFIX = 'Le serveur de voix a répondu : ';
export const TTS_SERVER_REPLY_KEY = 'Le serveur de voix a répondu : {{detail}}';
