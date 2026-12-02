import { EventEmitter } from 'node:events';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('electron-log', () => ({
    default: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

const MSEDGE_SOCKET = { endpoint: 'msedge' };
let msedgeAnswer: Error | null = null;
let msedgeConnections = 0;
/** What happens on an open connection; a string is the error the synthesis fails with. */
let streamAnswer: string | null = null;

vi.mock('node-edge-tts', () => ({
    EdgeTTS: class {
        constructor(readonly options: unknown) {}
        async _connectWebSocket() {
            msedgeConnections++;
            if (msedgeAnswer) throw msedgeAnswer;
            return MSEDGE_SOCKET;
        }
        async *streamAudio(_text: string) {
            const socket = await this._connectWebSocket();
            if (streamAnswer) throw new Error(streamAnswer);
            yield socket;
        }
    },
}));

const { EdgeTTS } = await import('node-edge-tts');
const {
    BING_CONNECT_TIMEOUT_MS,
    BING_COOL_DOWN_MS,
    BING_ENDPOINT,
    createEdgeTts,
    loadBingConnector,
} = await import('@main/services/tts/edge-endpoint');
type BingConnector = NonNullable<ReturnType<typeof loadBingConnector>>;

type BingAnswer = 'open' | 'refuse' | 'close' | 'hang';

class FakeSocket extends EventEmitter {
    static answer: BingAnswer = 'open';
    static created: FakeSocket[] = [];
    terminated = false;

    constructor(
        readonly url: string,
        readonly options: { origin: string; headers: Record<string, string> },
    ) {
        super();
        FakeSocket.created.push(this);
        const answer = FakeSocket.answer;
        setTimeout(() => {
            if (answer === 'open') this.emit('open');
            if (answer === 'refuse') {
                this.emit('error', new Error('Unexpected server response: 429'));
                this.emit('close');
            }
            if (answer === 'close') this.emit('close');
        }, 10);
    }

    terminate() {
        this.terminated = true;
        this.emit('error', new Error('WebSocket was closed before the connection was established'));
        this.emit('close');
    }
}

const drm = {
    CHROMIUM_FULL_VERSION: '143.0.3650.75',
    SEC_MS_GEC_VERSION_V2: '2-143.0.3650.75',
    TRUSTED_CLIENT_TOKEN: 'TOKEN123',
    generateSecMsGecToken_V2: () => 'GEC-TOKEN',
};
const bing = { drm, WebSocket: FakeSocket } as unknown as BingConnector;

const tts = (connector: BingConnector | null = bing) =>
    createEdgeTts({ voice: 'fr-BE-GerardNeural' }, connector);

const connect = (connector: BingConnector | null = bing) => tts(connector)._connectWebSocket();

async function settle<T>(work: Promise<T>): Promise<T> {
    const result = work.then(
        (value) => ({ value }),
        (error: unknown) => ({ error }),
    );
    await vi.advanceTimersByTimeAsync(BING_CONNECT_TIMEOUT_MS * 2);
    const outcome = await result;
    if ('error' in outcome) throw outcome.error;
    return outcome.value;
}

async function synthesize(edge = tts()) {
    const chunks: unknown[] = [];
    for await (const chunk of edge.streamAudio('Au commencement était la Parole.')) {
        chunks.push(chunk);
    }
    return chunks;
}

/** Moves well past any cool-down an earlier test left behind. */
let clock = Date.now();

beforeEach(() => {
    FakeSocket.answer = 'open';
    FakeSocket.created = [];
    msedgeAnswer = null;
    msedgeConnections = 0;
    streamAnswer = null;
    vi.useFakeTimers();
    clock += 2 * BING_COOL_DOWN_MS;
    vi.setSystemTime(clock);
});

afterEach(() => {
    vi.useRealTimers();
});

describe('Edge TTS endpoint', () => {
    it('connects to Bing first', async () => {
        const socket = await settle(connect());
        expect(socket).toBe(FakeSocket.created[0]);
        expect(msedgeConnections).toBe(0);
    });

    it('sends what the library sends, with the parameter names Bing expects', async () => {
        await settle(connect());
        const { url, options } = FakeSocket.created[0];
        const sent = new URL(url);
        expect(`${sent.origin.replace('https', 'wss')}${sent.pathname}`).toBe(BING_ENDPOINT);
        expect(sent.searchParams.get('TrustedClientToken')).toBe('TOKEN123');
        expect(sent.searchParams.get('ConnectionId')).toMatch(/^[0-9a-f]{32}$/);
        expect(sent.searchParams.get('Sec-MS-GEC')).toBe('GEC-TOKEN');
        expect(sent.searchParams.get('Sec-MS-GEC-Version')).toBe('2-143.0.3650.75');
        expect(options.origin).toBe('chrome-extension://jdiccldimpdaibmpdkjnbmckianbfold');
        expect(options.headers['User-Agent']).toContain('Chrome/143.0.0.0');
        expect(options.headers['User-Agent']).toContain('Edg/143.0.0.0');
        expect(options.headers).toMatchObject({ Pragma: 'no-cache', 'Cache-Control': 'no-cache' });
    });

    it('uses a new connection id each time', async () => {
        await settle(connect());
        await settle(connect());
        const ids = FakeSocket.created.map((s) => new URL(s.url).searchParams.get('ConnectionId'));
        expect(ids[0]).not.toBe(ids[1]);
    });

    it.each<BingAnswer>(['refuse', 'close'])(
        'falls back to the library endpoint when Bing answers %s',
        async (answer) => {
            FakeSocket.answer = answer;
            expect(await settle(connect())).toBe(MSEDGE_SOCKET);
            expect(msedgeConnections).toBe(1);
        },
    );

    it('falls back when Bing does not answer in time, and drops that connection', async () => {
        FakeSocket.answer = 'hang';
        const work = connect();
        await vi.advanceTimersByTimeAsync(BING_CONNECT_TIMEOUT_MS - 1);
        expect(msedgeConnections).toBe(0);
        expect(await settle(work)).toBe(MSEDGE_SOCKET);
        expect(FakeSocket.created[0].terminated).toBe(true);
    });

    it('falls back when the Bing address cannot be built', async () => {
        const broken = {
            ...bing,
            drm: {
                ...drm,
                generateSecMsGecToken_V2: () => {
                    throw new Error('clock');
                },
            },
        };
        expect(await settle(connect(broken))).toBe(MSEDGE_SOCKET);
    });

    it('reports the library endpoint error when both refuse, so the caller retries as before', async () => {
        FakeSocket.answer = 'refuse';
        msedgeAnswer = new Error('Unexpected server response: 409');
        await expect(settle(connect())).rejects.toThrow('Unexpected server response: 409');
    });

    it('survives a late Bing error after the connection is open', async () => {
        await settle(connect());
        expect(() => FakeSocket.created[0].emit('error', new Error('late'))).not.toThrow();
    });

    it('uses the library as it is without a Bing connector', async () => {
        const tts = createEdgeTts({ voice: 'fr-BE-GerardNeural' }, null);
        expect(Object.getPrototypeOf(tts)).toBe(EdgeTTS.prototype);
        expect(await settle(tts._connectWebSocket())).toBe(MSEDGE_SOCKET);
        expect(FakeSocket.created).toHaveLength(0);
    });
});

describe('Bing cool-down', () => {
    it('skips Bing for a while after it did not answer in time', async () => {
        FakeSocket.answer = 'hang';
        await settle(connect());
        FakeSocket.answer = 'open';
        expect(await settle(connect())).toBe(MSEDGE_SOCKET);
        expect(FakeSocket.created).toHaveLength(1);
    });

    it('does not skip Bing after a plain refusal', async () => {
        FakeSocket.answer = 'refuse';
        await settle(connect());
        FakeSocket.answer = 'open';
        expect(await settle(connect())).toBe(FakeSocket.created[1]);
    });

    it('sends the retry of a synthesis that failed on an open Bing connection to msedge', async () => {
        const edge = tts();
        streamAnswer = 'WebSocket closed before turn.end (code 1006)';
        await expect(settle(synthesize(edge))).rejects.toThrow('closed before turn.end');
        expect(msedgeConnections).toBe(0);
        streamAnswer = null;
        expect(await settle(synthesize(edge))).toEqual([MSEDGE_SOCKET]);
        expect(FakeSocket.created).toHaveLength(1);
    });

    it('leaves Bing alone when a synthesis fails on msedge', async () => {
        FakeSocket.answer = 'refuse';
        streamAnswer = 'Timed out waiting for Edge TTS';
        await expect(settle(synthesize())).rejects.toThrow('Timed out waiting');
        FakeSocket.answer = 'open';
        streamAnswer = null;
        await settle(synthesize());
        expect(FakeSocket.created).toHaveLength(2);
        expect(msedgeConnections).toBe(1);
    });

    it('uses Bing again once the cool-down is over', async () => {
        FakeSocket.answer = 'hang';
        await settle(connect());
        FakeSocket.answer = 'open';
        await vi.advanceTimersByTimeAsync(BING_COOL_DOWN_MS - BING_CONNECT_TIMEOUT_MS - 1);
        expect(await connect()).toBe(MSEDGE_SOCKET);
        await vi.advanceTimersByTimeAsync(1);
        expect(await settle(connect())).toBe(FakeSocket.created[1]);
    });
});

describe('loading the Bing connector', () => {
    const modules = (overrides: Record<string, unknown> = {}) => {
        const found: Record<string, unknown> = { './drm': drm, ws: { WebSocket: FakeSocket } };
        Object.assign(found, overrides);
        return (id: string) => {
            if (found[id] === undefined) throw new Error(`Cannot find module '${id}'`);
            return found[id];
        };
    };

    it('loads the library internals it needs', () => {
        expect(loadBingConnector(modules())).toEqual({ drm, WebSocket: FakeSocket });
    });

    it('loads them from the installed library', () => {
        const connector = loadBingConnector();
        expect(connector?.drm.TRUSTED_CLIENT_TOKEN).toMatch(/^[0-9A-F]{32}$/);
        expect(typeof connector?.WebSocket).toBe('function');
    });

    it.each([
        ['the drm module is missing', { './drm': undefined }],
        ['a drm export is missing', { './drm': { ...drm, TRUSTED_CLIENT_TOKEN: undefined } }],
        ['the token generator is missing', { './drm': { ...drm, generateSecMsGecToken_V2: 1 } }],
        ['ws has no WebSocket', { ws: {} }],
        ['ws is missing', { ws: undefined }],
    ])('gives none when %s', (_case, overrides) => {
        expect(loadBingConnector(modules(overrides))).toBeNull();
    });

    it('gives none when the library no longer has the method it overrides', () => {
        const prototype = EdgeTTS.prototype as { _connectWebSocket?: unknown };
        const original = prototype._connectWebSocket;
        delete prototype._connectWebSocket;
        try {
            expect(loadBingConnector(modules())).toBeNull();
        } finally {
            prototype._connectWebSocket = original;
        }
    });
});
