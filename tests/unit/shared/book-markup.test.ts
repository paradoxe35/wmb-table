import { describe, expect, it } from 'vitest';
import {
    bookMarkupToPlainText,
    createBookPlainOffsetMapper,
    findBookInsertionRange,
    mapBookMarkupRangesToPlain,
    normalizeBookText,
    parseBookMarkup,
} from '@shared/book-markup';

function expectSegmentsJoinToPlainText(text: string): void {
    const joined = parseBookMarkup(text)
        .map((segment) => segment.text)
        .join('');
    expect(joined).toBe(bookMarkupToPlainText(text));
}

// Lines below are copied from the en and fr book packs.
const EN_CITATION =
    'Now, what is the fruit of the Spirit? See? Love, joy, peace... ^(Gal. 5:22-23).^ ~[Desperation - 63-0901E]~';
const EN_EPIGRAPH = '^Exodus 12:13, “...and when I see the blood, I will pass over you...”^';
const EN_EMPHASIS_AROUND_SCRIPTURE =
    'by shedding His own Blood *^(Rev. 1:5-6)^. He did that. *Then, from';
const EN_UNBALANCED =
    '^“The time is at hand.”^ The time was not at hand previously. Thus we immediately learn a principle — ^the revelation of God for each age ^can come in that age only, ^and at a specific time';
const FR_NOTE =
    'Cette petite île se trouve dans la mer Égée, à 30 milles ~[50 kilomètres—N.D.T.]~ des côtes de l’Asie Mineure.';
const FR_EMPHASIS =
    '*Nous savons que l’homme doit mourir, et après cela vient le jugement *^(Heb. 9:27-28).^ *La mort n’est pas une chose difficile en soi.*';

describe('parseBookMarkup', () => {
    it('returns one text segment for a line without markup', () => {
        expect(parseBookMarkup('Il était dans l’île appelée Patmos.')).toEqual([
            { type: 'text', text: 'Il était dans l’île appelée Patmos.' },
        ]);
    });

    it('returns nothing for an empty line', () => {
        expect(parseBookMarkup('')).toEqual([]);
        expect(bookMarkupToPlainText('')).toBe('');
    });

    it('reads a sermon citation with its id after the last " - "', () => {
        const segments = parseBookMarkup(EN_CITATION);
        expect(segments.at(-1)).toEqual({
            type: 'citation',
            text: '[Desperation - 63-0901E]',
            label: 'Desperation - 63-0901E',
            title: 'Desperation',
            sermonId: '63-0901E',
        });
        expect(segments).toContainEqual({
            type: 'scripture',
            text: '(Gal. 5:22-23).',
            emphasis: false,
        });
    });

    it('reads sermon ids without a suffix and titles that contain " - "', () => {
        const [citation] = parseBookMarkup(
            '~[The Mystery of the Cross - Christianity is Self-Denial - 47-0412]~',
        );
        expect(citation).toMatchObject({
            type: 'citation',
            title: 'The Mystery of the Cross - Christianity is Self-Denial',
            sermonId: '47-0412',
        });
        expect(parseBookMarkup('~[Le Signe - 65-1128M]~')[0]).toMatchObject({
            sermonId: '65-1128M',
        });
    });

    it('keeps a translator’s note as bracketed text, not a citation', () => {
        const segments = parseBookMarkup(FR_NOTE);
        expect(segments).toEqual([
            {
                type: 'text',
                text: 'Cette petite île se trouve dans la mer Égée, à 30 milles [50 kilomètres—N.D.T.] des côtes de l’Asie Mineure.',
            },
        ]);
    });

    it('marks a whole epigraph as Scripture', () => {
        expect(parseBookMarkup(EN_EPIGRAPH)).toEqual([
            {
                type: 'scripture',
                text: 'Exodus 12:13, “...and when I see the blood, I will pass over you...”',
                emphasis: false,
            },
        ]);
    });

    it('marks Scripture inside emphasis as emphasised Scripture', () => {
        const segments = parseBookMarkup(EN_EMPHASIS_AROUND_SCRIPTURE);
        expect(segments).toEqual([
            { type: 'text', text: 'by shedding His own Blood ' },
            { type: 'scripture', text: '(Rev. 1:5-6)', emphasis: true },
            { type: 'emphasis', text: '. He did that. ' },
            { type: 'text', text: 'Then, from' },
        ]);
    });

    it('handles French emphasis with accents and apostrophes', () => {
        const segments = parseBookMarkup(FR_EMPHASIS);
        expect(segments[0]).toEqual({
            type: 'emphasis',
            text: 'Nous savons que l’homme doit mourir, et après cela vient le jugement ',
        });
        expect(segments[1]).toEqual({
            type: 'scripture',
            text: '(Heb. 9:27-28).',
            emphasis: false,
        });
        expect(segments.at(-1)).toEqual({
            type: 'emphasis',
            text: 'La mort n’est pas une chose difficile en soi.',
        });
        expectSegmentsJoinToPlainText(FR_EMPHASIS);
    });

    it('drops the unpaired last marker instead of running it to the end of the line', () => {
        const segments = parseBookMarkup(EN_UNBALANCED);
        expect(segments.at(-1)).toEqual({
            type: 'text',
            text: 'can come in that age only, and at a specific time',
        });
        expect(segments.at(-2)).toEqual({
            type: 'scripture',
            text: 'the revelation of God for each age ',
            emphasis: false,
        });
        expect(bookMarkupToPlainText(EN_UNBALANCED)).not.toContain('^');
        expectSegmentsJoinToPlainText(EN_UNBALANCED);
    });

    it('drops a lone emphasis marker', () => {
        expect(parseBookMarkup('*Move all the trash out!')).toEqual([
            { type: 'text', text: 'Move all the trash out!' },
        ]);
    });

    it('keeps an unclosed insertion as plain text', () => {
        expect(bookMarkupToPlainText('voir ~[note sans fin')).toBe('voir ~[note sans fin');
    });

    it('ignores markers inside a citation', () => {
        const [citation] = parseBookMarkup('~[What *Is* ^That^ - 63-0901E]~');
        expect(citation).toMatchObject({ type: 'citation', title: 'What *Is* ^That^' });
    });
});

describe('bookMarkupToPlainText', () => {
    it('strips Scripture and emphasis markers and brackets insertions', () => {
        expect(bookMarkupToPlainText(EN_CITATION)).toBe(
            'Now, what is the fruit of the Spirit? See? Love, joy, peace... (Gal. 5:22-23). [Desperation - 63-0901E]',
        );
    });

    it('joins segment texts exactly, for every sample line', () => {
        for (const line of [EN_CITATION, EN_EPIGRAPH, EN_EMPHASIS_AROUND_SCRIPTURE, FR_NOTE]) {
            expectSegmentsJoinToPlainText(line);
        }
    });
});

describe('mapBookMarkupRangesToPlain', () => {
    it('moves raw ranges onto the plain text', () => {
        const raw = 'Love ^(Gal. 5:22-23).^ joy *peace* ~[The Token - 64-0208]~';
        const plain = bookMarkupToPlainText(raw);
        const ranges = ['joy', 'peace', 'Token'].map((word) => ({
            start: raw.indexOf(word),
            end: raw.indexOf(word) + word.length,
        }));
        const mapped = mapBookMarkupRangesToPlain(raw, ranges);
        expect(mapped.map((range) => plain.slice(range.start, range.end))).toEqual([
            'joy',
            'peace',
            'Token',
        ]);
    });

    it('maps accented French words after markup', () => {
        const raw = FR_EMPHASIS;
        const plain = bookMarkupToPlainText(raw);
        const start = raw.indexOf('n’est');
        const [mapped] = mapBookMarkupRangesToPlain(raw, [{ start, end: start + 5 }]);
        expect(plain.slice(mapped.start, mapped.end)).toBe('n’est');
    });

    it('drops ranges that cover only markers and clamps out-of-range offsets', () => {
        expect(mapBookMarkupRangesToPlain('^a^', [{ start: 0, end: 1 }])).toEqual([]);
        expect(mapBookMarkupRangesToPlain('abc', [{ start: -5, end: 99 }])).toEqual([
            { start: 0, end: 3 },
        ]);
    });
});

describe('normalizeBookText', () => {
    it.each([
        ['C´est De l´Accepter', 'C’est De l’Accepter'],
        ['Toute L ´Armure', 'Toute L’Armure'],
        ['ce qui s ´est passé', 'ce qui s’est passé'],
        ['*c´ était un Agneau', '*c’était un Agneau'],
        ['jusqu´ à Jésus-Christ', 'jusqu’à Jésus-Christ'],
        ['In my Father´s house', 'In my Father’s house'],
        ['votre privilège d´*avoir tout', 'votre privilège d’*avoir tout'],
        ['l´^Esprit^', 'l’^Esprit^'],
    ])('turns an acute accent between letters into an apostrophe: %s', (input, expected) => {
        expect(normalizeBookText(input)).toBe(expected);
    });

    it.each([
        ['´église; car, nous', 'a line that lost the letter before it'],
        ['qu’elle fasse, ´Le toucher`', 'an opening quote after a comma'],
        ['Jésus est Seigneur!´ Si ce n’est', 'a closing quote after punctuation'],
        ['^´amour de Dieu', 'markup at the start of the line'],
        ['l’Église', 'a real apostrophe'],
        ['', 'an empty line'],
    ])('leaves %s alone (%s)', (input) => {
        expect(normalizeBookText(input)).toBe(input);
    });

    it('normalises book text for parsing and plain text', () => {
        const raw = '*C´est* ce qui s ´est passé ~[L ´Enlèvement]~';
        expect(bookMarkupToPlainText(raw)).toBe('C’est ce qui s’est passé [L’Enlèvement]');
        expect(parseBookMarkup(raw)[0]).toEqual({ type: 'emphasis', text: 'C’est' });
        expect(bookMarkupToPlainText(normalizeBookText(raw))).toBe(bookMarkupToPlainText(raw));
    });

    it('maps raw ranges past a dropped stray space onto the plain text', () => {
        const raw = 'Toute L ´Armure de Dieu, c´ était *la Parole* ~[L ´Enlèvement]~';
        const plain = bookMarkupToPlainText(raw);
        expect(plain).toBe('Toute L’Armure de Dieu, c’était la Parole [L’Enlèvement]');
        const words = ['Armure', 'Dieu', 'était', 'Parole', 'Enlèvement'];
        const ranges = words.map((word) => ({
            start: raw.indexOf(word),
            end: raw.indexOf(word) + word.length,
        }));
        expect(
            mapBookMarkupRangesToPlain(raw, ranges).map((range) =>
                plain.slice(range.start, range.end),
            ),
        ).toEqual(words);
    });
});

describe('offsets for the PDF layer', () => {
    const raw = 'C´est *là*: ~[50 km—N.D.T.]~ puis ^Jean 3^ ~[Desperation - 63-0901E]~ fin.';
    const plain = bookMarkupToPlainText(raw);

    it('maps a raw offset to the plain text, through markup and acute apostrophes', () => {
        const toPlain = createBookPlainOffsetMapper(raw);
        expect(plain.slice(toPlain(raw.indexOf('puis')))).toMatch(/^puis/);
        expect(plain.slice(toPlain(raw.indexOf('Jean')))).toMatch(/^Jean 3/);
        expect(toPlain(0)).toBe(0);
        expect(toPlain(raw.length)).toBe(plain.length);
        expect(toPlain(raw.length + 10)).toBe(plain.length);
    });

    it('finds the plain range of the n-th insertion, a note or a sermon citation', () => {
        const note = findBookInsertionRange(raw, 0)!;
        const citation = findBookInsertionRange(raw, 1)!;
        expect(plain.slice(note.start, note.end)).toBe('[50 km—N.D.T.]');
        expect(plain.slice(citation.start, citation.end)).toBe('[Desperation - 63-0901E]');
        expect(findBookInsertionRange(raw, 2)).toBeNull();
    });
});
