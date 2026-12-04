import { afterEach, describe, expect, it, vi } from 'vitest';
import {
    consentForm,
    createClonedVoice,
    fetchVoiceCloningSupport,
    parseConsentPhrases,
    parseCreatedId,
    readConsentRequired,
    uploadBlob,
    voiceForm,
} from '@main/services/tts/openai-voice-cloning';
import { parseVoiceList } from '@main/services/tts/openai-server';
import { NO_VOICE_CLONING, TTS_SERVER_ERRORS } from '@shared/openai-tts-server';
import { POCKET_MODELS_JSON } from '../../../../helpers/pocket-tts-fixture';

vi.mock('electron-log', () => ({
    default: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

const SAMPLE = {
    audioBase64: Buffer.from('RIFF....WAVE').toString('base64'),
    mimeType: 'audio/wav',
    fileName: 'anne.wav',
};

async function fileText(form: FormData, field: string): Promise<string> {
    return (form.get(field) as File).text();
}

describe('uploadBlob', () => {
    it('keeps the bytes and the type', async () => {
        const blob = uploadBlob(SAMPLE);
        expect(blob.type).toBe('audio/wav');
        expect(await blob.text()).toBe('RIFF....WAVE');
    });

    it('sends a browser recording as plain audio/webm, which OpenAI accepts', () => {
        expect(uploadBlob({ ...SAMPLE, mimeType: 'audio/webm;codecs=opus' }).type).toBe(
            'audio/webm',
        );
    });
});

describe('consentForm', () => {
    it('has the name, language and recording OpenAI asks for', async () => {
        const form = consentForm({ name: 'Anne', language: 'fr', recording: SAMPLE });
        expect(form.get('name')).toBe('Anne');
        expect(form.get('language')).toBe('fr');
        expect((form.get('recording') as File).name).toBe('anne.wav');
        expect(await fileText(form, 'recording')).toBe('RIFF....WAVE');
    });
});

describe('voiceForm', () => {
    it('has the name, sample and consent id', async () => {
        const form = voiceForm({ name: 'Anne', sample: SAMPLE, consentId: 'cons_1' });
        expect(form.get('name')).toBe('Anne');
        expect(form.get('consent')).toBe('cons_1');
        expect((form.get('audio_sample') as File).type).toBe('audio/wav');
        expect(form.has('language')).toBe(false);
    });

    it('leaves the consent out when the server does not ask for one, and can add a language', () => {
        const form = voiceForm({ name: 'Anne', sample: SAMPLE, language: 'fr' });
        expect(form.has('consent')).toBe(false);
        expect(form.get('language')).toBe('fr');
    });
});

describe('parseConsentPhrases', () => {
    it('reads phrases as objects or plain text, with their language', () => {
        expect(
            parseConsentPhrases({
                data: [
                    { language: 'fr-FR', text: 'Je consens.' },
                    { language: 'en', phrase: 'I consent.' },
                    'Free phrase.',
                ],
            }),
        ).toEqual([
            { text: 'Je consens.', language: 'fr' },
            { text: 'I consent.', language: 'en' },
            { text: 'Free phrase.' },
        ]);
    });

    it('reads a {phrases:[...]} list and drops unusable items', () => {
        expect(
            parseConsentPhrases({ phrases: [{ text: ' ' }, 3, null, { text: 'Oui.' }] }),
        ).toEqual([{ text: 'Oui.' }]);
        expect(parseConsentPhrases(null)).toEqual([]);
    });
});

describe('readConsentRequired', () => {
    it('reads the flag a server may give', () => {
        expect(readConsentRequired({ consent_required: false })).toBe(false);
        expect(readConsentRequired({ required: true })).toBe(true);
        expect(readConsentRequired({ data: [] })).toBeUndefined();
        expect(readConsentRequired('x')).toBeUndefined();
    });
});

describe('parseCreatedId', () => {
    it('reads the id OpenAI returns, or voice_id', () => {
        expect(parseCreatedId({ id: 'voice_1', object: 'audio.voice' })).toBe('voice_1');
        expect(parseCreatedId({ voice_id: 'v2' })).toBe('v2');
        expect(parseCreatedId({ ok: true })).toBeUndefined();
    });
});

describe('parseVoiceList and cloned voices', () => {
    it('marks the voices a server says were cloned', () => {
        const voices = parseVoiceList({
            voices: [
                { id: 'fr_anne', type: 'builtin', language: 'fr' },
                { id: 'voice_1', name: 'Papa', type: 'cloned', created_at: 1 },
                { id: 'voice_2', type: 'audio_sample' },
            ],
        });
        expect(voices.map((v) => [v.id, v.isCloned ?? false])).toEqual([
            ['fr_anne', false],
            ['voice_1', true],
            ['voice_2', true],
        ]);
    });
});

describe('fetchVoiceCloningSupport', () => {
    const LOCAL = { baseUrl: 'http://127.0.0.1:8000/v1', custom: true };
    const OFFICIAL = { baseUrl: 'https://api.openai.com/v1', apiKey: 'sk', custom: false };

    function serve(routes: Record<string, () => Response>) {
        vi.stubGlobal(
            'fetch',
            vi.fn(async (url: string) => routes[url]?.() ?? new Response('', { status: 404 })),
        );
    }

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('clones without consent on a server that lists a cloned voice but has no consent phrases', async () => {
        serve({
            [`${LOCAL.baseUrl}/audio/voices`]: () =>
                Response.json({
                    voices: [
                        { id: 'a', type: 'builtin' },
                        { id: 'b', type: 'cloned' },
                    ],
                }),
        });
        expect(await fetchVoiceCloningSupport(LOCAL)).toEqual({
            supported: true,
            consentRequired: false,
            consentPhrases: [],
        });
    });

    it('hides cloning on a server that lists only its own preset voices', async () => {
        serve({
            [`${LOCAL.baseUrl}/audio/voices`]: () =>
                Response.json({
                    voices: [
                        { id: 'a', type: 'builtin' },
                        { id: 'b', type: 'preset' },
                    ],
                }),
        });
        expect((await fetchVoiceCloningSupport(LOCAL)).supported).toBe(false);
    });

    it.each([{}, { hello: 'world' }, 'text', { data: 'nope' }])(
        'does not take a consent phrases answer of %j as cloning support',
        async (body) => {
            serve({ [`${LOCAL.baseUrl}/audio/consent_phrases`]: () => Response.json(body) });
            expect((await fetchVoiceCloningSupport(LOCAL)).supported).toBe(false);
        },
    );

    it('takes consent_required: false as one-step cloning', async () => {
        serve({
            [`${LOCAL.baseUrl}/audio/consent_phrases`]: () =>
                Response.json({ consent_required: false }),
        });
        expect(await fetchVoiceCloningSupport(LOCAL)).toEqual({
            supported: true,
            consentRequired: false,
            consentPhrases: [],
        });
    });

    it('takes an empty phrases list as cloning with consent', async () => {
        serve({ [`${LOCAL.baseUrl}/audio/consent_phrases`]: () => Response.json({ data: [] }) });
        expect(await fetchVoiceCloningSupport(LOCAL)).toEqual({
            supported: true,
            consentRequired: true,
            consentPhrases: [],
        });
    });

    it('hides cloning on a server whose voices carry no type', async () => {
        serve({
            [`${LOCAL.baseUrl}/audio/voices`]: () => Response.json({ voices: [{ id: 'a' }] }),
        });
        expect((await fetchVoiceCloningSupport(LOCAL)).supported).toBe(false);
    });

    it.each([403, 404, 401])(
        'hides cloning on OpenAI for an account it answers %i to',
        async (status) => {
            serve({
                [`${OFFICIAL.baseUrl}/audio/consent_phrases`]: () => new Response('no', { status }),
            });
            expect((await fetchVoiceCloningSupport(OFFICIAL)).supported).toBe(false);
        },
    );

    it('offers cloning with consent on OpenAI when the phrases come back', async () => {
        serve({
            [`${OFFICIAL.baseUrl}/audio/consent_phrases`]: () =>
                Response.json({ data: [{ language: 'en', text: 'I consent.' }] }),
        });
        expect(await fetchVoiceCloningSupport(OFFICIAL)).toEqual({
            supported: true,
            consentRequired: true,
            consentPhrases: [{ language: 'en', text: 'I consent.' }],
        });
    });

    it('hides cloning when the server is down', async () => {
        vi.stubGlobal(
            'fetch',
            vi.fn(async () => {
                throw new TypeError('fetch failed');
            }),
        );
        expect((await fetchVoiceCloningSupport(LOCAL)).supported).toBe(false);
    });

    it('names the models that can use a cloned voice, when the server says', async () => {
        serve({
            [`${LOCAL.baseUrl}/models`]: () => Response.json(POCKET_MODELS_JSON),
            [`${LOCAL.baseUrl}/audio/consent_phrases`]: () =>
                Response.json({ consent_required: true, data: [] }),
        });
        expect(await fetchVoiceCloningSupport(LOCAL)).toEqual({
            supported: true,
            consentRequired: true,
            consentPhrases: [],
            cloningModels: ['africa-swh'],
        });
    });

    it('still asks about consent when the model list fails', async () => {
        serve({
            [`${LOCAL.baseUrl}/models`]: () => new Response('boom', { status: 500 }),
            [`${LOCAL.baseUrl}/audio/consent_phrases`]: () =>
                Response.json({ consent_required: false }),
        });
        expect(await fetchVoiceCloningSupport(LOCAL)).toEqual({
            supported: true,
            consentRequired: false,
            consentPhrases: [],
        });
    });

    it('offers no cloning when every model says it cannot use a cloned voice', async () => {
        const noCloning = POCKET_MODELS_JSON.data.map((model) =>
            'voice_cloning' in model ? { ...model, voice_cloning: false } : model,
        );
        serve({
            [`${LOCAL.baseUrl}/models`]: () => Response.json({ data: noCloning }),
            [`${LOCAL.baseUrl}/audio/consent_phrases`]: () =>
                Response.json({ consent_required: true, data: [] }),
        });
        expect(await fetchVoiceCloningSupport(LOCAL)).toEqual(NO_VOICE_CLONING);
    });
});

describe('createClonedVoice errors', () => {
    const LOCAL = { baseUrl: 'http://127.0.0.1:8000/v1', custom: true };
    const OFFICIAL = { baseUrl: 'https://api.openai.com/v1', apiKey: 'sk', custom: false };
    const REQUEST = { name: 'Papa', language: 'fr', sample: SAMPLE };

    function answer(status: number) {
        vi.stubGlobal(
            'fetch',
            vi.fn(async () => new Response('{"error":{"message":"nope"}}', { status })),
        );
    }

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it.each([404, 405])('says a server answering %i cannot clone voices', async (status) => {
        answer(status);
        await expect(createClonedVoice(LOCAL, REQUEST)).rejects.toThrow(
            TTS_SERVER_ERRORS.cloningUnsupported,
        );
    });

    it('says cloning is not enabled when OpenAI refuses the account', async () => {
        answer(403);
        await expect(createClonedVoice(OFFICIAL, REQUEST)).rejects.toThrow(
            TTS_SERVER_ERRORS.cloningNotEnabled,
        );
        await expect(createClonedVoice(OFFICIAL, { ...REQUEST, consent: SAMPLE })).rejects.toThrow(
            TTS_SERVER_ERRORS.cloningNotEnabled,
        );
    });

    it('keeps a refused key as a key problem on a custom server', async () => {
        answer(403);
        await expect(createClonedVoice(LOCAL, REQUEST)).rejects.toThrow(TTS_SERVER_ERRORS.auth);
        answer(401);
        await expect(createClonedVoice(OFFICIAL, REQUEST)).rejects.toThrow(TTS_SERVER_ERRORS.auth);
    });
});
