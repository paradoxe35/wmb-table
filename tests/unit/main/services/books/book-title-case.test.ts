import { describe, expect, it } from 'vitest';
import { toBookTitleCase } from '@main/services/books/book-title-case';

describe('toBookTitleCase', () => {
    it.each([
        ['LE MYSTÈRE DE LA CROIX', 'Le Mystère De La Croix'],
        ['THE CITY OF EPHESUS', 'The City Of Ephesus'],
        ['Exposé des sept âges de l’Église', 'Exposé Des Sept Âges De L’Église'],
        ['Pierres de Construction Spirituelle', 'Pierres De Construction Spirituelle'],
        ["L'ÂGE DE L'ÉGLISE D'ÉPHÈSE", "L'Âge De L'Église D'Éphèse"],
        ['La Révélation de Jésus-Christ', 'La Révélation De Jésus-Christ'],
        ['La Pluie de l’Arrière-saison', 'La Pluie De L’Arrière-Saison'],
        [
            'Faites entrer simplement Christ ; cela s’occupera du reste',
            'Faites Entrer Simplement Christ ; Cela S’Occupera Du Reste',
        ],
        ['jusqu’à la fin', 'Jusqu’À La Fin'],
    ])('capitalises French titles: %s', (input, expected) => {
        expect(toBookTitleCase(input)).toBe(expected);
    });

    it.each([
        ['IN THE SPIRIT ON THE LORD’S DAY', 'In The Spirit On The Lord’s Day'],
        ["DON'T FEAR, IT'S I", "Don't Fear, It's I"],
        ['I’M SURE WE’LL GO', 'I’m Sure We’ll Go'],
        ['O’BRIEN', 'O’Brien'],
    ])('keeps English contractions lowercase: %s', (input, expected) => {
        expect(toBookTitleCase(input)).toBe(expected);
    });

    it('keeps Roman numerals, numbered words and sermon ids', () => {
        expect(toBookTitleCase('ADOPTION #3 AND II CORINTHIANS')).toBe(
            'Adoption #3 And II Corinthians',
        );
        expect(toBookTitleCase('CHAPTER IV, THE 1st AGE - 63-0901E')).toBe(
            'Chapter IV, The 1st Age - 63-0901E',
        );
        expect(toBookTitleCase('celle-ci')).toBe('Celle-Ci');
    });

    it('keeps mixed-case names', () => {
        expect(toBookTitleCase('the McKAY vision')).toBe('The McKAY Vision');
    });

    it('leaves a Scripture-only heading untouched', () => {
        expect(toBookTitleCase('^Revelation 1:1-20^')).toBe('^Revelation 1:1-20^');
        expect(toBookTitleCase(' ^Откровение 2:1-7^ ')).toBe(' ^Откровение 2:1-7^ ');
    });

    it('cases other scripts and leaves caseless ones alone', () => {
        expect(toBookTitleCase('ИЗЛОЖЕНИЕ СЕМИ ПЕРИОДОВ')).toBe('Изложение Семи Периодов');
        expect(toBookTitleCase('属灵建造的石头')).toBe('属灵建造的石头');
        expect(toBookTitleCase('أحجار البناء الروحي')).toBe('أحجار البناء الروحي');
    });

    it('handles empty and punctuation-only input', () => {
        expect(toBookTitleCase('')).toBe('');
        expect(toBookTitleCase('« — »')).toBe('« — »');
    });
});
