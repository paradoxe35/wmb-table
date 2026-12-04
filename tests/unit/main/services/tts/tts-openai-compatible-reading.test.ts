import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    createDefaultTtsSettings,
    type TtsCacheKey,
    type TtsSegment,
    type TtsSettings,
} from '@shared/tts.types';
import { POCKET_MODELS_JSON, POCKET_VOICES_JSON } from '../../../../helpers/pocket-tts-fixture';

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
}
vi.doMock('@main/services/tts/sherpa.provider', () => ({ SherpaProvider: ProviderStub }));
vi.doMock('@main/services/tts/elevenlabs.provider', () => ({ ElevenLabsProvider: ProviderStub }));
vi.doMock('@main/services/tts/cartesia.provider', () => ({ CartesiaProvider: ProviderStub }));
vi.doMock('@main/services/tts/edge.provider', () => ({ EdgeProvider: ProviderStub }));

const { TtsService } = await import('@main/services/tts/tts.service');

const SERVER = 'http://127.0.0.1:8000/v1';
const FRENCH = [{ index: 0, text: 'Au commencement était la Parole.' } as TtsSegment];
const spoken: Array<{ model: string; voice: string }> = [];

function choose(choice: { voiceId?: string; model?: string }, autoSwitchVoice = true) {
    stored = createDefaultTtsSettings();
    stored.activeProvider = 'openai-compatible';
    stored.autoSwitchVoice = autoSwitchVoice;
    stored.providers['openai-compatible'] = { baseUrl: SERVER, ...choice };
}

beforeEach(() => {
    spoken.length = 0;
    sendToRenderer.mockClear();
    vi.stubGlobal(
        'fetch',
        vi.fn(async (url: string, init: RequestInit = {}) => {
            if (url.endsWith('/models')) return Response.json(POCKET_MODELS_JSON);
            if (url.endsWith('/audio/voices')) return Response.json(POCKET_VOICES_JSON);
            spoken.push(JSON.parse(String(init.body)));
            return new Response(new Uint8Array([0xff, 0xfb, 0x90, 0x00]), {
                headers: { 'Content-Type': 'audio/mpeg' },
            });
        }),
    );
});

afterEach(() => {
    vi.unstubAllGlobals();
});

describe('reading French with a voice chosen on an OpenAI-compatible server', () => {
    it.each([true, false])(
        'keeps jane for the reading, the test and the settings, auto-switch %s',
        async (autoSwitchVoice) => {
            choose({ voiceId: 'jane' }, autoSwitchVoice);
            const service = new TtsService();

            expect(await service.resolveConfigForLanguage('fr')).toBeNull();
            await service.previewVoice('fr');
            await service.startPlayback(FRENCH, 'fr');
            await vi.waitFor(() => expect(spoken).toHaveLength(2));

            expect(spoken.map((body) => body.voice)).toEqual(['jane', 'jane']);
            expect(stored.providers['openai-compatible'].voiceId).toBe('jane');
            expect(sendToRenderer.mock.calls.map((call) => call[1])).not.toContain(
                'push:ttsSettingsChanged',
            );
        },
    );

    it('tests the voice picked in the settings', async () => {
        choose({ voiceId: 'estelle' });
        await new TtsService().previewVoice('fr', 'michael');
        expect(spoken[0]).toMatchObject({ voice: 'michael', model: 'french' });
    });

    it('keeps a chosen model of another language, and warns about it', async () => {
        choose({ voiceId: 'jane', model: 'english' });
        const service = new TtsService();

        expect(await service.resolveConfigForLanguage('fr')).toBeNull();
        const warnings = await service.choiceWarnings('fr');
        await service.startPlayback(FRENCH, 'fr');
        await vi.waitFor(() => expect(spoken).toHaveLength(1));

        expect(spoken[0]).toMatchObject({ voice: 'jane', model: 'english' });
        expect(warnings).toEqual([
            { kind: 'modelLanguage', model: 'english', modelLanguage: 'en', language: 'fr' },
        ]);
    });

    it('reads with the French model and its voice when nothing is chosen, without saving them', async () => {
        choose({});
        const service = new TtsService();
        const warnings = await service.choiceWarnings('fr');
        await service.startPlayback(FRENCH, 'fr');
        await vi.waitFor(() => expect(spoken).toHaveLength(1));

        expect(spoken[0]).toMatchObject({ voice: 'estelle', model: 'french' });
        expect(warnings).toEqual([]);
        expect(stored.providers['openai-compatible']).toEqual({ baseUrl: SERVER });
    });

    it('notes a voice the server does not list only in the settings', async () => {
        choose({ voiceId: 'af_bella+af_sky' });
        expect(await new TtsService().choiceWarnings('fr')).toEqual([]);
    });

    it('warns, without swapping it, about a voice that cannot read French', async () => {
        choose({ voiceId: 'swh' });
        const service = new TtsService();
        const warnings = await service.choiceWarnings('fr');
        await service.startPlayback(FRENCH, 'fr');

        expect(warnings).toEqual([{ kind: 'voiceLanguage', voice: 'swh', language: 'fr' }]);
        expect(stored.providers['openai-compatible'].voiceId).toBe('swh');
    });
});
