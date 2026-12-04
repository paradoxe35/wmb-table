import { describe, expect, it } from 'vitest';
import { isLocalNetworkBaseUrl } from '@shared/ai-provider-input';
import {
    OPENAI_TTS_DEFAULT_BASE_URL,
    customServerDefaultModel,
    openAiServerConnection,
    normalizeOpenAiTtsBaseUrl,
    openAiTtsLocality,
    resolveOpenAiTtsConnection,
} from '@shared/openai-tts-server';

describe('normalizeOpenAiTtsBaseUrl', () => {
    it.each([
        ['  http://127.0.0.1:8000/v1  ', 'http://127.0.0.1:8000/v1'],
        ['http://localhost:8880/v1/', 'http://localhost:8880/v1'],
        ['http://localhost:8880/v1/audio/speech', 'http://localhost:8880/v1'],
        ['http://localhost:8880/v1/audio/speech/', 'http://localhost:8880/v1'],
        ['https://tts.example.org/AUDIO/SPEECH', 'https://tts.example.org'],
        ['http://192.168.1.20:8000', 'http://192.168.1.20:8000'],
    ])('accepts %j as %j', (raw, url) => {
        expect(normalizeOpenAiTtsBaseUrl(raw)).toEqual({ ok: true, url });
    });

    it.each([
        ['', 'empty'],
        ['   ', 'empty'],
        ['localhost:8000/v1', 'scheme'],
        ['ftp://example.com/v1', 'scheme'],
        ['http://exa mple.com', 'invalid'],
        ['http://localhost:8000/v1?token=abc', 'extra'],
        ['http://localhost:8000/v1#voices', 'extra'],
        ['http://user:secret@localhost:8000/v1', 'extra'],
        ['http://user@localhost:8000/v1', 'extra'],
    ] as const)('rejects %j (%s)', (raw, problem) => {
        expect(normalizeOpenAiTtsBaseUrl(raw)).toEqual({ ok: false, problem });
    });
});

describe('resolveOpenAiTtsConnection', () => {
    it('uses the official server and key when no address is saved', () => {
        expect(resolveOpenAiTtsConnection({ apiKey: ' sk-official ' })).toEqual({
            baseUrl: OPENAI_TTS_DEFAULT_BASE_URL,
            apiKey: 'sk-official',
            custom: false,
        });
        expect(resolveOpenAiTtsConnection({})).toEqual({
            baseUrl: OPENAI_TTS_DEFAULT_BASE_URL,
            apiKey: undefined,
            custom: false,
        });
    });

    it('never gives the official key to a custom server', () => {
        const connection = resolveOpenAiTtsConnection({
            apiKey: 'sk-official',
            baseUrl: 'http://localhost:8000/v1',
        });
        expect(connection).toEqual({
            baseUrl: 'http://localhost:8000/v1',
            apiKey: undefined,
            custom: true,
        });
    });

    it('gives a custom server its own key', () => {
        expect(
            resolveOpenAiTtsConnection({
                apiKey: 'sk-official',
                baseUrl: 'http://localhost:8000/v1/',
                serverApiKey: ' local-key ',
            }),
        ).toEqual({ baseUrl: 'http://localhost:8000/v1', apiKey: 'local-key', custom: true });
    });

    it.each([
        'https://api.openai.com/v1',
        'https://api.openai.com/v1/',
        'https://API.openai.com/v1/audio/speech',
        'https://api.openai.com',
        'https://API.OpenAI.com/V1',
        'HTTPS://api.openai.com/v1/',
    ])('treats %j as the official server', (baseUrl) => {
        expect(
            resolveOpenAiTtsConnection({ apiKey: 'sk-official', baseUrl, serverApiKey: 'x' }),
        ).toEqual({ baseUrl: OPENAI_TTS_DEFAULT_BASE_URL, apiKey: 'sk-official', custom: false });
    });

    it('does not treat plain http to OpenAI as the official server', () => {
        const connection = resolveOpenAiTtsConnection({
            apiKey: 'sk-official',
            baseUrl: 'http://api.openai.com/v1',
        });
        expect(connection.custom).toBe(true);
        expect(connection.apiKey).toBeUndefined();
    });

    it('falls back to the official server, with its key, when the saved address is unusable', () => {
        expect(resolveOpenAiTtsConnection({ apiKey: 'sk', baseUrl: 'not a url' })).toEqual({
            baseUrl: OPENAI_TTS_DEFAULT_BASE_URL,
            apiKey: 'sk',
            custom: false,
        });
    });

    it('restoring the default (no address) brings the official key back', () => {
        const cfg = { apiKey: 'sk-official', serverApiKey: 'local-key' };
        expect(resolveOpenAiTtsConnection({ ...cfg, baseUrl: undefined }).apiKey).toBe(
            'sk-official',
        );
        expect(resolveOpenAiTtsConnection({ ...cfg, baseUrl: '' }).apiKey).toBe('sk-official');
    });
});

describe('isLocalNetworkBaseUrl', () => {
    it.each([
        'http://localhost:8000/v1',
        'http://127.0.0.1:8000',
        'http://[::1]:8000/v1',
        'http://0.0.0.0:8000',
        'http://10.0.0.5:8000',
        'http://172.16.4.2:8000',
        'http://172.31.255.1',
        'http://192.168.0.11:8000/v1',
        'http://169.254.10.10',
        'http://[fd12:3456::1]:8000',
        'http://[fe80::1]:8000',
        'http://nas.local:8000',
        'http://pocket.lan:8000',
        'http://box.home.arpa',
        'http://my-nas:8000/v1',
        'http://100.64.0.1:8000',
        'http://100.101.102.103:8000/v1',
        'http://100.127.255.254',
        'http://[::ffff:192.168.1.5]:8000',
        'http://[::ffff:127.0.0.1]:8000',
        'http://[::ffff:10.1.2.3]',
    ])('%s is on this computer or its network', (url) => {
        expect(isLocalNetworkBaseUrl(url)).toBe(true);
    });

    it.each([
        'https://api.openai.com/v1',
        'https://tts.example.org',
        'http://172.32.0.1',
        'http://8.8.8.8',
        'http://192.169.0.1',
        'http://100.63.255.255',
        'http://100.128.0.1',
        'http://[::ffff:8.8.8.8]',
        'not a url',
        '',
    ])('%s is not', (url) => {
        expect(isLocalNetworkBaseUrl(url)).toBe(false);
    });
});

describe('openAiTtsLocality', () => {
    it('is Internet for the official server, even with a stale local address key', () => {
        expect(openAiTtsLocality({})).toBe('remote');
        expect(openAiTtsLocality({ baseUrl: 'https://api.openai.com/v1' })).toBe('remote');
    });

    it('is Local for a server on this computer or the local network', () => {
        expect(openAiTtsLocality({ baseUrl: 'http://127.0.0.1:8000/v1' })).toBe('local');
        expect(openAiTtsLocality({ baseUrl: 'http://192.168.1.4:8000/v1' })).toBe('local');
    });

    it('is Internet for a custom server on the Internet', () => {
        expect(openAiTtsLocality({ baseUrl: 'https://tts.example.org/v1' })).toBe('remote');
    });
});

describe('customServerDefaultModel', () => {
    it('uses the first listed model, or tts-1 when the server lists none', () => {
        expect(customServerDefaultModel(['kokoro', 'tts-1'])).toBe('kokoro');
        expect(customServerDefaultModel([])).toBe('tts-1');
    });
});

describe('openAiServerConnection', () => {
    it('reads from OpenAI with the OpenAI key main has saved', () => {
        expect(
            openAiServerConnection({ kind: 'official' }, { apiKey: 'sk', serverApiKey: 'x' }),
        ).toEqual({
            baseUrl: OPENAI_TTS_DEFAULT_BASE_URL,
            apiKey: 'sk',
            custom: false,
        });
    });

    it('gives a custom server only its own key, never the saved OpenAI key', () => {
        expect(
            openAiServerConnection(
                { kind: 'custom', baseUrl: 'http://localhost:8000/v1/', serverApiKey: 'local' },
                { apiKey: 'sk' },
            ),
        ).toEqual({ baseUrl: 'http://localhost:8000/v1', apiKey: 'local', custom: true });
        expect(
            openAiServerConnection(
                { kind: 'custom', baseUrl: 'http://localhost:8000/v1' },
                { apiKey: 'sk' },
            ).apiKey,
        ).toBeUndefined();
    });

    it('refuses a custom target that is really OpenAI or not a usable address', () => {
        expect(() =>
            openAiServerConnection(
                { kind: 'custom', baseUrl: 'https://api.openai.com/v1', serverApiKey: 'k' },
                {},
            ),
        ).toThrow("Cette URL n'est pas valide.");
        expect(() => openAiServerConnection({ kind: 'custom', baseUrl: 'nope' }, {})).toThrow(
            "Cette URL n'est pas valide.",
        );
    });
});
