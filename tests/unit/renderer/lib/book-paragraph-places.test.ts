import { describe, expect, it } from 'vitest';
import {
    findParagraphPlace,
    getLibraryNumbering,
    type LibraryNumbering,
} from '@renderer/lib/book-paragraph-places';

const CURRENT: LibraryNumbering = { plain: true, transcript: false };
const SHP: LibraryNumbering = { plain: true, transcript: true };
const MH: LibraryNumbering = { plain: false, transcript: true };

describe('getLibraryNumbering', () => {
    it.each([
        ['en', 0, 'English', CURRENT],
        ['fr', 3, 'VGR', CURRENT],
        ['es', 2, 'VGR', CURRENT],
        ['de', 2, 'VGR', CURRENT],
        ['it', 2, 'VGR', CURRENT],
        ['nya', 2, 'VGR', CURRENT],
        ['pt', 3, 'VGR', CURRENT],
        ['ru', 6, 'VGR', CURRENT],
        ['fr', 4, '"-", shown T4', CURRENT],
        ['fr', 2, 'SHP', SHP],
        ['es', 1, 'MH', MH],
        ['de', 1, 'MH', MH],
        ['pt', 1, 'MH A', MH],
        ['pt', 2, 'MH B', MH],
        ['fr', 1, 'MS', null],
        ['it', 1, 'MH, 38 % plain', null],
        ['ru', 4, 'Рига, 79.8 % plain', null],
        ['ru', 1, 'Гродно', null],
        ['ceb', 2, 'VGR, unchecked', null],
        ['ro', 2, 'VGR, 64 % plain', null],
        ['pl', 25, 'VGR, no Stones', null],
    ])('numbers %s translation %i (%s) like %j', (languageCode, translationId, _name, expected) => {
        expect(getLibraryNumbering({ languageCode, translationId })).toEqual(expected);
    });

    it('takes a sermon not in the library as numbered like the current transcripts', () => {
        expect(getLibraryNumbering(undefined)).toEqual(CURRENT);
    });
});

describe('findParagraphPlace', () => {
    it.each([
        ['ndime E – 110.', '§ 110', 110],
        ['ndime E – 20-21.', '§ 20-21', 20],
        ['ndime . 121.', '§ 121', 121],
        ['ndime ,115-116.', '§ 115-116', 115],
        ['пар. Е14-18', '§ 14-18', 14],
        ['пар. Е15-16, Е17-18, Е23', '§ 15-16, 17-18, 23', 15],
        ['Пар. Е-44', '§ 44', 44],
    ])('reads the place %j, its "E" Latin or Cyrillic', (printed, label, paragraph) => {
        expect(findParagraphPlace(printed, SHP)).toEqual({ label, paragraph });
    });

    it('takes a Cyrillic "Е" place for the tape numbering', () => {
        expect(findParagraphPlace('пар. Е14-18', CURRENT)).toBeNull();
        expect(findParagraphPlace('ndime . 121.', MH)).toBeNull();
    });

    it.each([
        'Libro Edades par. 122, 123-124',
        'Church Age Book pg. 43-45 / par. 90-91, 131-132, 141-145',
        'Gde-ZA-Buch S. 43-45 / Absch. 90-91, 131-132, 141-145',
        'CAB pg. 92, par. 4',
    ])('names no sermon paragraph for the Church Ages book place %j', (printed) => {
        expect(findParagraphPlace(printed, CURRENT)).toBeNull();
    });

    it.each([
        ['en', 'par. 53-55', '§ 53-55', 53],
        ['en', 'pars 26-29', '§ 26-29', 26],
        ['fr', 'par. 153+154+182+187+188', '§ 153+154+182+187+188', 153],
        ['en', 'par. 189/136-138', '§ 189/136-138', 189],
        ['fr', 'par. 109 / 172-173 / 175-177', '§ 109 / 172-173 / 175-177', 109],
        ['es', 'pár. 52-55, 62-64', '§ 52-55, 62-64', 52],
        ['es', 'párr. 12', '§ 12', 12],
        ['es', 'PÁRRAFOS: 102-105', '§ 102-105', 102],
        ['pt', 'parágrafo 36', '§ 36', 36],
        ['ru', 'пар. 387-390', '§ 387-390', 387],
        ['ru', 'п.п. 36-38, 79-80', '§ 36-38, 79-80', 36],
        ['de', 'Absch. 194-196', '§ 194-196', 194],
        ['de', 'Abschn. 12', '§ 12', 12],
        ['nya', 'ndime 77-81', '§ 77-81', 77],
        ['ro', 'Par. 201', '§ 201', 201],
        ['en', 'par. 151b', '§ 151b', 151],
    ])('reads the %s paragraph place %j as %j', (language, printed, label, paragraph) => {
        expect(findParagraphPlace(printed, CURRENT)).toEqual({ label, paragraph });
    });

    it.each([
        ['COD par. 155-156, 58', '§ 155-156, 58', 155],
        ['Q-No. 164, par. 189', '§ 189', 189],
        ['pg. 184-186, par. 104-107, 113-118', '§ 104-107, 113-118', 104],
        ['COD pg. 953-955, par. 151-152, 156', '§ 151-152, 156', 151],
        ["Seal's Book pg. 128, par. 74-75", '§ 74-75', 74],
        ['COD-Buch S. 953-955, Absch. 151-152, 156', '§ 151-152, 156', 151],
        ['Libro De Los Sellos pg. 443, par. 376', '§ 376', 376],
    ])('keeps only the paragraphs of the mixed place %j', (printed, label, paragraph) => {
        expect(findParagraphPlace(printed, CURRENT)).toEqual({ label, paragraph });
    });

    it.each([
        ['par. E-23', '§ 23', 23],
        ['par. E-15-16', '§ 15-16', 15],
        ['par. E-61 – E-62', '§ 61 – 62', 61],
        ['par. E14-E16', '§ 14-16', 14],
        ['Par E 14-15.', '§ 14-15', 14],
        ['par. E-24-26,36', '§ 24-26,36', 24],
    ])(
        'reads the "E" place %j as a translation keeping the tape numbers does',
        (printed, label, paragraph) => {
            expect(findParagraphPlace(printed, SHP)).toEqual({ label, paragraph });
            expect(findParagraphPlace(printed, MH)).toEqual({ label, paragraph });
        },
    );

    it('names no paragraph for numbers the translation does not number that way', () => {
        expect(findParagraphPlace('par. E-23', CURRENT)).toBeNull();
        expect(findParagraphPlace('par. E-15-16', CURRENT)).toBeNull();
        expect(findParagraphPlace('par. 33-36, E-150', CURRENT)).toBeNull();
        expect(findParagraphPlace('par. 53-55', MH)).toBeNull();
        expect(findParagraphPlace('par. 33-36, E-150', MH)).toBeNull();
        expect(findParagraphPlace('par. 33-36, E-150', SHP)).toEqual({
            label: '§ 33-36, 150',
            paragraph: 33,
        });
        expect(findParagraphPlace('par. 53-55', null)).toBeNull();
    });

    it.each([
        ['fr', 'pg. 44'],
        ['fr', 'P. 75-76'],
        ['en', 'pgs 157-158'],
        ['en', 'COD pg. 380'],
        ['en', 'Q-No. 379'],
        ['en', 'Church Age Book pg. 43'],
        ['en', "Seal's Book pg. 226"],
        ['en', '102-107, 121'],
        ['es', 'pg. 6'],
        ['pt', 'pág. 15, 17, 22'],
        ['pt', 'página 44'],
        ['de', 'engl. S. 44'],
        ['de', 'Q-No. 157, COD-Buch S. 676'],
        ['ru', 'стр. 29'],
        ['zh', 'pg. 48'],
        ['ceb', 'pahina 26'],
        ['fr', 'par. E-'],
    ])('names no paragraph for the %s place %j', (language, printed) => {
        expect(findParagraphPlace(printed, SHP)).toBeNull();
    });

    it('leaves words that only start like a paragraph alone', () => {
        expect(findParagraphPlace('Pareil à l’Aigle, par le Saint-Esprit', SHP)).toBeNull();
        expect(findParagraphPlace('PART 1', CURRENT)).toBeNull();
        expect(findParagraphPlace('Parte 3, par. 4', CURRENT)).toEqual({
            label: '§ 4',
            paragraph: 4,
        });
    });
});
