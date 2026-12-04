import { afterEach, describe, expect, it, vi } from 'vitest';
import { TTS_SERVER_ERRORS, TTS_SERVER_REPLY_PREFIX } from '@shared/openai-tts-server';
import { parseMp3Frames } from '@main/services/tts/mp3';
import { decodeWav } from '@main/services/tts/wav';
import { startMockTtsServer, type MockTtsServer } from '../e2e/mock-tts/server';

vi.mock('electron-log', () => ({
    default: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

const { OpenAiProvider } = await import('@main/services/tts/openai.provider');

let server: MockTtsServer | null = null;

afterEach(async () => {
    await server?.close();
    server = null;
});

async function providerFor(
    options: Parameters<typeof startMockTtsServer>[0],
    cfg: Record<string, string> = {},
) {
    server = await startMockTtsServer(options);
    const provider = new OpenAiProvider();
    provider.setConfig({ apiKey: 'sk-official-never-sent', baseUrl: server.baseUrl, ...cfg });
    return provider;
}

const decoded = (base64: string) => Buffer.from(base64, 'base64');

describe('OpenAI voice against an OpenAI-compatible server', () => {
    it('reads wav audio, without any key', async () => {
        const provider = await providerFor({ format: 'wav' }, { voiceId: 'fr_anne' });
        const result = await provider.synthesize({ text: 'Bonjour à tous.', language: 'fr' });

        expect(result.mimeType).toBe('audio/wav');
        expect(decodeWav(decoded(result.audioBase64))?.samples.length).toBeGreaterThan(1000);
        const trimmed = await provider.trimSilence(result);
        expect(decodeWav(decoded(trimmed.audioBase64))).not.toBeNull();

        const speech = server!.requests.find((r) => r.path === '/v1/audio/speech')!;
        expect(speech.authorization).toBeNull();
        expect(speech.body).toMatchObject({ input: 'Bonjour à tous.', voice: 'fr_anne' });
    });

    it('reads mp3 audio', async () => {
        const provider = await providerFor({ format: 'mp3' }, { voiceId: 'fr_anne', model: 'm' });
        const result = await provider.synthesize({ text: 'Bonjour.', language: 'fr' });

        expect(result.mimeType).toBe('audio/mp3');
        expect(parseMp3Frames(decoded(result.audioBase64)).length).toBeGreaterThan(5);
    });

    it('lists models and voices, in both list shapes', async () => {
        for (const voiceListShape of ['voices', 'data'] as const) {
            const provider = await providerFor({ voiceListShape });
            const catalog = await provider.listServerCatalog({
                baseUrl: server!.baseUrl,
                custom: true,
            });
            expect(catalog.models).toEqual(['pocket-tts', 'tts-1']);
            expect(catalog.voices.map((v) => [v.id, v.name, v.languageCodes])).toEqual([
                ['fr_anne', 'Anne', ['fr']],
                ['fr_paul', 'Paul', ['fr']],
                ['en_mary', 'Mary', ['en']],
            ]);
            await server!.close();
            server = null;
        }
    });

    it('gives empty lists for a server without list endpoints, and still reads', async () => {
        const provider = await providerFor({ missing: ['/v1/models', '/v1/audio/voices'] });
        const catalog = await provider.listServerCatalog({
            baseUrl: server!.baseUrl,
            custom: true,
        });
        expect(catalog).toEqual({ models: [], voices: [] });

        await provider.synthesize({ text: 'Salut.', language: 'fr' });
        const speech = server!.requests.find((r) => r.path === '/v1/audio/speech')!;
        expect(speech.body).toMatchObject({ model: 'tts-1', voice: 'alloy' });
    });

    it('picks a listed voice of the document language when none is chosen', async () => {
        const provider = await providerFor({});
        await provider.synthesize({ text: 'Hello.', language: 'en' });
        const speech = server!.requests.find((r) => r.path === '/v1/audio/speech')!;
        expect(speech.body).toMatchObject({ model: 'pocket-tts', voice: 'en_mary' });
    });

    it('sends the server key when the server asks for one', async () => {
        const provider = await providerFor(
            { apiKey: 'server-secret' },
            { serverApiKey: 'server-secret', voiceId: 'fr_anne', model: 'pocket-tts' },
        );
        await provider.synthesize({ text: 'Bonjour.', language: 'fr' });
        const catalog = await provider.listServerCatalog({
            baseUrl: server!.baseUrl,
            apiKey: 'server-secret',
            custom: true,
        });

        expect(catalog.voices).toHaveLength(3);
        expect(server!.requests.every((r) => r.authorization === 'Bearer server-secret')).toBe(
            true,
        );
        expect(JSON.stringify(server!.requests)).not.toContain('sk-official-never-sent');
    });

    it('explains a missing or wrong server key', async () => {
        const provider = await providerFor(
            { apiKey: 'server-secret' },
            { voiceId: 'fr_anne', model: 'pocket-tts' },
        );
        await expect(provider.synthesize({ text: 'a', language: 'fr' })).rejects.toThrow(
            TTS_SERVER_ERRORS.auth,
        );
        await expect(
            provider.listServerCatalog({ baseUrl: server!.baseUrl, custom: true }),
        ).rejects.toThrow(TTS_SERVER_ERRORS.auth);
    });

    it('passes on the server error text and explains an unknown voice', async () => {
        const provider = await providerFor({}, { voiceId: 'missing_voice', model: 'm' });
        await expect(provider.synthesize({ text: 'a', language: 'fr' })).rejects.toThrow(
            TTS_SERVER_ERRORS.notFound,
        );
        await expect(provider.synthesize({ text: '   ', language: 'fr' })).rejects.toThrow(
            `${TTS_SERVER_REPLY_PREFIX}Input is empty`,
        );
    });

    it('explains a server that is not running', async () => {
        const provider = await providerFor({}, { voiceId: 'fr_anne', model: 'm' });
        const baseUrl = server!.baseUrl;
        await server!.close();
        server = null;

        await expect(provider.synthesize({ text: 'a', language: 'fr' })).rejects.toThrow(
            TTS_SERVER_ERRORS.unreachable,
        );
        await expect(provider.listServerCatalog({ baseUrl, custom: true })).rejects.toThrow(
            TTS_SERVER_ERRORS.unreachable,
        );
    }, 20_000);
});
