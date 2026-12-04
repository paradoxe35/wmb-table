import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { TtsSegment } from '@shared/tts.types';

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
vi.mock('@main/database/repositories/tts.repository', () => ({
    ensureSettings: () => ({
        activeProvider: 'sherpa',
        autoSwitchVoice: false,
        cacheMaxSizeMb: 100,
        rate: 1,
        providers: { sherpa: { voiceId: 'vits-fr' } },
    }),
}));
vi.mock('@main/services/tts/tts-cache', () => ({
    TtsCache: class {
        async setMaxSize() {}
    },
}));

class ProviderStub {
    setConfig() {}
}
for (const module of [
    '@main/services/tts/sherpa.provider',
    '@main/services/tts/openai.provider',
    '@main/services/tts/elevenlabs.provider',
    '@main/services/tts/edge.provider',
    '@main/services/tts/cartesia.provider',
]) {
    vi.doMock(module, () => ({
        SherpaProvider: ProviderStub,
        OpenAiProvider: ProviderStub,
        ElevenLabsProvider: ProviderStub,
        EdgeProvider: ProviderStub,
        CartesiaProvider: ProviderStub,
    }));
}

const { TtsService } = await import('@main/services/tts/tts.service');

const SEGMENTS = ['Un.', 'Deux.', 'Trois.'].map(
    (text, index) => ({ index, text, paragraphIndex: index + 1 }) as TtsSegment,
);

function lastState() {
    return sendToRenderer.mock.calls
        .filter((call) => call[1] === 'push:ttsPlaybackState')
        .at(-1)?.[2];
}

/** The first segment stays in synthesis until `finish` is called. */
function serviceWithSlowFirstSegment() {
    const service = new TtsService();
    let finish = () => {};
    const firstReady = new Promise<void>((resolve) => (finish = resolve));
    Object.assign(service, {
        prepareSegment: async (segment: TtsSegment) => {
            if (segment.index === 0) await firstReady;
            return { path: `/tmp/tts-cache/${segment.index}.wav`, mimeType: 'audio/wav' };
        },
    });
    return { service, finish };
}

beforeEach(() => {
    sendToRenderer.mockClear();
});

describe('TtsService pause and resume', () => {
    it('stays paused when the first segment arrives after a pause', async () => {
        const { service, finish } = serviceWithSlowFirstSegment();
        const started = service.startPlayback(SEGMENTS, 'fr');
        await vi.waitFor(() => expect(lastState()?.status).toBe('loading'));

        service.pause();
        finish();
        await started;

        expect(lastState()).toMatchObject({ status: 'paused', currentSegmentIndex: 0 });

        service.resume();
        expect(lastState()).toMatchObject({ status: 'playing', currentSegmentIndex: 0 });
    });

    it('does not move to the next segment while paused', async () => {
        const { service, finish } = serviceWithSlowFirstSegment();
        finish();
        await service.startPlayback(SEGMENTS, 'fr');

        service.pause();
        await service.onSegmentComplete();
        expect(lastState()).toMatchObject({ status: 'paused', currentSegmentIndex: 0 });
    });

    it('ignores a pause once the reading has stopped', () => {
        const service = new TtsService();
        service.pause();
        expect(lastState()).toBeUndefined();

        service.stop();
        sendToRenderer.mockClear();
        service.pause();
        expect(lastState()).toBeUndefined();
    });
});
