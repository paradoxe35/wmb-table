import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import en from '@shared/i18n/locales/en';
import es from '@shared/i18n/locales/es';
import pt from '@shared/i18n/locales/pt';
import sw from '@shared/i18n/locales/sw';
import { SEARCH_CORPUS_LABELS } from '@renderer/views/options/search/search-corpus';

const searchDir = resolve(__dirname, '../../../../../../src/renderer/views/options/search');
const LITERAL_KEY = /\bt\(\s*(['"])((?:\\.|(?!\1).)+)\1/g;

function keysIn(source: string): string[] {
    return [...source.matchAll(LITERAL_KEY)].map((m) => m[2].replace(/\\(['"])/g, '$1'));
}

describe('search panel translations', () => {
    const keys = [
        ...new Set([
            ...readdirSync(searchDir).flatMap((file) =>
                keysIn(readFileSync(join(searchDir, file), 'utf8')),
            ),
            ...Object.values(SEARCH_CORPUS_LABELS),
            'Livre',
            'Trouvé dans {{count}} chapitre',
            'Trouvé dans {{count}} chapitres',
        ]),
    ];

    it('finds the keys it checks', () => {
        expect(keys).toContain('Chercher dans');
        expect(keys).toContain('Texte des livres non téléchargé : {{languages}}');
        expect(keys).toContain('Livres');
    });

    it.each([
        ['en', en],
        ['es', es],
        ['pt', pt],
        ['sw', sw],
    ])('every key is translated in %s', (_name, locale) => {
        expect(keys.filter((key) => !(locale as Record<string, string>)[key])).toEqual([]);
    });
});
