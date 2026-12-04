import type { TtsProviderLocality, TtsProviderSettings, TtsVoice } from './tts.types';
import {
    isLocalNetworkBaseUrl,
    normalizeApiKey,
    normalizeBaseUrl,
    type BaseUrlCheck,
} from './ai-provider-input';

export const OPENAI_TTS_DEFAULT_BASE_URL = 'https://api.openai.com/v1';
const OPENAI_ORIGIN = 'https://api.openai.com';
const CUSTOM_SERVER_FALLBACK_MODEL = 'tts-1';
const SPEECH_PATH = /\/audio\/speech\/*$/i;

/** Where the OpenAI voice reads from, and the only key that may travel there. */
export interface OpenAiTtsConnection {
    baseUrl: string;
    apiKey?: string;
    custom: boolean;
}

/** What an OpenAI-compatible server lists; an endpoint it lacks gives an empty list. */
export interface OpenAiServerCatalog {
    models: string[];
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

/** Trims, drops trailing slashes and a pasted `/audio/speech`, and checks the URL is http(s). */
export function normalizeOpenAiTtsBaseUrl(raw: string | undefined): BaseUrlCheck {
    const check = normalizeBaseUrl(raw);
    if (!check.ok) return check;
    return normalizeBaseUrl(check.url.replace(SPEECH_PATH, ''));
}

function isOfficialServer(url: string): boolean {
    const parsed = new URL(url);
    return parsed.origin === OPENAI_ORIGIN && ['/', '/v1'].includes(parsed.pathname);
}

/**
 * The official key goes to api.openai.com only; a custom server gets its own key, or none.
 * An unusable saved address falls back to the official server rather than guessing.
 */
export function resolveOpenAiTtsConnection(cfg: TtsProviderSettings): OpenAiTtsConnection {
    const check = normalizeOpenAiTtsBaseUrl(cfg.baseUrl);
    if (check.ok && !isOfficialServer(check.url)) {
        return { baseUrl: check.url, apiKey: normalizeApiKey(cfg.serverApiKey), custom: true };
    }
    return {
        baseUrl: OPENAI_TTS_DEFAULT_BASE_URL,
        apiKey: normalizeApiKey(cfg.apiKey),
        custom: false,
    };
}

export function openAiTtsLocality(cfg: TtsProviderSettings): TtsProviderLocality {
    const connection = resolveOpenAiTtsConnection(cfg);
    return connection.custom && isLocalNetworkBaseUrl(connection.baseUrl) ? 'local' : 'remote';
}

export function customServerDefaultModel(listedModels: readonly string[]): string {
    return listedModels[0] ?? CUSTOM_SERVER_FALLBACK_MODEL;
}

/** Thrown by the main process and translated by the renderer, like the other voice errors. */
export const TTS_SERVER_ERRORS = {
    unreachable: "Le serveur de voix est injoignable. Vérifiez son adresse et qu'il est démarré.",
    timeout: "Le serveur de voix n'a pas répondu à temps. Réessayez dans un instant.",
    auth: 'Le serveur de voix a refusé la clé API. Vérifiez-la dans les paramètres de Lecture audio.',
    notFound:
        'Le serveur de voix ne trouve pas ce modèle ou cette voix. Vérifiez-les dans les paramètres de Lecture audio.',
} as const;

/** Prefix of a server's own error text; the renderer shows it with `TTS_SERVER_REPLY_KEY`. */
export const TTS_SERVER_REPLY_PREFIX = 'Le serveur de voix a répondu : ';
export const TTS_SERVER_REPLY_KEY = 'Le serveur de voix a répondu : {{detail}}';
