import { statSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
    TTS_REFERENCE_VOICES,
    createDefaultTtsSettings,
    referenceVoiceCloneRequest,
    type TtsSettings,
} from '@shared/tts.types';
import { TTS_SERVER_REPLY_PREFIX } from '@shared/openai-tts-server';
import { startMockTtsServer, type MockTtsServer } from '../e2e/mock-tts/server';

const RESOURCES = resolve(import.meta.dirname, '../../resources/tts');

vi.mock('electron-log', () => ({
    default: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('@main/lib/window', () => ({ getMainWindow: () => null }));
vi.mock('@main/ipc/ipc-bridge', () => ({ sendToRenderer: vi.fn() }));
vi.mock('@main/lib/app-paths', () => ({
    getTtsCacheDir: () => '/tmp/tts-reference-clone-cache',
    getTtsResourceDir: () => RESOURCES,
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
vi.mock('@main/services/tts/tts-cache', () => ({
    TtsCache: class {
        async setMaxSize() {}
        async flush() {}
    },
}));
class ProviderStub {
    setConfig() {}
}
vi.doMock('@main/services/tts/sherpa.provider', () => ({ SherpaProvider: ProviderStub }));
vi.doMock('@main/services/tts/edge.provider', () => ({ EdgeProvider: ProviderStub }));
vi.doMock('@main/services/tts/elevenlabs.provider', () => ({ ElevenLabsProvider: ProviderStub }));
vi.doMock('@main/services/tts/cartesia.provider', () => ({ CartesiaProvider: ProviderStub }));

const { TtsService } = await import('@main/services/tts/tts.service');

let server: MockTtsServer | null = null;

afterEach(async () => {
    await server?.close();
    server = null;
});

async function cloneReferenceOn(cloning: 'open' | 'consent') {
    server = await startMockTtsServer({ cloning });
    stored = createDefaultTtsSettings();
    stored.activeProvider = 'openai-compatible';
    stored.providers['openai-compatible'] = { baseUrl: server.baseUrl };
    const service = new TtsService();
    await service.reloadSettings();
    const [reference] = TTS_REFERENCE_VOICES;
    const audio = service.getReferenceVoiceAudio(reference.id);
    return service.cloneVoice(
        'openai-compatible',
        referenceVoiceCloneRequest(reference, audio, 'fr'),
    );
}

describe('cloning the bundled reference voice on an OpenAI-compatible server', () => {
    it('uploads the bundled mp3 as it is, in French, in one step', async () => {
        const { voiceId } = await cloneReferenceOn('open');

        const upload = server!.requests.find(
            (r) => r.method === 'POST' && r.path === '/v1/audio/voices',
        );
        const [reference] = TTS_REFERENCE_VOICES;
        expect(upload?.form).toMatchObject({
            name: reference.id,
            language: 'fr',
            audio_sample: {
                fileName: reference.fileName,
                type: 'audio/mpeg',
                size: statSync(resolve(RESOURCES, reference.fileName)).size,
            },
        });
        expect(server!.clonedVoices.map((voice) => voice.id)).toEqual([voiceId]);
    });

    it('is refused by a server that asks for consent first', async () => {
        await expect(cloneReferenceOn('consent')).rejects.toThrow(
            `${TTS_SERVER_REPLY_PREFIX}A valid consent is required`,
        );
    });
});
