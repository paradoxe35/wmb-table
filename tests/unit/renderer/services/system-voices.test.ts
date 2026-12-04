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
    const MAC_ENGLISH = [
        voice('Albert', 'en-US'),
        voice('Bad News', 'en-US'),
        voice('Eddy (English (UK))', 'en-GB'),
        voice('Daniel', 'en-GB'),
        voice('Samantha', 'en-US'),
        voice('Karen', 'en-AU'),
    ];

    it('reads French with the voice of France, not Belgium nor a variant', () => {
        expect(defaultSystemVoice(ESPEAK, 'fr', [])).toBe(FRENCH);
    });

    it('reads English with the American voice, not the Afrikaans computer default', () => {
        expect(defaultSystemVoice([BRITISH, ...ESPEAK], 'en', [])).toBe(AMERICAN);
    });

    it('prefers the computer default voice when it speaks the language', () => {
        const thomas = voice('Thomas', 'fr-FR');
        const amelie = voice('Amélie', 'fr-CA', true);
        expect(defaultSystemVoice([thomas, amelie], 'fr', ['fr-FR'])).toBe(amelie);
    });

    it("prefers the region of the user's own languages", () => {
        expect(defaultSystemVoice(ESPEAK, 'fr', ['en-US', 'fr-CH'])).toBe(SWISS);
        expect(defaultSystemVoice(ESPEAK, 'en', ['fr-FR', 'en-GB'])).toBe(BRITISH);
        expect(defaultSystemVoice(ESPEAK, 'en', ['en_GB'])).toBe(BRITISH);
    });

    it('ignores a user language without a region or of another language', () => {
        expect(defaultSystemVoice(ESPEAK, 'fr', ['fr', 'en-GB'])).toBe(FRENCH);
    });

    it('uses the usual region of each language', () => {
        const portuguese = [voice('Joana', 'pt-PT'), voice('Luciana', 'pt-BR')];
        expect(defaultSystemVoice(portuguese, 'pt', [])?.lang).toBe('pt-BR');
        const swahili = [voice('Rehema', 'sw-TZ'), voice('Zuri', 'sw-KE')];
        expect(defaultSystemVoice(swahili, 'sw', [])?.lang).toBe('sw-KE');
        const spanish = [voice('Paulina', 'es-MX'), voice('Mónica', 'es-ES')];
        expect(defaultSystemVoice(spanish, 'es', [])?.lang).toBe('es-ES');
        const german = [voice('Ewa', 'de-AT'), voice('Anna', 'de-DE')];
        expect(defaultSystemVoice(german, 'de', [])?.lang).toBe('de-DE');
    });

    it('matches tags written with an underscore', () => {
        const french = [voice('Belgique', 'fr_BE'), voice('France', 'fr_FR')];
        expect(defaultSystemVoice(french, 'fr', [])?.name).toBe('France');
    });

    it('never picks a novelty voice while a real one exists', () => {
        expect(defaultSystemVoice(MAC_ENGLISH, 'en', [])?.name).toBe('Samantha');
        expect(defaultSystemVoice(MAC_ENGLISH, 'en', ['en-GB'])?.name).toBe('Daniel');
        expect(defaultSystemVoice(MAC_ENGLISH, 'en', ['en-AU'])?.name).toBe('Karen');
        expect(defaultSystemVoice(MAC_ENGLISH.slice(0, 4), 'en', ['en-NZ'])?.name).toBe('Daniel');
    });

    it('keeps a novelty voice the computer has as its default', () => {
        const zarvox = voice('Zarvox', 'en-US', true);
        expect(defaultSystemVoice([...MAC_ENGLISH, zarvox], 'en', [])).toBe(zarvox);
    });

    it('falls back to a variant when the language has only variants', () => {
        expect(defaultSystemVoice([AFRIKAANS, FRENCH_ADAM], 'fr', [])).toBe(FRENCH_ADAM);
    });

    it('has no voice for a language the computer cannot speak', () => {
        expect(defaultSystemVoice(ESPEAK, 'sw', [])).toBeUndefined();
        expect(defaultSystemVoice([], 'fr', [])).toBeUndefined();
    });
});

describe('effectiveSystemVoice', () => {
    it('keeps the chosen voice, even of another language', () => {
        expect(effectiveSystemVoice(ESPEAK, BRITISH.voiceURI, 'fr', [])).toBe(BRITISH);
    });

    it('uses the default voice when none is chosen or the chosen one is gone', () => {
        expect(effectiveSystemVoice(ESPEAK, undefined, 'fr', [])).toBe(FRENCH);
        expect(effectiveSystemVoice(ESPEAK, 'Removed voice', 'fr', [])).toBe(FRENCH);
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
