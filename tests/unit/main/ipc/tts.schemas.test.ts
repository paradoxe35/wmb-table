import { describe, expect, it } from 'vitest';
import {
    clonedVoiceIdSchema,
    openAiServerTargetSchema,
    parseTtsInput,
    voiceCloneInputSchema,
} from '@main/ipc/tts.schemas';
import { TTS_CLONE_MAX_UPLOAD_BYTES } from '@shared/openai-tts-server';

const base64Of = (bytes: number) => 'A'.repeat(Math.ceil(bytes / 3) * 4);
const SAMPLE = { audioBase64: base64Of(100), mimeType: 'audio/wav', fileName: 'a.wav' };

describe('openAiServerTargetSchema', () => {
    it('accepts the official server and a custom http(s) server', () => {
        expect(parseTtsInput(openAiServerTargetSchema, { kind: 'official' }, 'target')).toEqual({
            kind: 'official',
        });
        const custom = { kind: 'compatible', baseUrl: 'http://127.0.0.1:8000/v1', apiKey: 'k' };
        expect(parseTtsInput(openAiServerTargetSchema, custom, 'target')).toEqual(custom);
    });

    it.each([
        { kind: 'compatible', baseUrl: 'ftp://x/v1' },
        { kind: 'compatible', baseUrl: 'not a url' },
        { kind: 'compatible', baseUrl: 42 },
        { kind: 'compatible', baseUrl: 'http://x/v1', apiKey: 5 },
        { kind: 'official', apiKey: 'sk' },
        { kind: 'other' },
        null,
    ])('refuses %j', (target) => {
        expect(() => parseTtsInput(openAiServerTargetSchema, target, 'target')).toThrow(
            /Invalid target/,
        );
    });
});

describe('voiceCloneInputSchema', () => {
    const REQUEST = {
        name: 'Papa',
        language: 'fr',
        audioBase64: SAMPLE.audioBase64,
        sample: { mimeType: 'audio/wav', fileName: 'a.wav' },
        consent: SAMPLE,
    };

    it('accepts a sample and a consent clip within the size limit', () => {
        expect(parseTtsInput(voiceCloneInputSchema, REQUEST, 'clone')).toEqual(REQUEST);
        const largest = base64Of(TTS_CLONE_MAX_UPLOAD_BYTES);
        expect(() =>
            parseTtsInput(voiceCloneInputSchema, { ...REQUEST, audioBase64: largest }, 'clone'),
        ).not.toThrow();
    });

    it.each([
        ['a sample over 10 MB', { audioBase64: base64Of(TTS_CLONE_MAX_UPLOAD_BYTES + 3) }],
        [
            'a consent clip over 10 MB',
            { consent: { ...SAMPLE, audioBase64: base64Of(TTS_CLONE_MAX_UPLOAD_BYTES + 3) } },
        ],
        ['an empty name', { name: '  ' }],
        ['a name that is not text', { name: 3 }],
        ['a sample that is not text', { audioBase64: [1, 2] }],
        ['a consent clip without a type', { consent: { ...SAMPLE, mimeType: undefined } }],
    ])('refuses %s', (_label, change) => {
        expect(() =>
            parseTtsInput(voiceCloneInputSchema, { ...REQUEST, ...change }, 'clone'),
        ).toThrow(/Invalid clone/);
    });
});

describe('clonedVoiceIdSchema', () => {
    it('takes a voice id and refuses anything else', () => {
        expect(parseTtsInput(clonedVoiceIdSchema, 'voice_1', 'voice id')).toBe('voice_1');
        expect(() => parseTtsInput(clonedVoiceIdSchema, '', 'voice id')).toThrow();
        expect(() => parseTtsInput(clonedVoiceIdSchema, 'x'.repeat(300), 'voice id')).toThrow();
        expect(() => parseTtsInput(clonedVoiceIdSchema, { id: 'x' }, 'voice id')).toThrow();
    });
});
