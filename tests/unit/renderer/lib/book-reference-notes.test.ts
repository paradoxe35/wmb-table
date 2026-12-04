import { describe, expect, it } from 'vitest';
import type { BookReferenceNote } from '@shared/books.types';
import { toBookDocumentParagraphs } from '@renderer/lib/book-display';
import {
    closeReference,
    findPlaceInSermon,
    findSoleNoteFor,
    formatPrintedReference,
    getNoteParagraphPlace,
    getNoteTitle,
    isTruncatedReference,
    repairReference,
    selectCitedReferenceNotes,
} from '@renderer/lib/book-reference-notes';
import type { LibraryNumbering } from '@renderer/lib/book-paragraph-places';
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

    it('completes an entry cut short from the citation of its title and date (fr Stone 101A)', () => {
        const [cited] = toBookDocumentParagraphs(
            [
                {
                    lineIndex: 5,
                    kind: 'text',
                    content:
                        'Pierre. ~[Dieu ne change-t-Il Sa pensée - 65-0418]~ Il a dit. ~[Dédicace - 62-1111]~',
                },
            ],
            'fr',
        );
        const citationOf = (raw: string) =>
            selectCitedReferenceNotes([cited], [note(2, { raw })])[0].citation;
        expect(citationOf('"Dédicace" (11-11-')).toEqual({
            title: 'Dédicace',
            sermonId: '62-1111',
        });
        expect(citationOf('“dedicace” (62-11')).toEqual({ title: 'Dédicace', sermonId: '62-1111' });
        expect(citationOf('"Dédicace" (12-11-')).toBeUndefined();
        expect(citationOf('"Dédicaces" (11-11-')).toBeUndefined();
        expect(citationOf('"Dédicace"')).toBeUndefined();
        expect(
            selectCitedReferenceNotes(
                [cited],
                [note(2, { raw: '"Dédicace" (11-11-', date: '59-0708M' })],
            )[0].citation,
        ).toBeUndefined();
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

const CURRENT: LibraryNumbering = { plain: true, transcript: false };
const SHP: LibraryNumbering = { plain: true, transcript: true };

describe('getNoteParagraphPlace', () => {
    it.each([
        [
            '"La foi parfaite" Par. 39, 26, 19-20, 51-77, 93-94, 112-114, 123-134, 184.',
            '§ 39, 26, 19-20, 51-77, 93-94, 112-114, 123-134, 184',
        ],
        ['"L´Eau toujours présente au rocher" Par. 147, 150-153, 160.', '§ 147, 150-153, 160'],
        ['« Laisser passer la pression » 13 Jan 1963 par. 112-116, 10-11', '§ 112-116, 10-11'],
        [
            '“Séptimo Sel o” par. 387-390 + 391, 398-399, 392-397',
            '§ 387-390 + 391, 398-399, 392-397',
        ],
        ['“Entombment”, par. 54', '§ 54'],
        ['“Restoration Of The Bride Tree”, pg. 19, par. 7', '§ 7'],
    ])('reads the paragraphs of %j, with no comma before them', (raw, label) => {
        expect(getNoteParagraphPlace({ location: null, raw }, CURRENT)?.label).toBe(label);
    });

    it('names no sermon paragraph after the Church Ages book in the date parenthesis (nya)', () => {
        const raw = '“M’badwo wa mpingo wa Smurna”. (CAB, ndime, 149-150.';
        expect(getNoteParagraphPlace({ location: null, raw }, CURRENT)).toBeNull();
    });

    it('takes no place from an entry naming a second source (ceb)', () => {
        const note = {
            location: null,
            raw: '“Third Exodus”, pg. 33 / “God’s Power To Transform”, par. 177',
        };
        expect(getNoteParagraphPlace(note, CURRENT)).toBeNull();
        expect(formatPrintedReference(note.raw, note, null, null)).toBe(note.raw);
    });

    it('takes the location, else the place after the title of the printed entry', () => {
        expect(getNoteParagraphPlace({ location: 'Absch. 194-196', raw: '' }, CURRENT)).toEqual({
            label: '§ 194-196',
            paragraph: 194,
        });
        expect(
            getNoteParagraphPlace(
                { location: null, raw: '„Israel In Egypt”, par. 63-66' },
                CURRENT,
            ),
        ).toEqual({ label: '§ 63-66', paragraph: 63 });
        expect(
            getNoteParagraphPlace(
                {
                    location: null,
                    raw: 'Christ est identifié comme le même (15/04/1964) Par. E-38, E50-51',
                },
                SHP,
            ),
        ).toEqual({ label: '§ 38, 50-51', paragraph: 38 });
        expect(
            getNoteParagraphPlace({ location: null, raw: '"Dédicace" (11-11-' }, SHP),
        ).toBeNull();
    });

    it('reads a location that starts with the end of the date', () => {
        expect(
            getNoteParagraphPlace(
                { location: 'E), par. 64-70', raw: '“Perfect Faith” (63-0825 E), par. 64-70' },
                CURRENT,
            ),
        ).toEqual({ label: '§ 64-70', paragraph: 64 });
    });

    it('names no paragraph for a page (en Stone 1, n. 12)', () => {
        expect(
            getNoteParagraphPlace(
                {
                    location: 'pg. 44',
                    raw: '“Christ Is The Mystery Of God Revealed” (63-0728), pg. 44',
                },
                SHP,
            ),
        ).toBeNull();
    });

    it.each([
        ['es', '“Israel y La Iglesia, Parte 3”, par. 40-42', '§ 40-42'],
        ['ru', '“Послание к Евреям: глава 6, часть 2”, пар. 417-419', '§ 417-419'],
        [
            'nya',
            '“Zenizeni zosalephera za Mulungu wa Moyo,” Mwala womangira wauzimu No. 39: Kuchokera ku Mawu Owuluridwa a ora ino,',
            undefined,
        ],
        ['fr', '“L’aveugle Bartimée” (15-11-55), par. E-', undefined],
    ])('reads the %s place of %j after the title only', (language, raw, expected) => {
        expect(getNoteParagraphPlace({ location: null, raw }, CURRENT)?.label).toBe(expected);
    });
});

describe('findPlaceInSermon', () => {
    const vgr = { sermonId: '65-0725M', languageCode: 'fr', translationId: 3 };
    const entombment = { location: null, raw: '“Entombment”, par. 54', date: null };

    it('reads the place in the sermon the citation opens, in its translation', () => {
        expect(findPlaceInSermon(entombment, vgr)).toEqual({ label: '§ 54', paragraph: 54 });
        expect(findPlaceInSermon(entombment, { ...vgr, translationId: 1 })).toBeNull();
        expect(
            findPlaceInSermon(entombment, { ...vgr, languageCode: 'ceb', translationId: 2 }),
        ).toBeNull();
    });

    it('names no place when the entry dates another sermon', () => {
        const dated = { ...entombment, date: '65-0725M' };
        expect(findPlaceInSermon(dated, vgr)?.paragraph).toBe(54);
        expect(findPlaceInSermon({ ...dated, date: '65-0725' }, vgr)?.paragraph).toBe(54);
        expect(findPlaceInSermon({ ...dated, date: '63-0318' }, vgr)).toBeNull();
        expect(findPlaceInSermon({ ...dated, date: '65-0725E' }, vgr)).toBeNull();
    });

    it('shows the place of a sermon the library lacks without opening anything', () => {
        expect(findPlaceInSermon(entombment, undefined)).toEqual({ label: '§ 54', paragraph: 54 });
        expect(findPlaceInSermon(undefined, vgr)).toBeNull();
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
    const entry = (
        raw: string,
        language: string,
        location: string | null = null,
        sermonId: string | null = null,
    ) => {
        const note = { location, raw };
        const place = getNoteParagraphPlace(note, language === 'fr' ? SHP : CURRENT);
        return formatPrintedReference(raw, note, place, sermonId);
    };

    it.each([
        [
            'de',
            '„Durst“ (65-0919), Absch. 194-196',
            'Absch. 194-196',
            '„Durst“ (65-0919), § 194-196',
        ],
        [
            'ru',
            '„Седьмая печать“ (24.03.63в), пар. 387-390',
            'пар. 387-390',
            '„Седьмая печать“ (24.03.63в), § 387-390',
        ],
        [
            'es',
            '‘El Consolador” (61-1001E), pár. 52-55, 62-64',
            'pár. 52-55, 62-64',
            '‘El Consolador” (61-1001E), § 52-55, 62-64',
        ],
        [
            'fr',
            '“Les Oints du Temps de la Fin” (65-0725M), par. 53-55',
            'par. 53-55',
            '“Les Oints du Temps de la Fin” (65-0725M), § 53-55',
        ],
        ['fr', '“Par 3 chemins” (60-0101), par. 4', null, '“Par 3 chemins” (60-0101), § 4'],
        ['fr', '“Dédicace” (62-1111)', null, '“Dédicace” (62-1111)'],
        [
            'fr',
            "‘‘Pareil A l'Aigle Qui Eveille Sa Couvée’’ (60-0804), par. E81",
            'par. E81',
            "‘‘Pareil A l'Aigle Qui Eveille Sa Couvée’’ (60-0804), § 81",
        ],
        [
            'en',
            '“Perfect Faith” (63-0825 E), par. 64-70',
            'E), par. 64-70',
            '“Perfect Faith” (63-0825 E), § 64-70',
        ],
        [
            'en',
            '“Questions & Answers” (61-1015M), Q-No. 164, par. 189',
            'Q-No. 164, par. 189',
            '“Questions & Answers” (61-1015M), § 189',
        ],
    ])(
        'writes the %s entry %j with its paragraph place only',
        (language, raw, location, expected) => {
            expect(entry(raw, language, location)).toBe(expected);
        },
    );

    it.each([
        [
            'en',
            '“Christ Is The Mystery Of God Revealed” (63-0728), pg. 44',
            'pg. 44',
            '“Christ Is The Mystery Of God Revealed” (63-0728)',
        ],
        [
            'fr',
            '“Christ Est le Mystère de Dieu Révélé” (63-0728), pg. 44',
            'pg. 44',
            '“Christ Est le Mystère de Dieu Révélé” (63-0728)',
        ],
        [
            'fr',
            '« Ce jour là sur le Calvaire » 25-09-60 pg.7-8 ; 14 -19',
            'pg.7-8 ; 14 -19',
            '« Ce jour là sur le Calvaire » 25-09-60',
        ],
        [
            'en',
            '“Sirs, We Would See Jesus” (61-1224), pg. 15, 17, 22',
            'pg. 15, 17, 22',
            '“Sirs, We Would See Jesus” (61-1224)',
        ],
        [
            'en',
            '"The Second Seal" (63-0319), Seal\'s Book pg. 226',
            "Seal's Book pg. 226",
            '"The Second Seal" (63-0319)',
        ],
        [
            'en',
            '“Questions&Answers” (64-0830E), Q-No. 379',
            'Q-No. 379',
            '“Questions&Answers” (64-0830E)',
        ],
        [
            'en',
            '“Laodicean Church Age”, Church Age Book pg. 363, 379-380',
            null,
            '“Laodicean Church Age”',
        ],
        ['en', '„The Indictment” (Vol. 2 No. 19), pg. 43', 'pg. 43', '„The Indictment”'],
        [
            'en',
            '“The Patmos Vision” (60-1204E), Church Age Book pg. 43-45 / par. 90-91, 131-132',
            'Church Age Book pg. 43-45 / par. 90-91, 131-132',
            '“The Patmos Vision” (60-1204E)',
        ],
        [
            'es',
            '“Edad de la Iglesia de Esmirna”, Libro Edades par. 25-26',
            null,
            '“Edad de la Iglesia de Esmirna”',
        ],
        ['en', '“Shalom” (Vol.13 No.5), par. 137-143', 'par. 137-143', '“Shalom”, § 137-143'],
        [
            'de',
            '"Das Gde-Zeitalter von Smyrna", S. 148 (engl.)',
            null,
            '"Das Gde-Zeitalter von Smyrna"',
        ],
        [
            'pt',
            '“Cristo é o mistério de Deus revelado” (63-0728), página 44',
            'página 44',
            '“Cristo é o mistério de Deus revelado” (63-0728)',
        ],
    ])(
        'drops the place of the %s entry %j that names no paragraph',
        (language, raw, location, expected) => {
            expect(entry(raw, language, location)).toBe(expected);
        },
    );

    it('drops a place the translation does not number that way, with its comma', () => {
        const raw = '“Jesus Christ The Same” (63-0604), par. E-42';
        const note = { location: 'par. E-42', raw };
        const shown = (numbering: LibraryNumbering | null) =>
            formatPrintedReference(raw, note, getNoteParagraphPlace(note, numbering), null);
        expect(shown(CURRENT)).toBe('“Jesus Christ The Same” (63-0604)');
        expect(shown(SHP)).toBe('“Jesus Christ The Same” (63-0604), § 42');
        expect(shown(null)).toBe('“Jesus Christ The Same” (63-0604)');
    });

    it('writes the part of day of a date printed as a code in Latin, dropping a letter naming none (ru)', () => {
        expect(
            entry('“Бог скрывается в простоте” (63-0412в), пар. 347', 'ru', 'в), пар. 347'),
        ).toBe('“Бог скрывается в простоте” (63-0412E), § 347');
        expect(entry('“X” (61-0429у), пар. 5', 'ru', 'пар. 5')).toBe('“X” (61-0429M), § 5');
        expect(entry('“X” (61-0429д), пар. 5', 'ru', 'пар. 5')).toBe('“X” (61-0429A), § 5');
        expect(entry('“От начала не было так” (62-0630з), пар. 72', 'ru', 'з), пар. 72')).toBe(
            '“От начала не было так” (62-0630), § 72',
        );
        expect(entry('“X” (62-0630M), par. 7', 'en', 'par. 7')).toBe('“X” (62-0630M), § 7');
    });

    it('writes a date printed day first as the sermon code when it is the sermon’s (fr Stone 101A)', () => {
        const raw = '"Hébreux, Questions & réponses Part I" (25-09-57), par. 163-177';
        expect(entry(raw, 'fr', 'par. 163-177', '57-0925')).toBe(
            '"Hébreux, Questions & réponses Part I" (57-0925), § 163-177',
        );
        expect(entry(raw, 'fr', 'par. 163-177', '57-0926')).toBe(
            '"Hébreux, Questions & réponses Part I" (25-09-57), § 163-177',
        );
        expect(entry(raw, 'fr', 'par. 163-177')).toBe(
            '"Hébreux, Questions & réponses Part I" (25-09-57), § 163-177',
        );
        expect(
            entry(
                '« Pourquoi suis-je contre les religions organisées » (11-11-62S), par. 43',
                'fr',
                'par. 43',
                '62-1111E',
            ),
        ).toBe('« Pourquoi suis-je contre les religions organisées » (62-1111S), § 43');
        expect(
            entry(
                '« Ta semence possédera la porte » (21-01-62 M), par. 24-25',
                'fr',
                'M), par. 24-25',
                '62-0121M',
            ),
        ).toBe('« Ta semence possédera la porte » (62-0121M), § 24-25');
        expect(entry('“Х” (11.11.62в), пар. 200', 'ru', 'пар. 200', '62-1111E')).toBe(
            '“Х” (62-1111E), § 200',
        );
        expect(entry('“Х” (01.09.63у), пар. 20', 'ru', 'пар. 20', '63-0901M')).toBe(
            '“Х” (63-0901M), § 20',
        );
        expect(entry('“X” (31-02-57), par. 1', 'fr', 'par. 1', '57-0231')).toBe(
            '“X” (31-02-57), § 1',
        );
        expect(entry('“X” (12-13-57), par. 1', 'fr', 'par. 1', '57-1312')).toBe(
            '“X” (12-13-57), § 1',
        );
    });
});

describe('closeReference', () => {
    it.each([
        ['"Dédicace" (11-11-', '"Dédicace"'],
        ['“L’aveugle Bartimée” (15-11-55), par. E-', '“L’aveugle Bartimée” (15-11-55)'],
        [
            '"Revelation, Book of Symbols (56-0617), par. 64',
            '"Revelation, Book of Symbols" (56-0617), par. 64',
        ],
        ['“Hebrews Ch.6,', '“Hebrews Ch.6”'],
        [
            '“M’badwo wa Mpingo wa Smuina,” (CAB Tsamba 151, 118',
            '“M’badwo wa Mpingo wa Smuina,” (CAB Tsamba 151, 118)',
        ],
    ])('closes %j as %j, never leaving a date cut short', (raw, expected) => {
        expect(closeReference(raw)).toBe(expected);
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
