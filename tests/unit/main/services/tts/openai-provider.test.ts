import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TTS_SERVER_ERRORS } from '@shared/openai-tts-server';
import { POCKET_MODELS_JSON, POCKET_VOICES_JSON } from '../../../../helpers/pocket-tts-fixture';

vi.mock('electron-log', () => ({
    default: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('@main/services/tts/silence', () => ({
    trimMp3Silence: vi.fn(async (r: unknown) => r),
    trimWavSilence: vi.fn(async (r: unknown) => ({ ...(r as object), trimmed: 'wav' })),
}));

const { OpenAiProvider } = await import('@main/services/tts/openai.provider');

interface Call {
    url: string;
    method: string;
    headers: Record<string, string>;
    body?: Record<string, unknown>;
}

const calls: Call[] = [];
let routes: Record<string, () => Response> = {};

function mp3Response(): Response {
    return new Response(new Uint8Array([0xff, 0xfb, 0x90, 0x00]), {
        headers: { 'Content-Type': 'audio/mpeg' },
    });
}

beforeEach(() => {
    calls.length = 0;
    routes = {};
    vi.stubGlobal(
        'fetch',
        vi.fn(async (url: string, init: RequestInit = {}) => {
            calls.push({
                url,
                method: init.method ?? 'GET',
                headers: (init.headers ?? {}) as Record<string, string>,
                body: typeof init.body === 'string' ? JSON.parse(init.body) : undefined,
            });
            const route = routes[`${init.method ?? 'GET'} ${url}`];
            return route ? route() : new Response('not found', { status: 404 });
        }),
    );
});

afterEach(() => {
    vi.unstubAllGlobals();
});

const LOCAL = 'http://127.0.0.1:8000/v1';

describe('OpenAiProvider server address', () => {
    it('reads from api.openai.com with the OpenAI key by default', async () => {
        routes['POST https://api.openai.com/v1/audio/speech'] = mp3Response;
        const provider = new OpenAiProvider();
        provider.setConfig({ apiKey: 'sk-official' });

        const result = await provider.synthesize({ text: 'Bonjour', language: 'fr' });

        expect(calls[0].url).toBe('https://api.openai.com/v1/audio/speech');
        expect(calls[0].headers.Authorization).toBe('Bearer sk-official');
        expect(calls[0].body).toMatchObject({ model: 'gpt-4o-mini-tts', voice: 'nova' });
        expect(result.mimeType).toBe('audio/mp3');
    });

    it('still asks for the OpenAI key on the official server', async () => {
        const provider = new OpenAiProvider();
        provider.setConfig({});
        await expect(provider.synthesize({ text: 'a', language: 'fr' })).rejects.toThrow(
            "La clé API OpenAI n'est pas configurée.",
        );
        expect(await provider.checkCompatibility('fr')).toEqual({
            supported: false,
            reason: 'not_configured',
        });
    });

    it('reads from OpenAI only, even with an address left in older settings', async () => {
        routes['POST https://api.openai.com/v1/audio/speech'] = mp3Response;
        const provider = new OpenAiProvider('official');
        provider.setConfig({ apiKey: 'sk-official', baseUrl: LOCAL });

        await provider.synthesize({ text: 'a', language: 'fr' });

        expect(calls.map((call) => call.url)).toEqual(['https://api.openai.com/v1/audio/speech']);
        expect(provider.type).toBe('openai');
    });

    it('sends no Authorization header to a compatible server without a key', async () => {
        routes[`POST ${LOCAL}/audio/speech`] = mp3Response;
        const provider = new OpenAiProvider('compatible');
        provider.setConfig({ baseUrl: LOCAL, voiceId: 'v', model: 'm' });

        await provider.synthesize({ text: 'Bonjour', language: 'fr' });

        expect(provider.type).toBe('openai-compatible');
        expect(calls.every((call) => call.url.startsWith(LOCAL))).toBe(true);
        expect(calls.some((call) => call.url === `${LOCAL}/audio/speech`)).toBe(true);
        expect(calls.every((call) => call.headers.Authorization === undefined)).toBe(true);
    });

    it('is not configured until a compatible server has an address', async () => {
        const provider = new OpenAiProvider('compatible');
        provider.setConfig({ apiKey: 'k' });

        expect(await provider.checkCompatibility('fr')).toEqual({
            supported: false,
            reason: 'not_configured',
        });
        await expect(provider.synthesize({ text: 'a', language: 'fr' })).rejects.toThrow(
            TTS_SERVER_ERRORS.notConfigured,
        );
        expect(calls).toHaveLength(0);
    });

    it('sends its own key to the compatible server', async () => {
        routes[`POST ${LOCAL}/audio/speech`] = mp3Response;
        const provider = new OpenAiProvider('compatible');
        provider.setConfig({ baseUrl: LOCAL, apiKey: 'local' });

        await provider.synthesize({ text: 'a', language: 'fr', voiceId: 'v', model: 'm' });

        const speech = calls.find((call) => call.url === `${LOCAL}/audio/speech`);
        expect(speech?.headers.Authorization).toBe('Bearer local');
        expect(calls.every((call) => call.headers.Authorization === 'Bearer local')).toBe(true);
    });

    it('does not need a key for a custom server', async () => {
        routes[`POST ${LOCAL}/audio/speech`] = mp3Response;
        const provider = new OpenAiProvider('compatible');
        provider.setConfig({ baseUrl: LOCAL, voiceId: 'v', model: 'm' });

        expect(await provider.checkCompatibility('fr')).toEqual({ supported: true });
        await expect(provider.synthesize({ text: 'a', language: 'fr' })).resolves.toBeTruthy();
        expect((await provider.getInfo()).requiresApiKey).toBe(false);
    });

    it('uses the first listed model, and a listed voice of the language, when none is chosen', async () => {
        routes[`GET ${LOCAL}/models`] = () => Response.json({ data: [{ id: 'kokoro' }] });
        routes[`GET ${LOCAL}/audio/voices`] = () =>
            Response.json({
                voices: [
                    { id: 'en_a', language: 'en' },
                    { id: 'fr_b', language: 'fr' },
                ],
            });
        routes[`POST ${LOCAL}/audio/speech`] = mp3Response;
        const provider = new OpenAiProvider('compatible');
        provider.setConfig({ baseUrl: LOCAL });

        await provider.synthesize({ text: 'a', language: 'fr' });
        expect(calls.at(-1)?.body).toMatchObject({ model: 'kokoro', voice: 'fr_b' });

        await provider.synthesize({ text: 'a', language: 'de' });
        expect(calls.at(-1)?.body).toMatchObject({ model: 'kokoro', voice: 'en_a' });
        expect(await provider.effectiveVoiceId(undefined, 'fr')).toBe('fr_b');
        expect(await provider.effectiveVoiceId('chosen', 'fr')).toBe('chosen');
    });

    it('keeps a wav answer as wav and trims it as wav', async () => {
        routes[`POST ${LOCAL}/audio/speech`] = () =>
            new Response(Buffer.from('RIFF\0\0\0\0WAVE'), {
                headers: { 'Content-Type': 'audio/wav' },
            });
        const provider = new OpenAiProvider('compatible');
        provider.setConfig({ baseUrl: LOCAL, voiceId: 'v', model: 'm' });

        const result = await provider.synthesize({ text: 'a', language: 'fr' });
        expect(result.mimeType).toBe('audio/wav');
        expect(await provider.trimSilence(result)).toMatchObject({ trimmed: 'wav' });
    });

    it('explains a refused key from a custom server', async () => {
        routes[`POST ${LOCAL}/audio/speech`] = () => new Response('no', { status: 401 });
        const provider = new OpenAiProvider('compatible');
        provider.setConfig({ baseUrl: LOCAL, voiceId: 'v', model: 'm' });

        await expect(provider.synthesize({ text: 'a', language: 'fr' })).rejects.toThrow(
            TTS_SERVER_ERRORS.auth,
        );
    });

    it('explains a custom server that is not running', async () => {
        vi.stubGlobal(
            'fetch',
            vi.fn(async () => {
                throw Object.assign(new TypeError('fetch failed'), {
                    cause: Object.assign(new Error('refused'), { code: 'ECONNREFUSED' }),
                });
            }),
        );
        const provider = new OpenAiProvider('compatible');
        provider.setConfig({ baseUrl: LOCAL, voiceId: 'v', model: 'm' });

        await expect(provider.synthesize({ text: 'a', language: 'fr' })).rejects.toThrow(
            TTS_SERVER_ERRORS.unreachable,
        );
    }, 15_000);
});

describe('OpenAiProvider voice and model for the document language', () => {
    beforeEach(() => {
        routes[`GET ${LOCAL}/models`] = () => Response.json(POCKET_MODELS_JSON);
        routes[`GET ${LOCAL}/audio/voices`] = () => Response.json(POCKET_VOICES_JSON);
        routes[`POST ${LOCAL}/audio/speech`] = mp3Response;
    });

    const spoken = () => calls.filter((c) => c.method === 'POST').map((c) => c.body);

    it.each([
        ['jane, an English voice that also reads French', { voiceId: 'jane' }, 'french', 'jane'],
        ['michael', { voiceId: 'michael' }, 'french', 'michael'],
        ['a voice the server does not list', { voiceId: 'typed' }, 'french', 'typed'],
        ['a cloned voice', { voiceId: 'papa' }, 'french', { id: 'papa' }],
        ['a model of another language', { model: 'english' }, 'english', 'alba'],
        ['an alias model', { model: 'tts-1' }, 'tts-1', 'alba'],
    ])('reads French with %s the reader chose', async (_label, choice, model, voice) => {
        const provider = new OpenAiProvider('compatible');
        provider.setConfig({ baseUrl: LOCAL, ...choice });

        await provider.synthesize({ text: 'Bonjour', language: 'fr' });

        expect(spoken()[0]).toMatchObject({ model, voice });
    });

    it('reads French content with jane when jane is chosen', async () => {
        const provider = new OpenAiProvider('compatible');
        provider.setConfig({ baseUrl: LOCAL, voiceId: 'jane' });

        await provider.synthesize({ text: 'Bonjour', language: 'fr' });
        await provider.previewVoice({ text: 'Bonjour', language: 'fr' });
        expect(await provider.effectiveVoiceId('jane', 'fr')).toBe('jane');

        expect(spoken()).toEqual([
            expect.objectContaining({ voice: 'jane', model: 'french' }),
            expect.objectContaining({ voice: 'jane', model: 'french' }),
        ]);
    });

    it('previews the voice it is asked for, over the saved one', async () => {
        const provider = new OpenAiProvider('compatible');
        provider.setConfig({ baseUrl: LOCAL, voiceId: 'estelle' });

        await provider.previewVoice({ text: 'Bonjour', language: 'fr', voiceId: 'michael' });

        expect(spoken()[0]).toMatchObject({ voice: 'michael', model: 'french' });
    });

    it('reads with the chosen model, even one of another language', async () => {
        const provider = new OpenAiProvider('compatible');
        provider.setConfig({ baseUrl: LOCAL, model: 'tts-1', voiceId: 'jane' });

        await provider.synthesize({ text: 'Bonjour', language: 'fr' });

        expect(spoken()[0]).toMatchObject({ voice: 'jane', model: 'tts-1' });
    });

    it('reads each language with its own model and default voice when none is chosen', async () => {
        const provider = new OpenAiProvider('compatible');
        provider.setConfig({ baseUrl: LOCAL });

        await provider.synthesize({ text: 'Bonjour', language: 'fr' });
        await provider.synthesize({ text: 'Hello', language: 'en' });
        await provider.synthesize({ text: 'Habari', language: 'sw' });

        expect(spoken()).toEqual([
            expect.objectContaining({ model: 'french', voice: 'estelle' }),
            expect.objectContaining({ model: 'english', voice: 'alba' }),
            expect.objectContaining({ model: 'africa-swh', voice: 'swh' }),
        ]);
        expect(await provider.effectiveVoiceId(undefined, 'fr')).toBe('estelle');
    });

    it('keys the cache by the model each language really uses', async () => {
        const provider = new OpenAiProvider('compatible');
        const cfg = { baseUrl: LOCAL };
        provider.setConfig(cfg);
        expect(await provider.cacheModelKey(cfg, 'fr')).toBe(`french@${LOCAL}`);
        expect(await provider.cacheModelKey(cfg, 'en')).toBe(`english@${LOCAL}`);
        expect(await provider.cacheModelKey({ ...cfg, model: 'tts-1' }, 'fr')).toBe(
            `tts-1@${LOCAL}`,
        );
    });

    it('lists the real models only, not the aliases', async () => {
        const provider = new OpenAiProvider('compatible');
        provider.setConfig({ baseUrl: LOCAL });
        await provider.listServerCatalog({ baseUrl: LOCAL, custom: true });

        const info = await provider.getInfo();

        expect(info.availableModels).toEqual(['english', 'french', 'africa-swh']);
    });
});

describe('OpenAiProvider lookups while reading', () => {
    it('does not wait long for the server lists when the model and voice are set', async () => {
        routes[`GET ${LOCAL}/models`] = () => new Promise<Response>(() => {}) as never;
        const provider = new OpenAiProvider('compatible');
        const cfg = { baseUrl: LOCAL, model: 'french', voiceId: 'jane' };
        provider.setConfig(cfg);

        const outcome = await Promise.race([
            provider.resolveConfigForLanguage('fr', cfg).catch(() => 'not looked up'),
            new Promise((done) => setTimeout(() => done('waited'), 3_000)),
        ]);

        expect(outcome).toBe('not looked up');
    });

    it('switches as soon as the lists are known', async () => {
        routes[`GET ${LOCAL}/models`] = () => Response.json(POCKET_MODELS_JSON);
        routes[`GET ${LOCAL}/audio/voices`] = () => Response.json(POCKET_VOICES_JSON);
        const provider = new OpenAiProvider('compatible');
        const cfg = { baseUrl: LOCAL, model: 'french', voiceId: 'jane' };
        provider.setConfig(cfg);
        await provider.listServerCatalog({ baseUrl: LOCAL, custom: true });

        expect(await provider.resolveConfigForLanguage('en', cfg)).toEqual({ model: 'english' });
    });

    it('asks a server that is down only once in a short while', async () => {
        const down = () => {
            throw new TypeError('fetch failed');
        };
        routes[`GET ${LOCAL}/models`] = down;
        routes[`GET ${LOCAL}/audio/voices`] = down;
        const provider = new OpenAiProvider('compatible');
        const cfg = { baseUrl: LOCAL };
        provider.setConfig(cfg);

        await expect(provider.resolveConfigForLanguage('fr', cfg)).rejects.toThrow();
        await expect(provider.resolveConfigForLanguage('fr', cfg)).rejects.toThrow();

        const lookups = calls.filter((call) => call.url === `${LOCAL}/models`);
        expect(lookups).toHaveLength(1);
    });
});

describe('OpenAiProvider cache model key', () => {
    it('keeps the saved model as the key on OpenAI, so cached audio stays valid', async () => {
        const provider = new OpenAiProvider();
        expect(await provider.cacheModelKey({ apiKey: 'sk' })).toBe('');
        expect(await provider.cacheModelKey({ apiKey: 'sk', model: 'tts-1' })).toBe('tts-1');
        expect(calls).toHaveLength(0);
    });

    it('names the model a custom server really uses, and the server', async () => {
        let models = ['kokoro'];
        routes[`GET ${LOCAL}/models`] = () => Response.json({ data: models.map((id) => ({ id })) });
        const provider = new OpenAiProvider('compatible');
        const cfg = { baseUrl: LOCAL };
        provider.setConfig(cfg);

        const first = await provider.cacheModelKey(cfg);
        expect(first).toBe(`kokoro@${LOCAL}`);
        expect(await provider.cacheModelKey({ ...cfg, model: 'm2' })).toBe(`m2@${LOCAL}`);

        models = ['pocket-tts'];
        await provider.listServerCatalog({ baseUrl: LOCAL, custom: true });
        expect(await provider.cacheModelKey(cfg)).toBe(`pocket-tts@${LOCAL}`);
        expect(
            await provider.cacheModelKey({ baseUrl: 'http://192.168.1.5:8000/v1', model: 'm2' }),
        ).toBe('m2@http://192.168.1.5:8000/v1');
    });
});

describe('OpenAiProvider cloned voices', () => {
    const OFFICIAL_SPEECH = 'POST https://api.openai.com/v1/audio/speech';

    it('sends a voice cloned on OpenAI as { id }', async () => {
        routes[OFFICIAL_SPEECH] = mp3Response;
        const provider = new OpenAiProvider();
        provider.setConfig({
            apiKey: 'sk',
            voiceId: 'voice_abc',
            clonedVoices: [{ id: 'voice_abc', name: 'Papa', languageCodes: ['fr'] }],
        });

        await provider.synthesize({ text: 'a', language: 'fr' });

        expect(calls[0].body?.voice).toEqual({ id: 'voice_abc' });
        expect(await provider.listClonedVoices()).toEqual([
            { id: 'voice_abc', name: 'Papa', languageCodes: ['fr'] },
        ]);
    });

    it('keeps a built-in OpenAI voice as a string', async () => {
        routes[OFFICIAL_SPEECH] = mp3Response;
        const provider = new OpenAiProvider();
        provider.setConfig({ apiKey: 'sk', voiceId: 'marin' });

        await provider.synthesize({ text: 'a', language: 'fr' });

        expect(calls[0].body?.voice).toBe('marin');
    });

    it('sends a voice a custom server marks as cloned as { id }, and its own voices as strings', async () => {
        routes[`GET ${LOCAL}/audio/voices`] = () =>
            Response.json({
                voices: [
                    { id: 'fr_anne', type: 'builtin' },
                    { id: 'papa', type: 'cloned' },
                ],
            });
        routes[`POST ${LOCAL}/audio/speech`] = mp3Response;
        const provider = new OpenAiProvider('compatible');
        provider.setConfig({ baseUrl: LOCAL, model: 'm', voiceId: 'papa' });

        await provider.synthesize({ text: 'a', language: 'fr' });
        await provider.synthesize({ text: 'a', language: 'fr', voiceId: 'fr_anne' });

        const voices = calls.filter((c) => c.method === 'POST').map((c) => c.body?.voice);
        expect(voices).toEqual([{ id: 'papa' }, 'fr_anne']);
    });
});
