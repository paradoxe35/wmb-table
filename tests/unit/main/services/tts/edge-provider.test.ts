import { writeFile } from 'node:fs/promises';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isRetryableError } from '@main/lib/network-retry';

vi.mock('electron-log', () => ({
    default: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

vi.mock('@main/lib/simple-cache', () => ({
    SimpleCache: class {
        getOrFetch<T>(fetch: () => Promise<T>) {
            return fetch();
        }
    },
}));

/** One answer per connection, in order; a string is the error Edge's connection fails with. */
let answers: (string | null)[] = [];
let connections = 0;
let inFlight = 0;
let mostInFlight = 0;
/** Lets a test hold connections open to see how many run at once. */
let hold: Promise<void> | null = null;

/** The voice of each connection, as sent to Edge. */
let sentVoices: string[] = [];

vi.mock('node-edge-tts', () => ({
    EdgeTTS: class {
        private readonly voice: string;
        constructor(options: { voice: string }) {
            this.voice = options.voice;
        }
        async ttsPromise(_text: string, path: string) {
            connections++;
            sentVoices.push(this.voice);
            inFlight++;
            mostInFlight = Math.max(mostInFlight, inFlight);
            try {
                if (hold) await hold;
                const answer = answers.shift() ?? null;
                if (answer) throw new Error(answer);
                await writeFile(path, Buffer.from([1, 2, 3]));
            } finally {
                inFlight--;
            }
        }
    },
}));

const { EdgeProvider, EDGE_BUSY_MESSAGE } = await import('@main/services/tts/edge.provider');

const VOICE_LIST = [
    { ShortName: 'fr-BE-CharlineNeural', Gender: 'Female', Locale: 'fr-BE' },
    { ShortName: 'fr-BE-GerardNeural', Gender: 'Male', Locale: 'fr-BE' },
    { ShortName: 'fr-FR-YvetteNeural', Gender: 'Female', Locale: 'fr-FR' },
    { ShortName: 'fr-FR-YvesNeural', Gender: 'Male', Locale: 'fr-FR' },
    { ShortName: 'en-US-AvaNeural', Gender: 'Female', Locale: 'en-US' },
    { ShortName: 'en-US-AndrewNeural', Gender: 'Male', Locale: 'en-US' },
    { ShortName: 'es-ES-ElviraNeural', Gender: 'Female', Locale: 'es-ES' },
];
let voiceListReachable = true;

const synthesize = () =>
    new EdgeProvider().synthesize({ text: 'Au commencement était la Parole.', language: 'fr' });

/** Runs a synthesis through its retry waits. */
async function settle<T>(work: Promise<T>): Promise<T> {
    const result = work.then(
        (value) => ({ value }),
        (error: unknown) => ({ error }),
    );
    await vi.advanceTimersByTimeAsync(120_000);
    const outcome = await result;
    if ('error' in outcome) throw outcome.error;
    return outcome.value;
}

beforeEach(() => {
    answers = [];
    connections = 0;
    inFlight = 0;
    mostInFlight = 0;
    hold = null;
    sentVoices = [];
    voiceListReachable = true;
    vi.stubGlobal(
        'fetch',
        vi.fn(async () => {
            if (!voiceListReachable) throw new TypeError('fetch failed');
            return new Response(JSON.stringify(VOICE_LIST));
        }),
    );
    vi.useFakeTimers();
});

afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
});

describe('EdgeProvider when Edge refuses', () => {
    it('tries again after a 429 and reads on', async () => {
        answers = ['Unexpected server response: 429'];
        const result = await settle(synthesize());
        expect(result.audioBase64).toBe(Buffer.from([1, 2, 3]).toString('base64'));
        expect(connections).toBe(2);
    });

    it('tries again after a 409', async () => {
        answers = ['Unexpected server response: 409', 'Unexpected server response: 409'];
        await settle(synthesize());
        expect(connections).toBe(3);
    });

    it('tries again after a server error or a dropped connection', async () => {
        answers = [
            'Unexpected server response: 503',
            'Timed out while connecting to Edge TTS',
            'WebSocket closed before turn.end (code 1006)',
        ];
        await settle(synthesize());
        expect(connections).toBe(4);
    });

    it('waits longer each time before trying again', async () => {
        answers = Array(3).fill('Unexpected server response: 429');
        const times: number[] = [];
        const work = synthesize();
        const started = Date.now();
        for (let ms = 0; ms < 60_000 && connections < 4; ms += 100) {
            const before = connections;
            await vi.advanceTimersByTimeAsync(100);
            if (connections > before) times.push(Date.now() - started);
        }
        await settle(work);
        const gaps = times.slice(1).map((time, i) => time - times[i]);
        expect(gaps).toHaveLength(3);
        expect(gaps[0]).toBeGreaterThanOrEqual(1_000);
        expect(gaps[2]).toBeGreaterThan(gaps[0]);
    });

    it('says Edge is busy when it keeps refusing, and stays worth retrying later', async () => {
        answers = Array(10).fill('Unexpected server response: 429');
        const error = await settle(synthesize()).catch((e: unknown) => e);
        expect(error).toBeInstanceOf(Error);
        expect((error as Error).message).toBe(EDGE_BUSY_MESSAGE);
        expect(isRetryableError(error)).toBe(true);
        expect(connections).toBe(4);
    });

    it('does not insist on a refusal that waiting cannot fix', async () => {
        answers = ['Unexpected server response: 403'];
        const error = await settle(synthesize()).catch((e: unknown) => e);
        expect((error as Error).message).toBe('Unexpected server response: 403');
        expect(connections).toBe(1);
    });

    it('keeps at most two requests to Edge at once', async () => {
        let release = () => {};
        hold = new Promise((resolve) => (release = resolve));
        const work = Promise.all(Array.from({ length: 5 }, synthesize));
        await vi.advanceTimersByTimeAsync(0);
        expect(inFlight).toBe(2);
        release();
        await settle(work);
        expect(connections).toBe(5);
        expect(mostInFlight).toBe(2);
    });

    it('lets other sentences through while one waits to try again', async () => {
        answers = ['Unexpected server response: 429'];
        const first = synthesize();
        await vi.advanceTimersByTimeAsync(0);
        const others = Promise.all([synthesize(), synthesize()]);
        await vi.advanceTimersByTimeAsync(500);
        expect(connections).toBe(3);
        await settle(Promise.all([first, others]));
        expect(connections).toBe(4);
    });
});

describe('EdgeProvider voice', () => {
    const read = (voiceId: string | undefined, language = 'fr', provider = new EdgeProvider()) =>
        settle(
            provider.synthesize({ text: 'Au commencement était la Parole.', language, voiceId }),
        );

    it('sends the chosen voice when Edge lists it', async () => {
        await read('fr-FR-YvetteNeural');
        expect(sentVoices).toEqual(['fr-FR-YvetteNeural']);
    });

    it('never sends a voice Edge no longer lists, so every sentence gets the same voice', async () => {
        for (let i = 0; i < 3; i++) await read('fr-FR-HenriNeural');
        for (let i = 0; i < 3; i++) await read('fr-FR-DeniseNeural');
        await read('en-GB-SoniaNeural', 'en');
        expect(sentVoices).toEqual([
            ...Array(3).fill('fr-BE-GerardNeural'),
            ...Array(3).fill('fr-BE-CharlineNeural'),
            'en-US-AndrewNeural',
        ]);
    });

    it('tells which voice a chosen one becomes', async () => {
        const provider = new EdgeProvider();
        expect(await settle(provider.effectiveVoiceId('fr-FR-DeniseNeural', 'fr'))).toBe(
            'fr-BE-CharlineNeural',
        );
        expect(await settle(provider.effectiveVoiceId('fr-FR-YvetteNeural', 'fr'))).toBe(
            'fr-FR-YvetteNeural',
        );
        expect(await settle(provider.effectiveVoiceId(undefined, 'es'))).toBe('es-ES-ElviraNeural');
    });

    it('uses the voice the language would switch to when none is chosen or it is empty', async () => {
        await read(undefined);
        await read('');
        await read(undefined, 'en');
        await read('', 'es');
        expect(sentVoices).toEqual([
            'fr-BE-GerardNeural',
            'fr-BE-GerardNeural',
            'en-US-AndrewNeural',
            'es-ES-ElviraNeural',
        ]);
    });

    it('uses the configured voice when the request names none', async () => {
        const provider = new EdgeProvider();
        provider.setConfig({ voiceId: 'fr-FR-YvetteNeural' });
        await read(undefined, 'fr', provider);
        expect(sentVoices).toEqual(['fr-FR-YvetteNeural']);
    });

    it('still reads with the chosen voice when the voice list cannot be fetched', async () => {
        voiceListReachable = false;
        await read('fr-FR-YvetteNeural');
        expect(sentVoices).toEqual(['fr-FR-YvetteNeural']);
    });

    it('says so when no voice is chosen and the voice list cannot be fetched', async () => {
        voiceListReachable = false;
        await expect(read(undefined)).rejects.toThrow('fetch failed');
        expect(sentVoices).toEqual([]);
    });
});

describe('EdgeProvider voice for a language', () => {
    const resolve = (language: string, voiceId?: string) =>
        settle(new EdgeProvider().resolveConfigForLanguage(language, { voiceId }));

    it('keeps a listed voice of the language', async () => {
        expect(await resolve('fr', 'fr-FR-YvetteNeural')).toBeNull();
    });

    it('replaces an unlisted voice of the language with a listed one of the same gender', async () => {
        expect(await resolve('fr', 'fr-FR-HenriNeural')).toEqual({ voiceId: 'fr-BE-GerardNeural' });
        expect(await resolve('fr', 'fr-FR-DeniseNeural')).toEqual({
            voiceId: 'fr-BE-CharlineNeural',
        });
    });

    it('switches to a voice of another language, a male one first', async () => {
        expect(await resolve('en', 'fr-FR-YvesNeural')).toEqual({ voiceId: 'en-US-AndrewNeural' });
        expect(await resolve('fr')).toEqual({ voiceId: 'fr-BE-GerardNeural' });
        expect(await resolve('es')).toEqual({ voiceId: 'es-ES-ElviraNeural' });
    });

    it('leaves no voice for a language Edge cannot read', async () => {
        expect(await resolve('zz', 'fr-FR-YvesNeural')).toEqual({ voiceId: '' });
    });

    it('keeps the voice of the language when the voice list cannot be fetched', async () => {
        voiceListReachable = false;
        expect(await resolve('fr', 'fr-FR-HenriNeural')).toBeNull();
    });
});
