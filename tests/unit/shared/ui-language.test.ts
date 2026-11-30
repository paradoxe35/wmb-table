import { afterEach, describe, expect, it } from 'vitest';
import { resolveUiLanguage, setSystemLanguages } from '@shared/constants';
import { readSystemLanguagesArgument, systemLanguagesArgument } from '@shared/system-languages';

describe('resolveUiLanguage', () => {
    afterEach(() => setSystemLanguages([]));

    it('uses French when nothing else is known', () => {
        expect(resolveUiLanguage('auto', null)).toBe('fr');
        expect(resolveUiLanguage(null, undefined)).toBe('fr');
    });

    it.each([
        [['es-ES'], 'es'],
        [['es-MX', 'es'], 'es'],
        [['es-419'], 'es'],
        [['pt-PT'], 'pt'],
        [['pt-BR'], 'pt'],
        [['en-US', 'en'], 'en'],
        [['sw-KE'], 'sw'],
        [['FR-ca'], 'fr'],
    ])('follows the computer language %j when the preference is auto', (system, expected) => {
        setSystemLanguages(system);
        expect(resolveUiLanguage('auto', null)).toBe(expected);
        expect(resolveUiLanguage(null, null)).toBe(expected);
    });

    it('uses French when the computer language is not offered', () => {
        setSystemLanguages(['de-DE', 'de']);
        expect(resolveUiLanguage('auto', null)).toBe('fr');
    });

    it('uses the first offered language in the computer preference order', () => {
        setSystemLanguages(['de-DE', 'es-ES', 'en-US']);
        expect(resolveUiLanguage('auto', null)).toBe('es');
    });

    it('uses French for an empty or blank computer language list', () => {
        setSystemLanguages(['', '  ']);
        expect(resolveUiLanguage('auto', null)).toBe('fr');
        setSystemLanguages([]);
        expect(resolveUiLanguage('auto', null)).toBe('fr');
    });

    it('prefers the library language over the computer language', () => {
        setSystemLanguages(['es-ES']);
        expect(resolveUiLanguage('auto', 'en')).toBe('en');
        expect(resolveUiLanguage('auto', 'pt-BR')).toBe('pt');
    });

    it('uses the computer language when the library language is not offered', () => {
        setSystemLanguages(['es-ES']);
        expect(resolveUiLanguage('auto', 'de')).toBe('es');
    });

    it('prefers an explicit choice over the library and computer languages', () => {
        setSystemLanguages(['es-ES']);
        expect(resolveUiLanguage('sw', 'en')).toBe('sw');
        expect(resolveUiLanguage('fr', null)).toBe('fr');
    });
});

describe('system languages argument', () => {
    it('carries the computer languages to the window in order', () => {
        const argv = ['/app/electron', '--type=renderer', systemLanguagesArgument(['es-MX', 'es'])];
        expect(readSystemLanguagesArgument(argv)).toEqual(['es-MX', 'es']);
    });

    it('reads an empty list when the argument is missing or empty', () => {
        expect(readSystemLanguagesArgument(['/app/electron'])).toEqual([]);
        expect(readSystemLanguagesArgument([systemLanguagesArgument([])])).toEqual([]);
    });
});
