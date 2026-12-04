import { describe, expect, it } from 'vitest';
import {
    defaultSystemVoice,
    effectiveSystemVoice,
    isVoiceVariant,
    systemVoiceChoices,
    systemVoicesOf,
    type SystemVoice,
} from '@renderer/services/system-voices';

function voice(name: string, lang: string, isDefault = false): SystemVoice {
    return { name, lang, voiceURI: name, default: isDefault };
}

const AFRIKAANS = voice('Afrikaans espeak-ng', 'af', true);
const AFRIKAANS_ADAM = voice('Afrikaans+Adam espeak-ng', 'af');
const AMERICAN = voice('English (America) espeak-ng', 'en-US');
const AMERICAN_ANNA = voice('English (America)+Anna espeak-ng', 'en-US');
const BRITISH = voice('English (Great Britain) espeak-ng', 'en-GB');
const BELGIAN = voice('French (Belgium) espeak-ng', 'fr-BE');
const BELGIAN_ADAM = voice('French (Belgium)+Adam espeak-ng', 'fr-BE');
const FRENCH = voice('French (France) espeak-ng', 'fr-FR');
const FRENCH_ADAM = voice('French (France)+Adam espeak-ng', 'fr-FR');
const SWISS = voice('French (Switzerland) espeak-ng', 'fr-CH');

const ESPEAK = [
    AFRIKAANS,
    AFRIKAANS_ADAM,
    AMERICAN,
    AMERICAN_ANNA,
    BRITISH,
    BELGIAN_ADAM,
    BELGIAN,
    FRENCH,
    FRENCH_ADAM,
    SWISS,
];

describe('systemVoicesOf', () => {
    it('keeps the voices of the language, whatever their country', () => {
        expect(systemVoicesOf(ESPEAK, 'fr')).toEqual([
            BELGIAN_ADAM,
            BELGIAN,
            FRENCH,
            FRENCH_ADAM,
            SWISS,
        ]);
    });

    it('matches a regional content language and underscore tags', () => {
        const underscore = voice('Swahili', 'sw_KE');
        expect(systemVoicesOf([underscore, FRENCH], 'sw-TZ')).toEqual([underscore]);
    });

    it('does not take a language for another that starts the same way', () => {
        expect(systemVoicesOf([voice('Esperanto', 'eo'), voice('Ewe', 'ee')], 'e')).toEqual([]);
    });

    it('returns nothing when the computer has no voice', () => {
        expect(systemVoicesOf([], 'fr')).toEqual([]);
    });
});

describe('isVoiceVariant', () => {
    it('tells espeak-ng variants from plain voices', () => {
        expect(isVoiceVariant(FRENCH_ADAM)).toBe(true);
        expect(isVoiceVariant(FRENCH)).toBe(false);
        expect(isVoiceVariant(voice('Microsoft Hortense - French (France)', 'fr-FR'))).toBe(false);
    });
});

describe('defaultSystemVoice', () => {
    it('reads French with the voice of France, not Belgium nor a variant', () => {
        expect(defaultSystemVoice(ESPEAK, 'fr')).toBe(FRENCH);
    });

    it('reads English with the first plain English voice, not the Afrikaans computer default', () => {
        expect(defaultSystemVoice(ESPEAK, 'en')).toBe(AMERICAN);
    });

    it('prefers the computer default voice when it speaks the language', () => {
        const thomas = voice('Thomas', 'fr-FR');
        const amelie = voice('Amélie', 'fr-CA', true);
        expect(defaultSystemVoice([thomas, amelie], 'fr')).toBe(amelie);
    });

    it('falls back to a variant when the language has only variants', () => {
        expect(defaultSystemVoice([AFRIKAANS, FRENCH_ADAM], 'fr')).toBe(FRENCH_ADAM);
    });

    it('has no voice for a language the computer cannot speak', () => {
        expect(defaultSystemVoice(ESPEAK, 'sw')).toBeUndefined();
        expect(defaultSystemVoice([], 'fr')).toBeUndefined();
    });
});

describe('effectiveSystemVoice', () => {
    it('keeps the chosen voice, even of another language', () => {
        expect(effectiveSystemVoice(ESPEAK, BRITISH.voiceURI, 'fr')).toBe(BRITISH);
    });

    it('uses the default voice when none is chosen or the chosen one is gone', () => {
        expect(effectiveSystemVoice(ESPEAK, undefined, 'fr')).toBe(FRENCH);
        expect(effectiveSystemVoice(ESPEAK, 'Removed voice', 'fr')).toBe(FRENCH);
    });
});

describe('systemVoiceChoices', () => {
    it('offers the plain voices of the language before their variants', () => {
        expect(systemVoiceChoices(ESPEAK, 'fr', FRENCH)).toEqual({
            plain: [BELGIAN, FRENCH, SWISS],
            variants: [BELGIAN_ADAM, FRENCH_ADAM],
        });
    });

    it('keeps a chosen voice of another language listed first', () => {
        expect(systemVoiceChoices(ESPEAK, 'fr', AMERICAN_ANNA).variants[0]).toBe(AMERICAN_ANNA);
        expect(systemVoiceChoices(ESPEAK, 'fr', BRITISH).plain[0]).toBe(BRITISH);
    });

    it('offers the plain voices of every language when none speaks the language', () => {
        expect(systemVoiceChoices(ESPEAK, 'sw', undefined)).toEqual({
            plain: [AFRIKAANS, AMERICAN, BRITISH, BELGIAN, FRENCH, SWISS],
            variants: [],
        });
    });

    it('offers nothing when the computer has no voice', () => {
        expect(systemVoiceChoices([], 'fr', undefined)).toEqual({ plain: [], variants: [] });
    });
});
