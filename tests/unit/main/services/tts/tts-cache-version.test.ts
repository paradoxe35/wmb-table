import { createHash } from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { TtsCacheKey, TtsSegment, TtsSettings } from '@shared/tts.types';

vi.mock('electron-log', () => ({
    default: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('@main/lib/window', () => ({ getMainWindow: () => ({}) }));
vi.mock('@main/ipc/ipc-bridge', () => ({ sendToRenderer: vi.fn() }));
vi.mock('@main/lib/app-paths', () => ({
    getTtsCacheDir: () => '/tmp/tts-cache',
    getTtsResourceDir: () => '/tmp/tts-resources',
}));
vi.mock('@main/services/tts/silence', () => ({ disposeSilenceTrimming: vi.fn() }));

let stored: TtsSettings;
vi.mock('@main/database/repositories/tts.repository', () => ({
    ensureSettings: () => structuredClone(stored),
    updateSettings: () => structuredClone(stored),
}));

const lookedUp: TtsCacheKey[] = [];
vi.mock('@main/services/tts/tts-cache', () => ({
    TtsCache: class {
        async setMaxSize() {}
        async flush() {}
        async lookup(key: TtsCacheKey) {
            lookedUp.push(key);
            return null;
        }
        async set() {
            return { path: '/tmp/tts-cache/a.wav', mimeType: 'audio/wav' };
        }
    },
}));

const synthesized: { provider: string; text: string }[] = [];
let sherpaVersion = 'sherpa-language-v2+tts-normalize-0.1.3';

function providerStub(name: string) {
    return class {
        setConfig() {}
        async getInfo() {
            return {};
        }
        async trimSilence<T>(result: T) {
            return result;
        }
        async synthesize(request: { text: string }) {
            synthesized.push({ provider: name, text: request.text });
            return { audioBase64: '', mimeType: 'audio/wav' };
        }
    };
}
class SherpaStub extends providerStub('sherpa') {
    audioPipelineVersion() {
        return sherpaVersion;
    }
}
vi.doMock('@main/services/tts/sherpa.provider', () => ({ SherpaProvider: SherpaStub }));
vi.doMock('@main/services/tts/edge.provider', () => ({ EdgeProvider: providerStub('edge') }));
vi.doMock('@main/services/tts/openai.provider', () => ({ OpenAiProvider: providerStub('openai') }));
vi.doMock('@main/services/tts/elevenlabs.provider', () => ({
    ElevenLabsProvider: providerStub('elevenlabs'),
}));
vi.doMock('@main/services/tts/cartesia.provider', () => ({
    CartesiaProvider: providerStub('cartesia'),
}));

const { TtsService } = await import('@main/services/tts/tts.service');

const TEXT = 'Le 25 juillet 1965, à 12h30.';
const CLOUD_PIPELINE = 'sherpa-language-v2';
const textHash = (version: string) =>
    createHash('sha256').update(`${version}:${TEXT}`).digest('hex').substring(0, 16);

async function readWith(activeProvider: TtsSettings['activeProvider']) {
    stored = {
        activeProvider,
        autoSwitchVoice: false,
        cacheMaxSizeMb: 100,
        rate: 1,
        providers: { sherpa: { model: 'vits-piper-fr_FR-siwis-medium' }, edge: {} },
    } as unknown as TtsSettings;
    lookedUp.length = 0;
    await new TtsService().startPlayback([{ index: 0, text: TEXT } as TtsSegment], 'fr');
    await vi.waitFor(() => expect(lookedUp).toHaveLength(1));
    return lookedUp[0];
}

beforeEach(() => {
    synthesized.length = 0;
    sherpaVersion = 'sherpa-language-v2+tts-normalize-0.1.3';
});

describe('TtsService cache key version', () => {
    it('keys Sherpa audio by the version Sherpa reports, superseding audio cached before', async () => {
        const key = await readWith('sherpa');

        expect(key.textHash).toBe(textHash('sherpa-language-v2+tts-normalize-0.1.3'));
        expect(key.textHash).not.toBe(textHash(CLOUD_PIPELINE));
    });

    it('supersedes Sherpa audio again when the normalizer or the engine handling changes', async () => {
        const before = await readWith('sherpa');
        sherpaVersion = 'sherpa-language-v2+tts-normalize-0.2.0';
        const newNormalizer = await readWith('sherpa');
        sherpaVersion = 'sherpa-language-v3+tts-normalize-0.1.3';
        const newEngine = await readWith('sherpa');

        expect(new Set([before, newNormalizer, newEngine].map((key) => key.textHash)).size).toBe(3);
    });

    it('keeps the cache of a provider without its own version', async () => {
        const key = await readWith('edge');

        expect(key.textHash).toBe(textHash(CLOUD_PIPELINE));
    });

    it('hands every provider the segment as written, so highlighting keeps its text', async () => {
        await readWith('sherpa');
        await readWith('edge');

        expect(synthesized).toEqual([
            { provider: 'sherpa', text: TEXT },
            { provider: 'edge', text: TEXT },
        ]);
    });
});
