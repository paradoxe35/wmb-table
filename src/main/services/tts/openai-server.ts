import { fetchWithRetry, RetryableError, isRetryableError } from '@main/lib/network-retry';
import {
    TTS_SERVER_ERRORS,
    TTS_SERVER_REPLY_PREFIX,
    type OpenAiServerCatalog,
    type OpenAiServerModel,
    type OpenAiTtsConnection,
} from '@shared/openai-tts-server';
import { normalizeLanguageCode, type TtsVoice } from '@shared/tts.types';

const CATALOG_TIMEOUT_MS = 10_000;
const MAX_DETAIL_LENGTH = 200;
const MIN_SPEED = 0.25;
const MAX_SPEED = 4;

export interface SpeechBody {
    model: string;
    input: string;
    /** A cloned voice goes as `{ id }`, as OpenAI asks for custom voices. */
    voice: string | { id: string };
    speed: number;
}

export function authHeaders(connection: OpenAiTtsConnection): Record<string, string> {
    return connection.apiKey ? { Authorization: `Bearer ${connection.apiKey}` } : {};
}

export function speechRequest(
    connection: OpenAiTtsConnection,
    body: SpeechBody,
): { url: string; init: RequestInit } {
    return {
        url: `${connection.baseUrl}/audio/speech`,
        init: {
            method: 'POST',
            headers: { ...authHeaders(connection), 'Content-Type': 'application/json' },
            body: JSON.stringify({
                ...body,
                response_format: 'mp3',
                speed: Math.max(MIN_SPEED, Math.min(MAX_SPEED, body.speed)),
            }),
        },
    };
}

export function listItems(json: unknown, ...keys: string[]): unknown[] {
    if (Array.isArray(json)) return json;
    if (!json || typeof json !== 'object') return [];
    for (const key of keys) {
        const items = (json as Record<string, unknown>)[key];
        if (Array.isArray(items)) return items;
    }
    return [];
}

function field(item: unknown, key: string): unknown {
    return item && typeof item === 'object' ? (item as Record<string, unknown>)[key] : undefined;
}

export function stringField(item: unknown, key: string): string | undefined {
    const value = field(item, key);
    return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

export function itemId(item: unknown): string | undefined {
    if (typeof item === 'string') return item.trim() || undefined;
    return stringField(item, 'id');
}

function parseModel(item: unknown, id: string): OpenAiServerModel {
    const language = stringField(item, 'language');
    const aliasOf = stringField(item, 'alias_of');
    const defaultVoice = stringField(item, 'default_voice');
    const voiceCloning = field(item, 'voice_cloning');
    return {
        id,
        ...(language ? { language: normalizeLanguageCode(language) } : {}),
        ...(aliasOf ? { aliasOf } : {}),
        ...(defaultVoice ? { defaultVoice } : {}),
        ...(typeof voiceCloning === 'boolean' ? { voiceCloning } : {}),
    };
}

export function parseModelList(json: unknown): OpenAiServerModel[] {
    const models: OpenAiServerModel[] = [];
    for (const item of listItems(json, 'data', 'models')) {
        const id = itemId(item);
        if (!id || models.some((model) => model.id === id)) continue;
        models.push(parseModel(item, id));
    }
    return models;
}

const CLONED_VOICE_TYPES = new Set(['cloned', 'audio_sample', 'custom']);
const GENDERS = new Set<TtsVoice['gender']>(['male', 'female', 'neutral']);

function isClonedType(type: string | undefined): boolean {
    return CLONED_VOICE_TYPES.has(type?.toLowerCase() ?? '');
}

function parseGender(item: unknown): Pick<TtsVoice, 'gender'> {
    const gender = stringField(item, 'gender')?.toLowerCase() as TtsVoice['gender'];
    return GENDERS.has(gender) ? { gender } : {};
}

function parseVoiceModels(item: unknown): Pick<TtsVoice, 'models'> {
    const models = field(item, 'models');
    if (!Array.isArray(models)) return {};
    const ids = models.filter((id): id is string => typeof id === 'string' && id.trim() !== '');
    return ids.length > 0 ? { models: ids } : {};
}

export function parseVoiceList(json: unknown): TtsVoice[] {
    const voices: TtsVoice[] = [];
    for (const item of listItems(json, 'voices', 'data')) {
        const id = itemId(item);
        if (!id || voices.some((voice) => voice.id === id)) continue;
        const language = stringField(item, 'language');
        voices.push({
            id,
            name: stringField(item, 'name') ?? id,
            languageCodes: language ? [normalizeLanguageCode(language)] : [],
            ...parseGender(item),
            ...(isClonedType(stringField(item, 'type')) ? { isCloned: true } : {}),
            ...parseVoiceModels(item),
        });
    }
    return voices;
}

export function parseJsonOrNull(text: string): unknown {
    try {
        return JSON.parse(text);
    } catch {
        return null;
    }
}

function serverDetail(body: string): string {
    const json = parseJsonOrNull(body) as {
        error?: { message?: unknown } | string;
        detail?: unknown;
    } | null;
    const error = json?.error;
    const detail = (typeof error === 'object' ? error?.message : error) ?? json?.detail;
    return typeof detail === 'string' ? detail.trim() : body.trim();
}

export function httpFailureMessage(status: number, body: string): string {
    if (status === 401 || status === 403) return TTS_SERVER_ERRORS.auth;
    if (status === 404) return TTS_SERVER_ERRORS.notFound;
    const detail = serverDetail(body).slice(0, MAX_DETAIL_LENGTH) || `HTTP ${status}`;
    return `${TTS_SERVER_REPLY_PREFIX}${detail}`;
}

/** A server that is down or too slow, said plainly; still retryable for the prefetch window. */
export function transportFailure(error: unknown): Error {
    if (error instanceof Error && error.name === 'TimeoutError') {
        return new RetryableError(TTS_SERVER_ERRORS.timeout);
    }
    if (isRetryableError(error)) return new RetryableError(TTS_SERVER_ERRORS.unreachable);
    return error instanceof Error ? error : new Error(String(error));
}

export function detectAudioMimeType(contentType: string | null, bytes: Uint8Array): string {
    const type = (contentType ?? '').split(';')[0].trim().toLowerCase();
    if (['audio/wav', 'audio/x-wav', 'audio/wave', 'audio/vnd.wave'].includes(type)) {
        return 'audio/wav';
    }
    if (['audio/mpeg', 'audio/mp3'].includes(type)) return 'audio/mp3';
    const head = Buffer.from(bytes.subarray(0, 4)).toString('latin1');
    if (head === 'RIFF') return 'audio/wav';
    return 'audio/mp3';
}

export async function callServer(
    connection: OpenAiTtsConnection,
    path: string,
    init: RequestInit = {},
    timeoutMs = CATALOG_TIMEOUT_MS,
): Promise<Response> {
    try {
        return await fetchWithRetry(
            `${connection.baseUrl}${path}`,
            { ...init, headers: { ...authHeaders(connection), ...init.headers } },
            { label: `OpenAI-compatible ${init.method ?? 'GET'} ${path}`, retries: 0, timeoutMs },
        );
    } catch (error) {
        throw transportFailure(error);
    }
}

export async function getJson(connection: OpenAiTtsConnection, path: string): Promise<unknown> {
    const response = await callServer(connection, path);
    if ([404, 405, 501].includes(response.status)) return null;
    if (!response.ok) {
        throw new Error(httpFailureMessage(response.status, await response.text().catch(() => '')));
    }
    return response.json().catch(() => null);
}

/**
 * Models and voices a server lists. An endpoint it lacks gives an empty list; a server that
 * cannot be reached, or refuses the key, fails the whole listing.
 */
export async function fetchServerCatalog(
    connection: OpenAiTtsConnection,
): Promise<OpenAiServerCatalog> {
    const [models, voices] = await Promise.allSettled([
        getJson(connection, '/models'),
        getJson(connection, '/audio/voices'),
    ]);
    const failures = [models, voices].filter((result) => result.status === 'rejected');
    const refused = failures.find((f) => (f.reason as Error).message === TTS_SERVER_ERRORS.auth);
    if (refused) throw refused.reason;
    if (failures.length === 2) throw failures[0].reason;
    return {
        models: models.status === 'fulfilled' ? parseModelList(models.value) : [],
        voices: voices.status === 'fulfilled' ? parseVoiceList(voices.value) : [],
    };
}
