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
}

export interface MockTtsRequest {
    method: string;
    path: string;
    authorization: string | null;
    body?: Record<string, unknown>;
}

export interface MockTtsServerOptions {
    /** Required bearer key; no key means the server is open. */
    apiKey?: string;
    format?: 'mp3' | 'wav';
    models?: string[];
    voices?: MockTtsVoice[];
    /** The list shape of `/audio/voices`: OpenAI's `data`, or `voices`. */
    voiceListShape?: 'data' | 'voices';
    /** Endpoints that answer 404, as on a server that lacks them. */
    missing?: string[];
    port?: number;
}

export interface MockTtsServer {
    baseUrl: string;
    requests: MockTtsRequest[];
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

    const server = createServer(async (req, res) => {
        const path = new URL(req.url ?? '/', 'http://x').pathname;
        const method = req.method ?? 'GET';
        const raw = await readBody(req);
        let body: Record<string, unknown> | undefined;
        if (req.headers['content-type']?.startsWith('application/json')) {
            body = JSON.parse(raw.toString('utf8') || '{}');
        }
        requests.push({ method, path, authorization: req.headers.authorization ?? null, body });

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
            return sendJson(res, 200, { [options.voiceListShape ?? 'voices']: voices });
        }
        if (method === 'POST' && path === '/v1/audio/speech') {
            const text = typeof body?.input === 'string' ? body.input : '';
            const voice = body?.voice;
            if (!text.trim()) return openAiError(res, 400, 'Input is empty');
            if (typeof voice === 'string' && voice.startsWith('missing')) {
                return openAiError(res, 404, `Voice ${voice} not found`);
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
        close: () =>
            new Promise<void>((done) => {
                server.closeAllConnections();
                server.close(() => done());
            }),
    };
}
