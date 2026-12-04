import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { TtsCacheKey, TtsSegment, TtsSettings } from '@shared/tts.types';

const sendToRenderer = vi.fn();

vi.mock('electron-log', () => ({
    default: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('@main/lib/window', () => ({ getMainWindow: () => ({}) }));
vi.mock('@main/ipc/ipc-bridge', () => ({
    sendToRenderer: (...args: unknown[]) => sendToRenderer(...args),
}));
vi.mock('@main/lib/app-paths', () => ({
    getTtsCacheDir: () => '/tmp/tts-cache',
    getTtsResourceDir: () => '/tmp/tts-resources',
}));
vi.mock('@main/services/tts/silence', () => ({ disposeSilenceTrimming: vi.fn() }));

let stored: TtsSettings;
vi.mock('@main/database/repositories/tts.repository', () => ({
    ensureSettings: () => structuredClone(stored),
    updateSettings: (partial: Partial<TtsSettings>) => {
        stored = { ...stored, ...partial };
        return structuredClone(stored);
    },
}));

/** Audio already on disk, by the voice folder it was cached under and its text hash. */
const cached = new Map<string, { path: string; mimeType: string }>();
const lookedUp: TtsCacheKey[] = [];
const cacheId = (key: TtsCacheKey) => `${key.voiceId}/${key.textHash}`;
vi.mock('@main/services/tts/tts-cache', () => ({
    TtsCache: class {
        async setMaxSize() {}
        async flush() {}
        async lookup(key: TtsCacheKey) {
            lookedUp.push(key);
            return cached.get(cacheId(key)) ?? null;
        }
        async set(key: TtsCacheKey) {
            const hit = { path: `/tmp/tts-cache/${cacheId(key)}.mp3`, mimeType: 'audio/mp3' };
            cached.set(cacheId(key), hit);
            return hit;
        }
    },
}));

const synthesized: Array<{ text: string; voiceId?: string }> = [];
let effectiveVoiceFails = false;
const REPLACEMENTS: Record<string, string> = {
    'fr-FR-HenriNeural': 'fr-BE-GerardNeural',
    'fr-FR-DeniseNeural': 'fr-BE-CharlineNeural',
};
const LANGUAGE_VOICES: Record<string, string> = {
    fr: 'fr-BE-GerardNeural',
    en: 'en-US-AndrewNeural',
};

class ProviderStub {
    setConfig() {}
    async getInfo() {
        return {};
    }
    async trimSilence<T>(result: T) {
        return result;
    }
    async synthesize(request: { text: string; voiceId?: string }) {
        synthesized.push({ text: request.text, voiceId: request.voiceId });
        return { audioBase64: '', mimeType: 'audio/mp3' };
    }
}
class EdgeStub extends ProviderStub {
    async effectiveVoiceId(voiceId: string | undefined, language: string) {
        if (effectiveVoiceFails) throw new TypeError('fetch failed');
        if (!voiceId) return LANGUAGE_VOICES[language];
        return REPLACEMENTS[voiceId] ?? voiceId;
    }
}
vi.doMock('@main/services/tts/sherpa.provider', () => ({ SherpaProvider: ProviderStub }));
class OpenAiStub extends ProviderStub {
    async cacheModelKey(cfg?: { model?: string; baseUrl?: string }) {
        return cfg?.baseUrl ? `server-default@${cfg.baseUrl}` : (cfg?.model ?? '');
    }
}
vi.doMock('@main/services/tts/openai.provider', () => ({ OpenAiProvider: OpenAiStub }));
vi.doMock('@main/services/tts/elevenlabs.provider', () => ({ ElevenLabsProvider: ProviderStub }));
vi.doMock('@main/services/tts/cartesia.provider', () => ({ CartesiaProvider: ProviderStub }));
vi.doMock('@main/services/tts/edge.provider', () => ({ EdgeProvider: EdgeStub }));

const { TtsService } = await import('@main/services/tts/tts.service');

const TEXTS = ['Au commencement était la Parole.', 'Et la Parole était avec Dieu.', 'Amen.'];
const SEGMENTS = TEXTS.map((text, index) => ({ index, text }) as TtsSegment);

function settings(
    edge: { voiceId?: string },
    activeProvider: TtsSettings['activeProvider'] = 'edge',
) {
    return {
        activeProvider,
        autoSwitchVoice: false,
        cacheMaxSizeMb: 100,
        rate: 1,
        providers: { edge, sherpa: { voiceId: 'vits-fr' } },
    } as unknown as TtsSettings;
}

async function read(language = 'fr') {
    const service = new TtsService();
    await service.startPlayback(SEGMENTS, language);
    await vi.waitFor(() => expect(synthesized.length + cachedReads()).toBeGreaterThanOrEqual(3));
    return service;
}

/** Segments served from the cache instead of being synthesized. */
const cachedReads = () => lookedUp.length - synthesized.length;
const settingsPushes = () =>
    sendToRenderer.mock.calls.filter((call) => call[1] === 'push:ttsSettingsChanged');

beforeEach(() => {
    synthesized.length = 0;
    lookedUp.length = 0;
    cached.clear();
    sendToRenderer.mockClear();
    effectiveVoiceFails = false;
});

describe('TtsService voice of a reading', () => {
    it('asks for and caches under the voice Edge will really use', async () => {
        stored = settings({ voiceId: 'fr-FR-HenriNeural' });
        await read();
        expect(synthesized.map((s) => s.voiceId)).toEqual(Array(3).fill('fr-BE-GerardNeural'));
        expect(new Set(lookedUp.map((key) => key.voiceId))).toEqual(
            new Set(['fr-BE-GerardNeural']),
        );
    });

    it('never plays audio cached under a dropped voice, which Edge mixed with another one', async () => {
        stored = settings({ voiceId: 'fr-FR-DeniseNeural' });
        const service = new TtsService();
        await service.startPlayback(SEGMENTS.slice(0, 1), 'fr');
        const hash = lookedUp[0].textHash;
        cached.clear();
        lookedUp.length = 0;
        synthesized.length = 0;
        cached.set(`fr-FR-DeniseNeural/${hash}`, {
            path: '/old/denise.mp3',
            mimeType: 'audio/mp3',
        });
        stored = settings({ voiceId: 'fr-FR-DeniseNeural' });

        await read();

        expect(synthesized.map((s) => s.voiceId)).toEqual(Array(3).fill('fr-BE-CharlineNeural'));
        const played = sendToRenderer.mock.calls
            .filter((call) => call[1] === 'push:ttsSegmentAudio')
            .map((call) => call[2].audioUrl as string);
        expect(played.some((url) => url.includes('old'))).toBe(false);
    });

    it('saves the replacement and tells the settings view, once', async () => {
        stored = settings({ voiceId: 'fr-FR-DeniseNeural' });
        await read();
        expect(stored.providers.edge?.voiceId).toBe('fr-BE-CharlineNeural');
        expect(settingsPushes()).toHaveLength(1);
        expect(settingsPushes()[0][2].providers.edge.voiceId).toBe('fr-BE-CharlineNeural');

        sendToRenderer.mockClear();
        await read();
        expect(settingsPushes()).toHaveLength(0);
    });

    it('uses the voice of the reading language when none is chosen, without saving it', async () => {
        stored = settings({});
        await read('en');
        expect(synthesized.map((s) => s.voiceId)).toEqual(Array(3).fill('en-US-AndrewNeural'));
        expect(lookedUp.every((key) => key.voiceId === 'en-US-AndrewNeural')).toBe(true);
        expect(stored.providers.edge?.voiceId).toBeUndefined();
        expect(settingsPushes()).toHaveLength(0);
    });

    it('keeps a listed voice as it is', async () => {
        stored = settings({ voiceId: 'fr-BE-CharlineNeural' });
        await read();
        expect(synthesized.map((s) => s.voiceId)).toEqual(Array(3).fill('fr-BE-CharlineNeural'));
        expect(settingsPushes()).toHaveLength(0);
    });

    it('reads with the chosen voice when the replacement cannot be looked up', async () => {
        stored = settings({ voiceId: 'fr-FR-HenriNeural' });
        effectiveVoiceFails = true;
        await read();
        expect(synthesized.map((s) => s.voiceId)).toEqual(Array(3).fill('fr-FR-HenriNeural'));
        expect(stored.providers.edge?.voiceId).toBe('fr-FR-HenriNeural');
    });

    it('leaves providers that never replace a voice alone', async () => {
        stored = settings({ voiceId: 'fr-FR-HenriNeural' }, 'sherpa');
        await read();
        expect(synthesized.map((s) => s.voiceId)).toEqual(Array(3).fill('vits-fr'));
        expect(settingsPushes()).toHaveLength(0);
    });

    it('caches under the model key the provider gives, so servers and their defaults never mix', async () => {
        const modelFor = async (baseUrl?: string) => {
            lookedUp.length = 0;
            stored = settings({}, baseUrl ? 'openai-compatible' : 'openai');
            stored.providers[baseUrl ? 'openai-compatible' : 'openai'] = {
                voiceId: 'alloy',
                model: 'tts-1',
                baseUrl,
            };
            await new TtsService().startPlayback(SEGMENTS.slice(0, 1), 'fr');
            return lookedUp[0].model;
        };
        expect(await modelFor(undefined)).toBe('tts-1');
        expect(await modelFor('http://127.0.0.1:8000/v1')).toBe(
            'server-default@http://127.0.0.1:8000/v1',
        );
    });

    it('keeps the saved model as the key for providers without one', async () => {
        stored = settings({ voiceId: 'fr-BE-CharlineNeural' });
        stored.providers.edge = { voiceId: 'fr-BE-CharlineNeural', model: 'm' };
        await read();
        expect(lookedUp.every((key) => key.model === 'm')).toBe(true);
    });
});
