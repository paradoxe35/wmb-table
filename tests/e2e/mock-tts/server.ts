import { readFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join, resolve } from 'node:path';
import { encodeWav } from '../../../src/main/services/tts/wav';
import { parseMp3Frames } from '../../../src/main/services/tts/mp3';

/**
 * A small OpenAI-compatible voice server: `POST /v1/audio/speech` answers with a tone whose
 * length follows the text, so a reading moves on at a natural pace.
 */

export interface MockTtsVoice {
    id: string;
    name?: string;
    language?: string;
    type?: 'builtin' | 'cloned';
    created_at?: number;
}

/** A form field as received: text, or a file with its name, type and size. */
export type MockFormField = string | { fileName: string; type: string; size: number };

export interface MockTtsRequest {
    method: string;
    path: string;
    authorization: string | null;
    body?: Record<string, unknown>;
    form?: Record<string, MockFormField>;
}

export interface MockTtsServerOptions {
    /** Required bearer key; no key means the server is open. */
    apiKey?: string;
    format?: 'mp3' | 'wav';
    models?: string[];
    voices?: MockTtsVoice[];
    /** The list shape of `/audio/voices`: OpenAI's `data`, or `voices`. */
    voiceListShape?: 'data' | 'voices';
    /**
     * Voice cloning as OpenAI does it (`consent`: consent recording first), as a self-hosted
     * server may run it (`open`: no consent needed), or not at all (`none`, the default).
     */
    cloning?: 'none' | 'consent' | 'open';
    /** Endpoints that answer 404, as on a server that lacks them. */
    missing?: string[];
    port?: number;
}

export interface MockTtsServer {
    baseUrl: string;
    requests: MockTtsRequest[];
    /** Voices cloned so far, as the server lists them. */
    clonedVoices: MockTtsVoice[];
    close(): Promise<void>;
}

const SAMPLE_RATE = 24_000;
const MS_PER_CHAR = 45;
const MIN_MS = 400;
const MAX_MS = 6_000;
const repoRoot = resolve(import.meta.dirname, '../../..');

export const MOCK_TTS_MODELS = ['pocket-tts', 'tts-1'];
export const MOCK_TTS_VOICES: MockTtsVoice[] = [
    { id: 'fr_anne', name: 'Anne', language: 'fr' },
    { id: 'fr_paul', name: 'Paul', language: 'fr-FR' },
    { id: 'en_mary', name: 'Mary', language: 'en' },
];

function speechMs(text: string): number {
    return Math.max(MIN_MS, Math.min(MAX_MS, text.length * MS_PER_CHAR));
}

export function toneWav(ms: number): Buffer {
    const samples = new Float32Array(Math.round((ms / 1000) * SAMPLE_RATE));
    for (let i = 0; i < samples.length; i++) {
        samples[i] = 0.2 * Math.sin((2 * Math.PI * 330 * i) / SAMPLE_RATE);
    }
    return encodeWav(samples, SAMPLE_RATE);
}

let fixtureMp3: { buffer: Buffer; frames: ReturnType<typeof parseMp3Frames> } | null = null;

/** Whole frames of a real recording, about as long as asked. */
export function speechMp3(ms: number): Buffer {
    if (!fixtureMp3) {
        const buffer = readFileSync(join(repoRoot, 'resources/tts/francois-lepicard-voice.mp3'));
        fixtureMp3 = { buffer, frames: parseMp3Frames(buffer) };
    }
    const { buffer, frames } = fixtureMp3;
    const frameMs = (frames[0].sampleCount / 44_100) * 1000;
    const start = Math.min(200, frames.length - 1);
    const picked = frames.slice(start, start + Math.max(1, Math.round(ms / frameMs)));
    return Buffer.concat(picked.map((f) => buffer.subarray(f.offset, f.offset + f.byteLength)));
}

export const MOCK_CONSENT_PHRASES = [
    { language: 'fr', text: "Je, soussigné, autorise la création d'une voix à partir de ma voix." },
    { language: 'en', text: 'I, the speaker, consent to a voice being created from my voice.' },
];

async function readForm(
    req: IncomingMessage,
    raw: Buffer,
): Promise<{ fields: Record<string, MockFormField>; form: FormData }> {
    const form = await new Request('http://x', {
        method: 'POST',
        headers: { 'content-type': req.headers['content-type'] ?? '' },
        body: new Uint8Array(raw),
    }).formData();
    const fields: Record<string, MockFormField> = {};
    for (const [key, value] of form.entries()) {
        fields[key] =
            typeof value === 'string'
                ? value
                : { fileName: value.name, type: value.type, size: value.size };
    }
    return { fields, form };
}

async function readBody(req: IncomingMessage): Promise<Buffer> {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    return Buffer.concat(chunks);
}

function sendJson(res: ServerResponse, status: number, json: unknown): void {
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(json));
}

function openAiError(res: ServerResponse, status: number, message: string): void {
    sendJson(res, status, { error: { message, type: 'invalid_request_error' } });
}

export async function startMockTtsServer(
    options: MockTtsServerOptions = {},
): Promise<MockTtsServer> {
    const requests: MockTtsRequest[] = [];
    const voices = options.voices ?? MOCK_TTS_VOICES;
    const models = options.models ?? MOCK_TTS_MODELS;
    const format = options.format ?? 'wav';
    const cloning = options.cloning ?? 'none';
    const builtins = voices.map((voice) => ({ ...voice, type: 'builtin' as const }));
    const clonedVoices: MockTtsVoice[] = [];
    const consents = new Set<string>();
    let nextId = 1;

    function handleCloning(
        method: string,
        path: string,
        form: Record<string, MockFormField> | undefined,
        res: ServerResponse,
    ): boolean {
        if (method === 'GET' && path === '/v1/audio/consent_phrases') {
            if (cloning === 'open') {
                sendJson(res, 200, { object: 'list', consent_required: false, data: [] });
            } else {
                sendJson(res, 200, { object: 'list', data: MOCK_CONSENT_PHRASES });
            }
            return true;
        }
        if (method === 'POST' && path === '/v1/audio/voice_consents') {
            if (typeof form?.name !== 'string' || typeof form.language !== 'string') {
                openAiError(res, 400, 'name and language are required');
            } else if (typeof form.recording !== 'object') {
                openAiError(res, 400, 'recording is required');
            } else {
                const id = `cons_${nextId++}`;
                consents.add(id);
                sendJson(res, 200, {
                    id,
                    object: 'audio.voice_consent',
                    name: form.name,
                    language: form.language,
                    created_at: 1_700_000_000,
                });
            }
            return true;
        }
        if (method === 'POST' && path === '/v1/audio/voices') {
            const consent = form?.consent;
            if (typeof form?.name !== 'string' || typeof form.audio_sample !== 'object') {
                openAiError(res, 400, 'name and audio_sample are required');
            } else if (
                cloning === 'consent' &&
                !(typeof consent === 'string' && consents.has(consent))
            ) {
                openAiError(res, 400, 'A valid consent is required');
            } else {
                const voice: MockTtsVoice = {
                    id: `voice_${nextId++}`,
                    name: form.name,
                    language: typeof form.language === 'string' ? form.language : undefined,
                    type: 'cloned',
                    created_at: 1_700_000_000,
                };
                clonedVoices.push(voice);
                sendJson(res, 200, { ...voice, object: 'audio.voice', type: 'audio_sample' });
            }
            return true;
        }
        const deleted = method === 'DELETE' && path.match(/^\/v1\/audio\/voices\/(.+)$/);
        if (deleted) {
            const id = decodeURIComponent(deleted[1]);
            const index = clonedVoices.findIndex((voice) => voice.id === id);
            if (index < 0) {
                openAiError(res, 404, `Voice ${id} not found`);
            } else {
                clonedVoices.splice(index, 1);
                sendJson(res, 200, { id, object: 'audio.voice.deleted', deleted: true });
            }
            return true;
        }
        return false;
    }

    const server = createServer(async (req, res) => {
        const path = new URL(req.url ?? '/', 'http://x').pathname;
        const method = req.method ?? 'GET';
        const raw = await readBody(req);
        let body: Record<string, unknown> | undefined;
        let form: Record<string, MockFormField> | undefined;
        if (req.headers['content-type']?.startsWith('application/json')) {
            body = JSON.parse(raw.toString('utf8') || '{}');
        }
        if (req.headers['content-type']?.startsWith('multipart/form-data')) {
            form = (await readForm(req, raw)).fields;
        }
        requests.push({
            method,
            path,
            authorization: req.headers.authorization ?? null,
            body,
            form,
        });

        if (options.missing?.includes(path)) return openAiError(res, 404, 'Not Found');
        if (options.apiKey && req.headers.authorization !== `Bearer ${options.apiKey}`) {
            return openAiError(res, 401, 'Incorrect API key provided');
        }

        if (method === 'GET' && path === '/v1/models') {
            return sendJson(res, 200, {
                object: 'list',
                data: models.map((id) => ({ id, object: 'model', owned_by: 'mock' })),
            });
        }
        if (method === 'GET' && path === '/v1/audio/voices') {
            const listed = cloning === 'none' ? voices : [...builtins, ...clonedVoices];
            return sendJson(res, 200, { [options.voiceListShape ?? 'voices']: listed });
        }
        if (cloning !== 'none') {
            const handled = handleCloning(method, path, form, res);
            if (handled) return;
        }
        if (method === 'POST' && path === '/v1/audio/speech') {
            const text = typeof body?.input === 'string' ? body.input : '';
            const voice = body?.voice;
            if (!text.trim()) return openAiError(res, 400, 'Input is empty');
            if (typeof voice === 'string' && voice.startsWith('missing')) {
                return openAiError(res, 404, `Voice ${voice} not found`);
            }
            const customId = typeof voice === 'object' ? (voice as { id?: string }).id : undefined;
            if (customId !== undefined && !clonedVoices.some((v) => v.id === customId)) {
                return openAiError(res, 404, `Voice ${customId} not found`);
            }
            const audio = format === 'mp3' ? speechMp3(speechMs(text)) : toneWav(speechMs(text));
            res.writeHead(200, { 'Content-Type': format === 'mp3' ? 'audio/mpeg' : 'audio/wav' });
            return res.end(audio);
        }
        return openAiError(res, 404, 'Not Found');
    });

    await new Promise<void>((done) => server.listen(options.port ?? 0, '127.0.0.1', done));
    const { port } = server.address() as AddressInfo;
    return {
        baseUrl: `http://127.0.0.1:${port}/v1`,
        requests,
        clonedVoices,
        close: () =>
            new Promise<void>((done) => {
                server.closeAllConnections();
                server.close(() => done());
            }),
    };
}
