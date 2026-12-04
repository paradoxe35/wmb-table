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

function isOfficialServer(url: string): boolean {
    const parsed = new URL(url);
    const path = parsed.pathname.toLowerCase();
    return parsed.origin === OPENAI_ORIGIN && ['/', '/v1'].includes(path);
}

/**
 * Which server the settings ask about. The OpenAI key is never sent by the renderer: main reads
 * the saved one, so no caller can pair it with a custom address.
 */
export type OpenAiServerTarget =
    { kind: 'official' } | { kind: 'custom'; baseUrl: string; serverApiKey?: string };

export function openAiServerConnection(
    target: OpenAiServerTarget,
    saved: TtsProviderSettings,
): OpenAiTtsConnection {
    if (target.kind === 'official') return resolveOpenAiTtsConnection({ apiKey: saved.apiKey });
    const connection = resolveOpenAiTtsConnection(target);
    if (!connection.custom) {
        throw new Error("Cette URL n'est pas valide.");
    }
    return connection;
}

export const TTS_CLONE_MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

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
    cloningUnsupported: 'Ce serveur de voix ne permet pas de cloner des voix.',
    cloningNotEnabled: "Le clonage de voix n'est pas activé pour ce compte OpenAI.",
} as const;

/** Prefix of a server's own error text; the renderer shows it with `TTS_SERVER_REPLY_KEY`. */
export const TTS_SERVER_REPLY_PREFIX = 'Le serveur de voix a répondu : ';
export const TTS_SERVER_REPLY_KEY = 'Le serveur de voix a répondu : {{detail}}';
