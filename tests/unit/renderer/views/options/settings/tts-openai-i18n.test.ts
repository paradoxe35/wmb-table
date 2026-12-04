import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import en from '@shared/i18n/locales/en';
import es from '@shared/i18n/locales/es';
import pt from '@shared/i18n/locales/pt';
import sw from '@shared/i18n/locales/sw';
import { TTS_SERVER_ERRORS, TTS_SERVER_REPLY_KEY } from '@shared/openai-tts-server';
import { PROVIDER_CATALOG } from '@shared/tts.types';

const settingsDir = resolve(__dirname, '../../../../../../src/renderer/views/options/settings');
const FILES = [
    'tts-provider-openai.tsx',
    'tts-provider-openai-compatible.tsx',
    'tts-voice-clone.tsx',
    'tts-voice-clone-audio.tsx',
    'tts-openai-server-choice.tsx',
    'tts-openai-server-select.tsx',
];
const LITERAL_KEY = /\bt\(\s*(['"])((?:\\.|(?!\1).)+)\1/g;

function keysIn(source: string): string[] {
    return [...source.matchAll(LITERAL_KEY)].map((m) => m[2].replace(/\\(['"])/g, '$1'));
}

describe('OpenAI voice settings translations', () => {
    const keys = [
        ...new Set([
            ...FILES.flatMap((file) => keysIn(readFileSync(join(settingsDir, file), 'utf8'))),
            ...Object.values(TTS_SERVER_ERRORS),
            TTS_SERVER_REPLY_KEY,
            PROVIDER_CATALOG['openai-compatible'].label,
            PROVIDER_CATALOG['openai-compatible'].hint,
        ]),
    ];

    it('finds the keys it checks', () => {
        expect(keys).toContain('Cloner une voix');
        expect(keys).toContain("Facultative : laissez vide si votre serveur n'en demande pas.");
        expect(keys).toContain('Serveur compatible OpenAI');
    });

    it.each([
        ['en', en],
        ['es', es],
        ['pt', pt],
        ['sw', sw],
    ])('every key is translated in %s', (_name, locale) => {
        expect(keys.filter((key) => !locale[key])).toEqual([]);
    });
});
