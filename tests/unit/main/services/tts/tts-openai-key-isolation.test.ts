import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    createDefaultTtsSettings,
    type TtsCacheKey,
    type TtsSegment,
    type TtsSettings,
} from '@shared/tts.types';

vi.mock('electron-log', () => ({
    default: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('@main/lib/window', () => ({ getMainWindow: () => ({}) }));
vi.mock('@main/ipc/ipc-bridge', () => ({ sendToRenderer: vi.fn() }));
vi.mock('@main/lib/app-paths', () => ({
    getTtsCacheDir: () => '/tmp/tts-cache',
    getTtsResourceDir: () => '/tmp/tts-resources',
}));
vi.mock('@main/services/tts/silence', () => ({
    disposeSilenceTrimming: vi.fn(),
    trimMp3Silence: async (result: unknown) => result,
    trimWavSilence: async (result: unknown) => result,
}));

let stored: TtsSettings;
vi.mock('@main/database/repositories/tts.repository', () => ({
    ensureSettings: () => structuredClone(stored),
    updateSettings: (partial: Partial<TtsSettings>) => {
        stored = { ...stored, ...partial };
        return structuredClone(stored);
    },
}));
vi.mock('@main/services/tts/tts-cache', () => ({
    TtsCache: class {
        async setMaxSize() {}
        async flush() {}
        async lookup() {
            return null;
        }
        async set(key: TtsCacheKey) {
            return { path: `/tmp/tts-cache/${key.textHash}.mp3`, mimeType: 'audio/mp3' };
        }
    },
}));

class ProviderStub {
    setConfig() {}
    async getInfo() {
        return {};
    }
    async checkCompatibility() {
        return { supported: true };
    }
}
vi.doMock('@main/services/tts/sherpa.provider', () => ({ SherpaProvider: ProviderStub }));
vi.doMock('@main/services/tts/elevenlabs.provider', () => ({ ElevenLabsProvider: ProviderStub }));
vi.doMock('@main/services/tts/cartesia.provider', () => ({ CartesiaProvider: ProviderStub }));
vi.doMock('@main/services/tts/edge.provider', () => ({ EdgeProvider: ProviderStub }));

const { TtsService } = await import('@main/services/tts/tts.service');

const LOCAL = 'http://127.0.0.1:8000/v1';
const OPENAI_KEY = 'sk-official-must-stay-at-openai';
const SEGMENTS = ['Bonjour à tous.', 'Que Dieu vous bénisse.'].map(
    (text, index) => ({ index, text }) as TtsSegment,
);
const requests: { url: string; init: RequestInit }[] = [];

beforeEach(() => {
    requests.length = 0;
    stored = createDefaultTtsSettings();
    stored.activeProvider = 'openai-compatible';
    stored.autoSwitchVoice = true;
    stored.providers.openai = { apiKey: OPENAI_KEY, voiceId: 'nova' };
    stored.providers['openai-compatible'] = { baseUrl: LOCAL };
    vi.stubGlobal(
        'fetch',
        vi.fn(async (url: string, init: RequestInit = {}) => {
            requests.push({ url, init });
            if (url.endsWith('/models')) return Response.json({ data: [{ id: 'pocket-tts' }] });
            if (url.endsWith('/audio/voices')) {
                return Response.json({ voices: [{ id: 'fr_anne', language: 'fr' }] });
            }
            return new Response(new Uint8Array([0xff, 0xfb, 0x90, 0x00]), {
                headers: { 'Content-Type': 'audio/mpeg' },
            });
        }),
    );
});

afterEach(() => {
    vi.unstubAllGlobals();
});

describe('the OpenAI key and an OpenAI-compatible server', () => {
    it('never reaches the compatible server while it reads, previews or checks languages', async () => {
        const service = new TtsService();
        await service.startPlayback(SEGMENTS, 'fr');
        await vi.waitFor(() =>
            expect(requests.filter((r) => r.url.endsWith('/audio/speech'))).toHaveLength(2),
        );
        await service.previewVoice('fr');
        await service.checkLanguageSupport('fr');

        expect(requests.length).toBeGreaterThan(2);
        expect(requests.every((r) => r.url.startsWith(LOCAL))).toBe(true);
        expect(JSON.stringify(requests.map((r) => r.init.headers))).not.toContain(OPENAI_KEY);
        expect(JSON.stringify(requests.map((r) => String(r.init.body)))).not.toContain(OPENAI_KEY);
        expect(stored.providers['openai-compatible']?.voiceId).toBe('fr_anne');
    });

    it('keeps the OpenAI settings as they were saved', async () => {
        const service = new TtsService();
        await service.startPlayback(SEGMENTS, 'fr');
        await vi.waitFor(() => expect(requests.length).toBeGreaterThan(2));
        expect(stored.providers.openai).toEqual({ apiKey: OPENAI_KEY, voiceId: 'nova' });
    });
});
