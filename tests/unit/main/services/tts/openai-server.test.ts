import { describe, expect, it, vi } from 'vitest';
import { RetryableError } from '@main/lib/network-retry';
import { TTS_SERVER_ERRORS, TTS_SERVER_REPLY_PREFIX } from '@shared/openai-tts-server';
import {
    detectAudioMimeType,
    httpFailureMessage,
    parseModelList,
    parseVoiceList,
    speechRequest,
    transportFailure,
} from '@main/services/tts/openai-server';
import { POCKET_MODELS_JSON, POCKET_VOICES_JSON } from '../../../../helpers/pocket-tts-fixture';

vi.mock('electron-log', () => ({
    default: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

const BODY = { model: 'tts-1', input: 'Bonjour', voice: 'alloy', speed: 1 };

describe('speechRequest', () => {
    it('posts to the speech path of the base URL with the key as a bearer token', () => {
        const { url, init } = speechRequest(
            { baseUrl: 'http://localhost:8000/v1', apiKey: 'local-key', custom: true },
            BODY,
        );
        expect(url).toBe('http://localhost:8000/v1/audio/speech');
        expect(init.method).toBe('POST');
        expect(init.headers).toEqual({
            Authorization: 'Bearer local-key',
            'Content-Type': 'application/json',
        });
        expect(JSON.parse(init.body as string)).toEqual({ ...BODY, response_format: 'mp3' });
    });

    it('sends no Authorization header without a key', () => {
        const { init } = speechRequest(
            { baseUrl: 'http://localhost:8000/v1', apiKey: undefined, custom: true },
            BODY,
        );
        expect(init.headers).toEqual({ 'Content-Type': 'application/json' });
    });

    it('keeps the speed inside what OpenAI accepts', () => {
        const connection = { baseUrl: 'http://x', custom: true };
        expect(
            JSON.parse(speechRequest(connection, { ...BODY, speed: 9 }).init.body as string),
        ).toMatchObject({ speed: 4 });
        expect(
            JSON.parse(speechRequest(connection, { ...BODY, speed: 0 }).init.body as string),
        ).toMatchObject({ speed: 0.25 });
    });
});

describe('parseModelList', () => {
    it('reads the OpenAI {data:[{id}]} shape', () => {
        expect(
            parseModelList({ object: 'list', data: [{ id: 'tts-1' }, { id: 'kokoro' }] }),
        ).toEqual([{ id: 'tts-1' }, { id: 'kokoro' }]);
    });

    it('reads a {models:[...]} shape and plain strings', () => {
        expect(parseModelList({ models: ['a', { id: 'b' }] })).toEqual([{ id: 'a' }, { id: 'b' }]);
    });

    it('keeps the language a model speaks, as Pocket TTS lists it', () => {
        expect(
            parseModelList({
                data: [
                    { id: 'english', language: 'en', language_name: 'English' },
                    { id: 'french', language: 'fr-FR' },
                    { id: 'africa-swh', language: 'sw' },
                    { id: 'africa-aha', language: 'aha' },
                    { id: 'tts-1' },
                ],
            }),
        ).toEqual([
            { id: 'english', language: 'en' },
            { id: 'french', language: 'fr' },
            { id: 'africa-swh', language: 'sw' },
            { id: 'africa-aha', language: 'aha' },
            { id: 'tts-1' },
        ]);
    });

    it.each([null, 'text', 42, {}, { data: 'nope' }, { data: [{ name: 'no id' }, 3, null] }])(
        'gives an empty list for %j',
        (json) => {
            expect(parseModelList(json)).toEqual([]);
        },
    );

    it('keeps what Pocket TTS says of each model: alias, cloning and default voice', () => {
        const models = parseModelList(POCKET_MODELS_JSON);
        expect(models.slice(0, 4)).toEqual([
            { id: 'english', language: 'en', defaultVoice: 'alba', voiceCloning: false },
            { id: 'french', language: 'fr', defaultVoice: 'estelle', voiceCloning: false },
            { id: 'africa-swh', language: 'sw', defaultVoice: 'swh', voiceCloning: true },
            { id: 'tts-1', aliasOf: 'english' },
        ]);
        expect(models.filter((m) => m.aliasOf).map((m) => m.id)).toContain('pocket-tts');
    });

    it('drops duplicates and blank ids', () => {
        expect(parseModelList({ data: [{ id: 'a' }, { id: ' ' }, { id: 'a' }] })).toEqual([
            { id: 'a' },
        ]);
    });
});

describe('parseVoiceList', () => {
    it('reads {voices:[...]} with id, name and language', () => {
        expect(
            parseVoiceList({
                voices: [
                    { id: 'fr_anne', name: 'Anne', language: 'fr-FR' },
                    { id: 'en_bob', language: 'en' },
                ],
            }),
        ).toEqual([
            { id: 'fr_anne', name: 'Anne', languageCodes: ['fr'] },
            { id: 'en_bob', name: 'en_bob', languageCodes: ['en'] },
        ]);
    });

    it('reads {data:[...]} and voices given as plain names', () => {
        expect(parseVoiceList({ data: ['af_bella', { id: 'x', name: '' }] })).toEqual([
            { id: 'af_bella', name: 'af_bella', languageCodes: [] },
            { id: 'x', name: 'x', languageCodes: [] },
        ]);
    });

    it('takes a three-letter language as its short code', () => {
        expect(parseVoiceList({ voices: [{ id: 'v', language: 'fra' }] })[0].languageCodes).toEqual(
            ['fr'],
        );
    });

    it('keeps the gender and the models of each Pocket TTS voice', () => {
        const voices = parseVoiceList(POCKET_VOICES_JSON);
        expect(voices.find((v) => v.id === 'jane')).toEqual({
            id: 'jane',
            name: 'Jane',
            languageCodes: ['en'],
            gender: 'female',
            models: ['english', 'french'],
        });
        expect(voices.find((v) => v.id === 'michael')?.gender).toBe('male');
        expect(voices.find((v) => v.id === 'swh')).toEqual({
            id: 'swh',
            name: 'swh',
            languageCodes: ['sw'],
            models: ['africa-swh'],
        });
    });

    it('ignores a gender or models list it cannot read', () => {
        const [voice] = parseVoiceList({ data: [{ id: 'v', gender: 'robot', models: 'english' }] });
        expect(voice).toEqual({ id: 'v', name: 'v', languageCodes: [] });
    });

    it.each([null, [], {}, { voices: {} }, { voices: [null, 1, { name: 'no id' }] }])(
        'gives an empty list for %j',
        (json) => {
            expect(parseVoiceList(json)).toEqual([]);
        },
    );
});

describe('httpFailureMessage', () => {
    it('names a refused key', () => {
        expect(httpFailureMessage(401, '')).toBe(TTS_SERVER_ERRORS.auth);
        expect(httpFailureMessage(403, 'forbidden')).toBe(TTS_SERVER_ERRORS.auth);
    });

    it('names an unknown model or voice', () => {
        expect(httpFailureMessage(404, '{"detail":"Not Found"}')).toBe(TTS_SERVER_ERRORS.notFound);
    });

    it('passes on the OpenAI {error:{message}} text', () => {
        expect(
            httpFailureMessage(400, JSON.stringify({ error: { message: 'Voice zz is unknown' } })),
        ).toBe(`${TTS_SERVER_REPLY_PREFIX}Voice zz is unknown`);
    });

    it('passes on a FastAPI {detail} text and plain text', () => {
        expect(httpFailureMessage(422, JSON.stringify({ detail: 'input too long' }))).toBe(
            `${TTS_SERVER_REPLY_PREFIX}input too long`,
        );
        expect(httpFailureMessage(500, 'Internal crash\n')).toBe(
            `${TTS_SERVER_REPLY_PREFIX}Internal crash`,
        );
    });

    it('falls back to the status when the body says nothing, and cuts a long body', () => {
        expect(httpFailureMessage(502, '')).toBe(`${TTS_SERVER_REPLY_PREFIX}HTTP 502`);
        expect(httpFailureMessage(500, 'x'.repeat(1000)).length).toBeLessThan(
            TTS_SERVER_REPLY_PREFIX.length + 250,
        );
    });
});

describe('transportFailure', () => {
    const refused = Object.assign(new TypeError('fetch failed'), {
        cause: Object.assign(new Error('connect ECONNREFUSED 127.0.0.1:8000'), {
            code: 'ECONNREFUSED',
        }),
    });

    it('names a server that is down, and keeps it retryable', () => {
        const error = transportFailure(refused);
        expect(error.message).toBe(TTS_SERVER_ERRORS.unreachable);
        expect(error).toBeInstanceOf(RetryableError);
    });

    it('names a timeout', () => {
        const timeout = new DOMException('The operation timed out.', 'TimeoutError');
        expect(transportFailure(timeout).message).toBe(TTS_SERVER_ERRORS.timeout);
    });

    it('keeps an abort as it is', () => {
        const abort = new DOMException('aborted', 'AbortError');
        expect(transportFailure(abort)).toBe(abort);
    });
});

describe('detectAudioMimeType', () => {
    const wav = Buffer.from('RIFF\0\0\0\0WAVEfmt ');
    const mp3 = Buffer.from([0xff, 0xfb, 0x90, 0x00]);
    const id3 = Buffer.from('ID3\x04');

    it('trusts a known Content-Type', () => {
        expect(detectAudioMimeType('audio/wav', mp3)).toBe('audio/wav');
        expect(detectAudioMimeType('audio/x-wav; charset=binary', mp3)).toBe('audio/wav');
        expect(detectAudioMimeType('audio/mpeg', wav)).toBe('audio/mp3');
    });

    it('looks at the bytes when the type is missing or generic', () => {
        expect(detectAudioMimeType(null, wav)).toBe('audio/wav');
        expect(detectAudioMimeType('application/octet-stream', id3)).toBe('audio/mp3');
        expect(detectAudioMimeType('', mp3)).toBe('audio/mp3');
    });
});
