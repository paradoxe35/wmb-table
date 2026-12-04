import { describe, expect, it } from 'vitest';
import { isLocalNetworkBaseUrl } from '@shared/ai-provider-input';
import {
    OPENAI_TTS_DEFAULT_BASE_URL,
    compatibleServerConnection,
    compatibleServerLocality,
    customServerDefaultModel,
    officialOpenAiConnection,
    openAiServerConnection,
    normalizeOpenAiTtsBaseUrl,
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

describe('officialOpenAiConnection', () => {
    it('always reads from api.openai.com with the OpenAI key', () => {
        expect(officialOpenAiConnection({ apiKey: ' sk-official ' })).toEqual({
            baseUrl: OPENAI_TTS_DEFAULT_BASE_URL,
            apiKey: 'sk-official',
            custom: false,
        });
        expect(officialOpenAiConnection({})).toEqual({
            baseUrl: OPENAI_TTS_DEFAULT_BASE_URL,
            apiKey: undefined,
            custom: false,
        });
    });

    it('ignores an address left in older settings', () => {
        expect(
            officialOpenAiConnection({ apiKey: 'sk', baseUrl: 'http://localhost:8000/v1' }).baseUrl,
        ).toBe(OPENAI_TTS_DEFAULT_BASE_URL);
    });
});

describe('compatibleServerConnection', () => {
    it('is not configured without a usable address', () => {
        expect(compatibleServerConnection({})).toBeNull();
        expect(compatibleServerConnection({ baseUrl: '  ' })).toBeNull();
        expect(compatibleServerConnection({ baseUrl: 'localhost:8000', apiKey: 'k' })).toBeNull();
    });

    it('reads from the saved address with its own key, or none', () => {
        expect(
            compatibleServerConnection({ baseUrl: 'http://localhost:8000/v1/', apiKey: ' k ' }),
        ).toEqual({ baseUrl: 'http://localhost:8000/v1', apiKey: 'k', custom: true });
        expect(compatibleServerConnection({ baseUrl: 'http://localhost:8000/v1' })?.apiKey).toBe(
            undefined,
        );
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

describe('compatibleServerLocality', () => {
    it('is Local for a server on this computer or the local network', () => {
        expect(compatibleServerLocality({ baseUrl: 'http://127.0.0.1:8000/v1' })).toBe('local');
        expect(compatibleServerLocality({ baseUrl: 'http://192.168.1.4:8000/v1' })).toBe('local');
    });

    it('is Internet for a server on the Internet, or none yet', () => {
        expect(compatibleServerLocality({ baseUrl: 'https://tts.example.org/v1' })).toBe('remote');
        expect(compatibleServerLocality({})).toBe('remote');
    });
});

describe('customServerDefaultModel', () => {
    const POCKET = [
        { id: 'english', language: 'en' },
        { id: 'french', language: 'fr' },
        { id: 'africa-swh', language: 'sw' },
        { id: 'tts-1' },
    ];

    it('uses the first listed model, or tts-1 when the server lists none', () => {
        expect(customServerDefaultModel([{ id: 'kokoro' }, { id: 'tts-1' }])).toBe('kokoro');
        expect(customServerDefaultModel([])).toBe('tts-1');
    });

    it('picks the model of the reading language when models name their language', () => {
        expect(customServerDefaultModel(POCKET, 'fr')).toBe('french');
        expect(customServerDefaultModel(POCKET, 'fr-CA')).toBe('french');
        expect(customServerDefaultModel(POCKET, 'en')).toBe('english');
        expect(customServerDefaultModel(POCKET, 'swa')).toBe('africa-swh');
    });

    it('falls back to the first model for a language no model speaks', () => {
        expect(customServerDefaultModel(POCKET, 'de')).toBe('english');
    });
});

describe('openAiServerConnection', () => {
    it('reads from OpenAI with the OpenAI key main has saved', () => {
        expect(openAiServerConnection({ kind: 'official' }, { apiKey: 'sk' })).toEqual({
            baseUrl: OPENAI_TTS_DEFAULT_BASE_URL,
            apiKey: 'sk',
            custom: false,
        });
    });

    it('gives a compatible server only its own key, never the saved OpenAI key', () => {
        expect(
            openAiServerConnection(
                { kind: 'compatible', baseUrl: 'http://localhost:8000/v1/', apiKey: 'local' },
                { apiKey: 'sk' },
            ),
        ).toEqual({ baseUrl: 'http://localhost:8000/v1', apiKey: 'local', custom: true });
        expect(
            openAiServerConnection(
                { kind: 'compatible', baseUrl: 'http://localhost:8000/v1' },
                { apiKey: 'sk' },
            ).apiKey,
        ).toBeUndefined();
    });

    it('refuses a compatible target without a usable address', () => {
        expect(() => openAiServerConnection({ kind: 'compatible', baseUrl: 'nope' }, {})).toThrow(
            "Cette URL n'est pas valide.",
        );
    });
});
