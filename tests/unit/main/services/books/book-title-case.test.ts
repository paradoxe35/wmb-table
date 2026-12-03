import { describe, expect, it } from 'vitest';
import { formatBookTitle, toBookTitleCase } from '@main/services/books/book-title-case';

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

    it.each([
        ['’N Eksposisie Van Die Sewe Kerkeeue', '’n Eksposisie Van Die Sewe Kerkeeue'],
        ["'n Samevatting van die Eeue", "'n Samevatting Van Die Eeue"],
        ['DIE STEM SOOS VAN ’N BASUIN', 'Die Stem Soos Van ’n Basuin'],
        ['’N FINALE WAARSKUWING', '’n Finale Waarskuwing'],
    ])('keeps the Afrikaans article lowercase: %s', (input, expected) => {
        expect(toBookTitleCase(input)).toBe(expected);
    });

    it.each([
        ['NY TANÀNAN’I EFESOSY', 'Ny Tanànan’i Efesosy'],
        ['NY VALISOA HO AN’NY MPANDRESY', 'Ny Valisoa Ho An’ny Mpandresy'],
        ['IREO TOETRAN’ILAY TAONA', 'Ireo Toetran’ilay Taona'],
    ])('keeps Malagasy particles after an apostrophe lowercase: %s', (input, expected) => {
        expect(toBookTitleCase(input)).toBe(expected);
    });

    it.each([
        ['IL MESSAGGIO ALL’EPOCA DELLA CHIESA', 'Il Messaggio All’Epoca Della Chiesa'],
        ['CONDIZIONI DELL’EPOCA', 'Condizioni Dell’Epoca'],
        ['NELL’ULTIMO GIORNO', 'Nell’Ultimo Giorno'],
    ])('capitalises after Italian elided prepositions, like French: %s', (input, expected) => {
        expect(toBookTitleCase(input)).toBe(expected);
    });

    it('still capitalises an N that is not the article', () => {
        expect(toBookTitleCase('PLAN N’ROUTE')).toBe('Plan N’Route');
        expect(toBookTitleCase('d’n')).toBe('D’N');
    });

    it.each([
        ['WO SATAN‘S THRON IST', 'Wo Satan‘s Thron Ist'],
        ['MY FATHER´S HOUSE', 'My Father´s House'],
        ['C´EST DE L´ACCEPTER', 'C´Est De L´Accepter'],
    ])('treats ‘ and ´ as apostrophes: %s', (input, expected) => {
        expect(toBookTitleCase(input)).toBe(expected);
    });
});

describe('formatBookTitle', () => {
    it.each([
        [
            'Tout Ce Que Vous Devez Faire, C´est De l´Accepter Simplement',
            'Tout Ce Que Vous Devez Faire, C’est De l’Accepter Simplement',
        ],
        ['L´Assurance Bénie', 'L’Assurance Bénie'],
        ['Nous Sommes Dans L ´Âge De L´Épouse', 'Nous Sommes Dans L’Âge De L’Épouse'],
        ['Il vous faut obéir - C´est tout !', 'Il vous faut obéir - C’est tout !'],
    ])('normalises acute apostrophes: %s', (input, expected) => {
        expect(formatBookTitle(input, 'fr')).toBe(expected);
    });

    it('keeps the casing the book writes', () => {
        expect(
            formatBookTitle('Lier et Délier – La Clé Qui Donne Accès au Royaume de Dieu', 'fr'),
        ).toBe('Lier et Délier – La Clé Qui Donne Accès au Royaume de Dieu');
        expect(formatBookTitle('Pierres de Construction Spirituelle', 'fr')).toBe(
            'Pierres de Construction Spirituelle',
        );
        expect(formatBookTitle('THE SEVEN CHURCH AGES', 'en')).toBe('THE SEVEN CHURCH AGES');
    });

    it('drops stray spaces before punctuation and adds the one after a comma', () => {
        expect(formatBookTitle('Sabendo disso ,Que Nosso Velho Homem', 'pt')).toBe(
            'Sabendo disso, Que Nosso Velho Homem',
        );
        expect(formatBookTitle('“Kukhazikitsidwa .” - Kuikidwa', 'nya')).toBe(
            '“Kukhazikitsidwa.” - Kuikidwa',
        );
        expect(formatBookTitle('Notre Héritage  La Position de Fils', 'fr')).toBe(
            'Notre Héritage La Position de Fils',
        );
        expect(formatBookTitle('Who Is the Royal Seed of Abraham ?', 'en')).toBe(
            'Who Is the Royal Seed of Abraham?',
        );
        expect(formatBookTitle('Wie – Wann – Wo wird der dritte Zug wirksam ?', 'de')).toBe(
            'Wie – Wann – Wo wird der dritte Zug wirksam?',
        );
        expect(formatBookTitle('Le Signe ... Et La Voix', 'fr')).toBe('Le Signe ... Et La Voix');
        expect(formatBookTitle('Romains 2,5-11', 'fr')).toBe('Romains 2,5-11');
    });

    it('keeps the French space before high punctuation', () => {
        expect(formatBookTitle('Qu’est ce que la Foi ?', 'fr')).toBe('Qu’est ce que la Foi ?');
        expect(formatBookTitle('Lier et délier : Les clés', 'fr')).toBe(
            'Lier et délier : Les clés',
        );
    });

    it('handles empty input', () => {
        expect(formatBookTitle('', 'fr')).toBe('');
    });
});
