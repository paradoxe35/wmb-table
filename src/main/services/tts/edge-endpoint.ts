import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import log from 'electron-log';
import { EdgeTTS } from 'node-edge-tts';

/**
 * node-edge-tts only connects to api.msedgeservices.com, which refuses a large share of
 * connections (429/409). The older Bing endpoint takes the same protocol and rarely refuses,
 * so it is tried first by overriding the library's private `_connectWebSocket`.
 */
export const BING_ENDPOINT =
    'wss://speech.platform.bing.com/consumer/speech/synthesize/readaloud/edge/v1';
export const BING_CONNECT_TIMEOUT_MS = 5_000;
export const BING_COOL_DOWN_MS = 10 * 60_000;

type EdgeOptions = ConstructorParameters<typeof EdgeTTS>[0];
type EdgeSocket = Awaited<ReturnType<EdgeTTS['_connectWebSocket']>>;

interface EdgeDrm {
    CHROMIUM_FULL_VERSION: string;
    SEC_MS_GEC_VERSION_V2: string;
    TRUSTED_CLIENT_TOKEN: string;
    generateSecMsGecToken_V2: () => string;
}

interface BingSocket {
    once(event: 'open' | 'close', listener: () => void): unknown;
    on(event: 'error', listener: (error: Error) => void): unknown;
    off(event: 'open', listener: () => void): unknown;
    terminate(): void;
}

type SocketConstructor = new (
    url: string,
    options: { origin: string; headers: Record<string, string> },
) => BingSocket;

export interface BingConnector {
    drm: EdgeDrm;
    WebSocket: SocketConstructor;
}

export type ModuleLoader = (id: string) => unknown;

const requireBesideEdgeTts: ModuleLoader = (id) => {
    const edgeTtsMain = createRequire(import.meta.url).resolve('node-edge-tts');
    return createRequire(edgeTtsMain)(id);
};

function isEdgeDrm(value: unknown): value is EdgeDrm {
    const drm = value as Partial<EdgeDrm> | null;
    return (
        typeof drm?.CHROMIUM_FULL_VERSION === 'string' &&
        typeof drm.SEC_MS_GEC_VERSION_V2 === 'string' &&
        typeof drm.TRUSTED_CLIENT_TOKEN === 'string' &&
        typeof drm.generateSecMsGecToken_V2 === 'function'
    );
}

export function loadBingConnector(load: ModuleLoader = requireBesideEdgeTts): BingConnector | null {
    try {
        if (typeof EdgeTTS.prototype._connectWebSocket !== 'function') return null;
        const drm = load('./drm');
        const WebSocket = (load('ws') as { WebSocket?: unknown } | null)?.WebSocket;
        if (!isEdgeDrm(drm) || typeof WebSocket !== 'function') return null;
        return { drm, WebSocket: WebSocket as SocketConstructor };
    } catch {
        return null;
    }
}

let bingSkippedUntil = 0;

/** A Bing that hangs, or opens and then fails, would otherwise do so again on every retry. */
function coolDownBing(): void {
    bingSkippedUntil = Date.now() + BING_COOL_DOWN_MS;
}

function openBingSocket({ drm, WebSocket }: BingConnector): Promise<BingSocket> {
    const query = new URLSearchParams({
        TrustedClientToken: drm.TRUSTED_CLIENT_TOKEN,
        ConnectionId: randomUUID().replaceAll('-', ''),
        'Sec-MS-GEC': drm.generateSecMsGecToken_V2(),
        'Sec-MS-GEC-Version': drm.SEC_MS_GEC_VERSION_V2,
    });
    const major = drm.CHROMIUM_FULL_VERSION.split('.')[0];
    const socket = new WebSocket(`${BING_ENDPOINT}?${query}`, {
        origin: 'chrome-extension://jdiccldimpdaibmpdkjnbmckianbfold',
        headers: {
            Pragma: 'no-cache',
            'Cache-Control': 'no-cache',
            'User-Agent': `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${major}.0.0.0 Safari/537.36 Edg/${major}.0.0.0`,
            'Accept-Encoding': 'gzip, deflate, br, zstd',
            'Accept-Language': 'en-US,en;q=0.9',
        },
    });
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
            coolDownBing();
            reject(new Error('Timed out while connecting to Bing'));
            socket.terminate();
        }, BING_CONNECT_TIMEOUT_MS);
        const onOpen = () => {
            clearTimeout(timer);
            resolve(socket);
        };
        socket.once('open', onOpen);
        // Stays attached: `ws` throws on an 'error' event nobody listens to, even after a timeout.
        socket.on('error', (error) => {
            clearTimeout(timer);
            reject(error);
        });
        socket.once('close', () => {
            clearTimeout(timer);
            socket.off('open', onOpen);
            reject(new Error('Bing closed the connection before it was established'));
        });
    });
}

class BingFirstEdgeTTS extends EdgeTTS {
    private connectedToBing = false;

    constructor(
        options: EdgeOptions,
        private readonly bing: BingConnector,
    ) {
        super(options);
    }

    override async _connectWebSocket(): Promise<EdgeSocket> {
        this.connectedToBing = false;
        if (Date.now() < bingSkippedUntil) return super._connectWebSocket();
        try {
            const socket = (await openBingSocket(this.bing)) as EdgeSocket;
            this.connectedToBing = true;
            return socket;
        } catch (error) {
            log.info(
                'Edge TTS: Bing endpoint failed, using the default one:',
                error instanceof Error ? error.message : error,
            );
            return super._connectWebSocket();
        }
    }

    override async *streamAudio(text: string): ReturnType<EdgeTTS['streamAudio']> {
        try {
            yield* super.streamAudio(text);
        } catch (error) {
            if (this.connectedToBing) coolDownBing();
            throw error;
        }
    }
}

let bingConnector: BingConnector | null | undefined;

function sharedBingConnector(): BingConnector | null {
    if (bingConnector === undefined) bingConnector = loadBingConnector();
    return bingConnector;
}

export function createEdgeTts(
    options: EdgeOptions,
    bing: BingConnector | null = sharedBingConnector(),
): EdgeTTS {
    return bing ? new BingFirstEdgeTTS(options, bing) : new EdgeTTS(options);
}
