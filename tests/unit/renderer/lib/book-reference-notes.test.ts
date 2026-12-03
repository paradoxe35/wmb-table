import { describe, expect, it } from 'vitest';
import type { BookReferenceNote } from '@shared/books.types';
import { toBookDocumentParagraphs } from '@renderer/lib/book-display';
import {
    findSoleNoteFor,
    formatLocators,
    formatNoteLocator,
    formatPrintedReference,
    getNoteTitle,
    isTruncatedReference,
    repairReference,
    selectCitedReferenceNotes,
} from '@renderer/lib/book-reference-notes';
import { STONE_62 } from '../../../helpers/renderer-books';

const note = (n: number, extra: Partial<BookReferenceNote> = {}): BookReferenceNote => ({
    n,
    title: null,
    date: null,
    location: null,
    raw: `[${n}]`,
    ...extra,
});

describe('selectCitedReferenceNotes', () => {
    const [line] = toBookDocumentParagraphs(STONE_62.paragraphs, 'en');
    const withFootnotes = (...numbers: number[]) => ({
        ...line,
        book: {
            ...line.book,
            reference: {
                pageStart: false,
                pageBreaks: [],
                footnotes: numbers.map((n) => ({ n, start: 0, end: 0 })),
            },
        },
    });
    const unmarked = { ...line, book: { ...line.book, reference: undefined } };

    it('keeps the entries a footnote mark points to, in their printed order and numbers', () => {
        expect(
            selectCitedReferenceNotes(
                [withFootnotes(7), unmarked, withFootnotes(3)],
                [note(2), note(3), note(5), note(7)],
            ).map((kept) => kept.n),
        ).toEqual([3, 7]);
    });

    it('also keeps an entry without a mark whose sermon the text cites, by id or printed date', () => {
        const kept = selectCitedReferenceNotes(
            [withFootnotes(1)],
            [note(1), note(2, { sermonId: '63-0321' }), note(3, { date: '99-01-01' }), note(4)],
        );
        expect(kept.map((entry) => [entry.n, entry.citation?.sermonId])).toEqual([
            [1, undefined],
            [2, '63-0321'],
            [3, '99-0101'],
        ]);
    });

    it('keeps every entry of a chapter the layer placed no footnote in (en Stone 13)', () => {
        const notes = Array.from({ length: 18 }, (_, index) => note(index + 1));
        expect(selectCitedReferenceNotes([unmarked], notes)).toHaveLength(18);
    });

    it('names the citation a footnote mark stands for', () => {
        const kept = selectCitedReferenceNotes([line], STONE_62.references!.notes);
        expect(kept.map((entry) => [entry.n, entry.citation])).toEqual([
            [4, { title: 'Le Quatrième Sceau', sermonId: '63-0321' }],
            [5, undefined],
        ]);
    });
});

describe('findSoleNoteFor', () => {
    it('gives the entry only when one names the sermon', () => {
        const notes = [note(1, { sermonId: '63-0321' }), note(2, { date: '64-04-09' })];
        expect(findSoleNoteFor(notes, '64-0409')?.n).toBe(2);
        expect(findSoleNoteFor([...notes, note(3, { sermonId: '64-0409' })], '64-0409')).toBe(
            undefined,
        );
        expect(findSoleNoteFor(notes, '65-0725M')).toBeUndefined();
    });
});

describe('formatLocators', () => {
    it.each([
        ['fr', 'par. E-23', '§ E-23'],
        ['fr', 'Par E 14-15.', '§ E 14-15.'],
        ['en', 'pars 26-29', '§ 26-29'],
        ['en', 'par.E-23', '§ E-23'],
        ['es', 'pár. 52-55, 62-64', '§ 52-55, 62-64'],
        ['es', 'párr. 12', '§ 12'],
        ['es', 'PÁRRAFOS: 102-105', '§ 102-105'],
        ['pt', 'parágrafo 36', '§ 36'],
        ['ru', 'пар. 387-390', '§ 387-390'],
        ['ru', 'п.п. 36-38, 79-80', '§ 36-38, 79-80'],
        ['de', 'Absch. 194-196', '§ 194-196'],
        ['de', 'Abschn. 12', '§ 12'],
        ['nya', 'ndime 77-81', '§ 77-81'],
        ['ro', 'Par. 201', '§ 201'],
    ])('writes the %s paragraph place %j as %j', (language, printed, expected) => {
        expect(formatLocators(printed, language)).toBe(expected);
    });

    it.each([
        ['fr', 'pg. 44', 'page 44'],
        ['fr', 'P. 75-76', 'page 75-76'],
        ['en', 'pgs 157-158', 'pages 157-158'],
        ['en', 'COD pg. 380', 'COD page 380'],
        ['es', 'pg. 6', 'página 6'],
        ['pt', 'pág. 15, 17, 22', 'página 15, 17, 22'],
        ['de', 'engl. S. 44', 'engl. Seite 44'],
        ['ru', 'стр. 29', 'стр. 29'],
        ['zh', 'pg. 48', 'pg. 48'],
        ['ceb', 'pahina 26', 'pahina 26'],
    ])('writes the %s page place %j as %j', (language, printed, expected) => {
        expect(formatLocators(printed, language)).toBe(expected);
    });

    it('leaves words that only start like a place alone', () => {
        expect(formatLocators('Pareil à l’Aigle, par le Saint-Esprit', 'fr')).toBe(
            'Pareil à l’Aigle, par le Saint-Esprit',
        );
        expect(formatLocators('S. 44', 'fr')).toBe('S. 44');
        expect(formatLocators('Q-No. 12', 'en')).toBe('Q-No. 12');
        expect(formatLocators('PART 1', 'ro')).toBe('PART 1');
        expect(formatLocators('Parte 3, par. 4', 'es')).toBe('Parte 3, § 4');
    });
});

describe('formatNoteLocator', () => {
    it('takes the location, else the place at the end of the printed entry', () => {
        expect(formatNoteLocator({ location: 'Absch. 194-196', raw: '' }, 'de')).toBe('§ 194-196');
        expect(
            formatNoteLocator({ location: null, raw: '„Israel In Egypt”, par. 63-66' }, 'en'),
        ).toBe('§ 63-66');
        expect(formatNoteLocator({ location: null, raw: '"Dédicace" (11-11-' }, 'fr')).toBeNull();
    });
});

describe('formatNoteLocator after a title holding a comma', () => {
    it.each([
        ['es', '“Israel y La Iglesia, Parte 3”, par. 40-42', '§ 40-42'],
        ['ru', '“Послание к Евреям: глава 6, часть 2”, пар. 417-419', '§ 417-419'],
        [
            'nya',
            '“Zenizeni zosalephera za Mulungu wa Moyo,” Mwala womangira wauzimu No. 39: Kuchokera ku Mawu Owuluridwa a ora ino,',
            null,
        ],
        ['fr', '“L’aveugle Bartimée” (15-11-55), par. E-', null],
    ])('reads the %s place of %j after the title only', (language, raw, expected) => {
        expect(formatNoteLocator({ location: null, raw }, language)).toBe(expected);
    });
});

describe('getNoteTitle', () => {
    it.each([
        ['„Durst“ (65-0919), Absch. 194-196', 'Durst'],
        ['„Israel In Egypt”, par. 63-66', 'Israel In Egypt'],
        [
            '‘‘Quelles Sont les Œuvres de Dieu’’ (59-0404), par. E4',
            'Quelles Sont les Œuvres de Dieu',
        ],
        ['« La foi » 13 Déc. 1953 par E 41', 'La foi'],
        ['“L’Influence” (63-0112, par. E-14', 'L’Influence'],
        ['以色列和教会1 （53-0325） par. 136', '以色列和教会1'],
        ['ADOPCIÓN PARTE I, par. 6', 'ADOPCIÓN PARTE I'],
    ])('reads the title of %j', (raw, expected) => {
        expect(getNoteTitle({ title: null, raw })).toBe(expected);
    });

    it('prefers the title of the data', () => {
        expect(getNoteTitle({ title: 'Durst ', raw: '„Anders“' })).toBe('Durst');
    });
});

describe('formatPrintedReference', () => {
    it.each([
        ['de', '„Durst“ (65-0919), Absch. 194-196', '„Durst“ (65-0919), § 194-196'],
        [
            'ru',
            '„Седьмая печать“ (24.03.63в), пар. 387-390',
            '„Седьмая печать“ (24.03.63в), § 387-390',
        ],
        [
            'fr',
            "‘‘Pareil A l'Aigle Qui Eveille Sa Couvée’’ (60-0804), par. E81",
            "‘‘Pareil A l'Aigle Qui Eveille Sa Couvée’’ (60-0804), § E81",
        ],
        [
            'es',
            '‘El Consolador” (61-1001E), pár. 52-55, 62-64',
            '‘El Consolador” (61-1001E), § 52-55, 62-64',
        ],
        [
            'en',
            '“Christ Is The Mystery Of God Revealed” (63-0728), pg. 44',
            '“Christ Is The Mystery Of God Revealed” (63-0728), page 44',
        ],
        ['fr', '“Par 3 chemins” (60-0101), par. 4', '“Par 3 chemins” (60-0101), § 4'],
        ['fr', '“Dédicace” (62-1111)', '“Dédicace” (62-1111)'],
    ])('keeps the %s entry %j as printed but for its places', (language, printed, expected) => {
        expect(formatPrintedReference(printed, language)).toBe(expected);
    });
});

describe('isTruncatedReference', () => {
    it.each([
        '"Dédicace" (11-11-',
        '“L’Influence” (63-0112, par. E-14',
        '“Le Temps de l’Union et Son Signe (63-0818), par. 82-84',
        '„Die Kraft der',
        '“The',
        'Les Sceaux (',
    ])('sees %j as cut short', (raw) => {
        expect(isTruncatedReference(raw)).toBe(true);
    });

    it.each([
        '„Durst“ (65-0919), Absch. 194-196',
        '„Седьмая печать“ (24.03.63в), пар. 387-390',
        "‘‘Pareil A l'Aigle Qui Eveille Sa Couvée’’ (60-0804), par. E81",
        '‘El Consolador” (61-1001E), pár. 52-55, 62-64',
        '« La foi » 13 Déc. 1953 par E 41',
        '“Votre Vie est-elle Digne de l’Evangile?" (63-0630E), par. 12',
        '“Unknown”, pg. 44',
    ])('sees %j as whole', (raw) => {
        expect(isTruncatedReference(raw)).toBe(false);
    });
});

describe('repairReference', () => {
    const influence = { title: 'L’Influence (bibliothèque)', sermonId: '63-0112' };

    it('closes the date and keeps the place printed after it', () => {
        expect(repairReference('“L’Influence” (63-0112, par. E-14', influence)).toBe(
            '“L’Influence” (63-0112), par. E-14',
        );
        expect(
            repairReference('"Dédicace" (11-11-', { title: 'Dédicace', sermonId: '62-1111' }),
        ).toBe('"Dédicace" (62-1111)');
    });

    it('closes the title with the quote that opened it', () => {
        expect(
            repairReference('“Le Temps de l’Union et Son Signe (63-0818), par. 82-84', {
                title: 'Le Temps',
                sermonId: '63-0818',
            }),
        ).toBe('“Le Temps de l’Union et Son Signe” (63-0818), par. 82-84');
        expect(repairReference('„Die Kraft der', { title: 'Die Kraft', sermonId: '65-0911' })).toBe(
            '„Die Kraft der“ (65-0911)',
        );
    });

    it('closes a parenthesis that is not a date at the end, keeping all it holds', () => {
        expect(
            repairReference('“M’badwo wa Mpingo wa Smuina,” (CAB Tsamba 151, 118', {
                title: 'Smurna',
                sermonId: '60-1205',
            }),
        ).toBe('“M’badwo wa Mpingo wa Smuina,” (CAB Tsamba 151, 118)');
        expect(
            repairReference(
                '“The Patmos Vision” (60-1204E Church Age Book pg. 43-45 / par. 90-91, 131-132, 141-145',
                { title: 'The Patmos Vision', sermonId: '60-1204E' },
            ),
        ).toBe(
            '“The Patmos Vision” (60-1204E Church Age Book pg. 43-45 / par. 90-91, 131-132, 141-145)',
        );
    });

    it('opens a title that only closes, with the matching quote', () => {
        const sermon = { title: 'Preguntas', sermonId: '64-0830E' };
        expect(
            repairReference('Preguntas & Respuestas” (64-0830E), P-No. 429, par. 187-189', sermon),
        ).toBe('“Preguntas & Respuestas” (64-0830E), P-No. 429, par. 187-189');
        expect(
            repairReference('以色列和教会Part 3”（53-0327）, par. 40-42', {
                title: '以色列和教会',
                sermonId: '53-0327',
            }),
        ).toBe('“以色列和教会Part 3”（53-0327）, par. 40-42');
        expect(
            repairReference('”O Véu Interno (56-0121), par. E-59-60', {
                title: 'O Véu Interno',
                sermonId: '56-0121',
            }),
        ).toBe('”O Véu Interno” (56-0121), par. E-59-60');
    });

    it('writes a title cut short whole when the sermon title starts with it', () => {
        const acts = { title: 'Acts Of The Prophet', sermonId: '60-0715' };
        expect(repairReference('“Acts Of The', acts)).toBe('“Acts Of The Prophet” (60-0715)');
        expect(
            repairReference('„Fragen u. Ant-', {
                title: 'Fragen u. Antworten',
                sermonId: '64-0823M',
            }),
        ).toBe('„Fragen u. Antworten“ (64-0823M)');
        expect(
            repairReference('“At Kadesh-', { title: 'At Kadesh Barnea', sermonId: '61-0618' }),
        ).toBe('“At Kadesh Barnea” (61-0618)');
        expect(repairReference('“The', { title: 'Une autre', sermonId: '63-0901M' })).toBe(
            '“The” (63-0901M)',
        );
        expect(repairReference('‘‘Ne T-', { title: 'Ne Te Fie Pas', sermonId: '60-0101' })).toBe(
            '‘‘Ne Te Fie Pas’’ (60-0101)',
        );
    });

    it('puts the date after the title and before a place printed inside it', () => {
        expect(
            repairReference('"Nombres Blasfemos, pg. 20', {
                title: 'Nombres',
                sermonId: '62-1104M',
            }),
        ).toBe('"Nombres Blasfemos" (62-1104M), pg. 20');
    });

    it('opens the date a stray parenthesis closes, or drops a second one', () => {
        const sermon = { title: 'Monsieur', sermonId: '62-0724' };
        expect(
            repairReference('“Monsieur, Nous voudrions Voir Jésus” 62-0724), par. E54', sermon),
        ).toBe('“Monsieur, Nous voudrions Voir Jésus” (62-0724), par. E54');
        expect(
            repairReference('"God\'s Only Provided Place of Worship" (65-1128M)), par. 50-52', {
                title: 'God',
                sermonId: '65-1128M',
            }),
        ).toBe('"God\'s Only Provided Place of Worship" (65-1128M), par. 50-52');
    });

    it('drops a place cut before its number', () => {
        expect(
            repairReference('“L’aveugle Bartimée” (15-11-55), par. E-', {
                title: 'Bartimée',
                sermonId: '55-1115',
            }),
        ).toBe('“L’aveugle Bartimée” (15-11-55)');
    });

    it('takes the library title only when none is printed', () => {
        expect(repairReference('(63-01-', influence)).toBe(
            '“L’Influence (bibliothèque)” (63-0112)',
        );
    });
});
