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

function choose(
    choice: { voiceId?: string; model?: string; voiceLanguage?: string },
    autoSwitchVoice = true,
) {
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

const ENGLISH = [{ index: 0, text: 'In the beginning was the Word.' } as TtsSegment];
const saved = () => stored.providers['openai-compatible'];
const settingsPushes = () =>
    sendToRenderer.mock.calls.filter((call) => call[1] === 'push:ttsSettingsChanged');

describe('reading with a voice chosen on an OpenAI-compatible server', () => {
    it.each([true, false])(
        'keeps jane for the reading, the test and the settings, auto-switch %s',
        async (autoSwitchVoice) => {
            choose({ model: 'french', voiceId: 'jane', voiceLanguage: 'fr' }, autoSwitchVoice);
            const service = new TtsService();

            expect(await service.resolveConfigForLanguage('fr')).toBeNull();
            await service.previewVoice('fr');
            await service.startPlayback(FRENCH, 'fr');
            await vi.waitFor(() => expect(spoken).toHaveLength(2));

            expect(spoken.map((body) => body.voice)).toEqual(['jane', 'jane']);
            expect(saved()).toMatchObject({ model: 'french', voiceId: 'jane' });
            expect(settingsPushes()).toHaveLength(0);
        },
    );

    it('tests the voice picked in the settings', async () => {
        choose({ model: 'french', voiceId: 'estelle' });
        await new TtsService().previewVoice('fr', 'michael');
        expect(spoken[0]).toMatchObject({ voice: 'michael', model: 'french' });
    });

    it('fills in the model and voice of the library language on a new setup', async () => {
        choose({});
        const resolved = await new TtsService().resolveConfigForLanguage('fr');
        expect(resolved?.providers['openai-compatible']).toMatchObject({
            model: 'french',
            voiceId: 'estelle',
        });
    });
});

describe('the automatic voice switch on an OpenAI-compatible server', () => {
    it('moves to English when the library does, keeping jane', async () => {
        choose({ model: 'french', voiceId: 'jane' });
        await new TtsService().resolveConfigForLanguage('en');
        expect(saved()).toMatchObject({ model: 'english', voiceId: 'jane' });
    });

    it("moves to Swahili with its own model and voice, since jane can't use it", async () => {
        choose({ model: 'french', voiceId: 'jane' });
        await new TtsService().resolveConfigForLanguage('sw');
        expect(saved()).toMatchObject({ model: 'africa-swh', voiceId: 'swh' });
    });

    it('comes back to French with estelle after Swahili', async () => {
        choose({ model: 'french', voiceId: 'jane' });
        const service = new TtsService();
        await service.resolveConfigForLanguage('sw');
        await service.resolveConfigForLanguage('fr');
        expect(saved()).toMatchObject({ model: 'french', voiceId: 'estelle' });
    });

    it("reads French with the French model's voice when a cloned voice can't use it", async () => {
        choose({ model: 'africa-swh', voiceId: 'papa' });
        const service = new TtsService();
        await service.resolveConfigForLanguage('fr');
        await service.previewVoice('fr');

        expect(saved()).toMatchObject({ model: 'french', voiceId: 'estelle' });
        expect(spoken[0]).toMatchObject({ model: 'french', voice: 'estelle' });
    });

    it('changes nothing when the switch is off, even when reading another language', async () => {
        choose({ model: 'french', voiceId: 'jane' }, false);
        await new TtsService().startPlayback(ENGLISH, 'en');
        await vi.waitFor(() => expect(spoken).toHaveLength(1));

        expect(spoken[0]).toMatchObject({ model: 'french', voice: 'jane' });
        expect(saved()).toMatchObject({ model: 'french', voiceId: 'jane' });
    });

    it('reads a document in another language with its model, for that reading only', async () => {
        choose({ model: 'french', voiceId: 'michael' });
        const service = new TtsService();
        await service.startPlayback(FRENCH, 'fr', 0, 'fr');
        await vi.waitFor(() => expect(spoken).toHaveLength(1));
        expect(spoken[0]).toMatchObject({ model: 'french', voice: 'michael' });

        await service.startPlayback(ENGLISH, 'en', 0, 'fr');
        await vi.waitFor(() => expect(spoken).toHaveLength(2));
        expect(spoken[1]).toMatchObject({ model: 'english', voice: 'michael' });
        expect(saved()).toMatchObject({ model: 'french', voiceId: 'michael' });
        expect(settingsPushes()).toHaveLength(0);
    });

    it('keeps the English model picked by hand in a French library until the library changes', async () => {
        choose({ model: 'english', voiceId: 'jane' });
        const service = new TtsService();

        await service.previewVoice('fr');
        await service.startPlayback(FRENCH, 'fr', 0, 'fr');
        await vi.waitFor(() => expect(spoken).toHaveLength(2));
        expect(spoken.map((body) => body.model)).toEqual(['english', 'english']);
        expect(saved()).toMatchObject({ model: 'english', voiceId: 'jane' });

        await service.resolveConfigForLanguage('en');
        expect(saved()).toMatchObject({ model: 'english' });
        await service.resolveConfigForLanguage('fr');
        expect(saved()).toMatchObject({ model: 'french' });
    });
});
