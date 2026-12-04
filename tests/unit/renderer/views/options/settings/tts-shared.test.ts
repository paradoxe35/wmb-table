import { describe, expect, it } from 'vitest';
import i18n from '@renderer/i18n';
import {
    changesProviderConnection,
    formatBytes,
    formatMegabytes,
    providerLocality,
} from '@renderer/views/options/settings/tts-shared';
import { createDefaultTtsSettings, type TtsSettings } from '@shared/tts.types';

const UNITS = [
    ['fr', 'Ko', 'Mo', 'Go'],
    ['en', 'KB', 'MB', 'GB'],
    ['es', 'KB', 'MB', 'GB'],
    ['pt', 'KB', 'MB', 'GB'],
    ['sw', 'KB', 'MB', 'GB'],
] as const;

describe.each(UNITS)('sizes in %s', (language, kilo, mega, giga) => {
    const t = i18n.getFixedT(language);

    it('writes megabytes below one thousand', () => {
        expect(formatMegabytes(500, t)).toBe(`500 ${mega}`);
    });

    it('writes gigabytes from one thousand megabytes', () => {
        expect(formatMegabytes(1000, t)).toBe(`1 ${giga}`);
        expect(formatMegabytes(2000, t)).toBe(`2 ${giga}`);
    });

    it('keeps megabytes when the size is not a whole number of gigabytes', () => {
        expect(formatMegabytes(1500, t)).toBe(`1500 ${mega}`);
    });

    it('writes bytes in the language unit', () => {
        expect(formatBytes(2048, t)).toBe(`2.0 ${kilo}`);
        expect(formatBytes(3 * 1024 * 1024, t)).toBe(`3.0 ${mega}`);
    });
});

describe('providerLocality', () => {
    const withOpenAi = (baseUrl?: string): TtsSettings => {
        const settings = createDefaultTtsSettings();
        settings.providers['openai-compatible'] = { baseUrl };
        settings.providers.openai = { baseUrl };
        return settings;
    };
    const compatible = (baseUrl?: string) =>
        providerLocality(withOpenAi(baseUrl), 'openai-compatible');

    it('follows the OpenAI-compatible server address', () => {
        expect(compatible()).toBe('remote');
        expect(compatible('http://localhost:8000/v1')).toBe('local');
        expect(compatible('http://192.168.0.11:8000')).toBe('local');
        expect(compatible('https://tts.example.org/v1')).toBe('remote');
    });

    it('keeps OpenAI TTS on the Internet', () => {
        expect(providerLocality(withOpenAi('http://localhost:8000/v1'), 'openai')).toBe('remote');
    });

    it('keeps the catalog locality of the other providers', () => {
        const settings = withOpenAi('http://localhost:8000/v1');
        expect(providerLocality(settings, 'edge')).toBe('remote');
        expect(providerLocality(settings, 'sherpa')).toBe('local');
    });
});

describe('changesProviderConnection', () => {
    it.each([
        [{ apiKey: 'sk' }, true],
        [{ baseUrl: undefined }, true],
        [{ voiceId: 'nova' }, false],
    ])('%j -> %s', (openai, expected) => {
        expect(
            changesProviderConnection({ providers: { openai } } as unknown as Partial<TtsSettings>),
        ).toBe(expected);
    });

    it('is false without provider changes', () => {
        expect(changesProviderConnection({ rate: 1.2 })).toBe(false);
    });
});
