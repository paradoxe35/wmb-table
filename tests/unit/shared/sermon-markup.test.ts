import { describe, expect, it } from 'vitest';
import {
    mapSermonRangeToRaw,
    mapSermonRangesToPlain,
    parseSermonMarkup,
    sermonMarkupToPlainText,
} from '@shared/sermon-markup';

// Paragraphs below are copied from the en and fr sermon packs.
const EN_HEBREWS =
    '^By faith Abel offered unto God a more excellent sacrifice than Cain,^ ^by which he obtained^ a ^witness…he was righteous, God testifying of his gifts: and by it…being dead yet^ spake^.^';
const EN_SONG_NOTE = 'All right come. ~[Congregation sings ^Only Believe^—Ed.]~';
const EN_NOTE_INSIDE_SONG = '^~[Congregation sings, ^Only Believe^—Ed.]~…Lord, I believe^';
const EN_SMALL_CAPS_LORD = '^Make haste, O God, to deliver me; make haste to help me, O L^^ord^^.^';
const EN_QUESTION =
    '~[Brother Neville reads the question—Ed.]~\n*14.* ~[*Is not Isaiah’s meaning of “the beating of the swords into plowshares” **to come to pass during the one-thousand-year reign of Christ?*]~';
const FR_NESTED_NOTE =
    'Gene, est-ce que tu connais le nom de ce terrain de camping? ~[Frère Gene dit : “On m’a dit que c’est à douze milles ~[19 km]~ de Middletown.”—N.D.É.]~ Frère Sullivan.';
const FR_NOTE_OVER_TWO_LINES =
    'du cha-…\n~[Un frère lit I Corinthiens 13.11-13 :\n^Lorsque j’étais enfant, je parlais comme un enfant.^—N.D.É.]~';
const FR_NOTE_OPENED_IN_PREVIOUS_PARAGRAPH =
    'Est-ce que vous comprenez? L’assemblée dit : “Amen.” — N.D.É.]~';
const FR_NOTE_CLOSED_IN_NEXT_PARAGRAPH =
    'Bonsoir, monsieur. Croyez-vous le Seigneur Jésus-Christ? ~[Le frère dit : “Amen.”—N.D.É.';
const FR_BACKTICK_NOTES =
    'Vous avez mal aux pieds. `[La dame dit: "Oui." - N.D.E.]` C\'est exact. `["Oui."]` Et vous avez un grand désir.';
const FR_BACKTICK_ASIDE = "^Laisse-moi abattre l'orgueil `(pour marcher avec les autres),`^";
const FR_SONG_LINES =
    "J'abandonne tout, Seigneur.\n^... abandonne tout,^\n^Tout à Toi, mon Sauveur béni.^";

function expectSegmentsJoinToPlainText(text: string): void {
    const joined = parseSermonMarkup(text)
        .map((segment) => segment.text)
        .join('');
    expect(joined).toBe(sermonMarkupToPlainText(text));
}

function rawRangeOf(text: string, words: string): { start: number; end: number } {
    const start = text.indexOf(words);
    if (start < 0) throw new Error(`"${words}" is not in the paragraph`);
    return { start, end: start + words.length };
}

describe('sermonMarkupToPlainText', () => {
    it('leaves a paragraph without markup as it is, and an empty one empty', () => {
        expect(sermonMarkupToPlainText('Il était dans l’île appelée Patmos.')).toBe(
            'Il était dans l’île appelée Patmos.',
        );
        expect(sermonMarkupToPlainText('')).toBe('');
        expect(parseSermonMarkup('')).toEqual([]);
    });

    it('strips Scripture markers, also back to back', () => {
        expect(sermonMarkupToPlainText(EN_HEBREWS)).toBe(
            'By faith Abel offered unto God a more excellent sacrifice than Cain, by which he obtained a witness…he was righteous, God testifying of his gifts: and by it…being dead yet spake.',
        );
        expect(sermonMarkupToPlainText(EN_SMALL_CAPS_LORD)).toBe(
            'Make haste, O God, to deliver me; make haste to help me, O Lord.',
        );
    });

    it('brackets notes without their tildes, with the markup inside them read too', () => {
        expect(sermonMarkupToPlainText(EN_SONG_NOTE)).toBe(
            'All right come. [Congregation sings Only Believe—Ed.]',
        );
        expect(sermonMarkupToPlainText(EN_QUESTION)).toBe(
            '[Brother Neville reads the question—Ed.]\n14. [Is not Isaiah’s meaning of “the beating of the swords into plowshares” to come to pass during the one-thousand-year reign of Christ?]',
        );
    });

    it('reads a note inside a note, and a note that runs over two lines', () => {
        expect(sermonMarkupToPlainText(FR_NESTED_NOTE)).toBe(
            'Gene, est-ce que tu connais le nom de ce terrain de camping? [Frère Gene dit : “On m’a dit que c’est à douze milles [19 km] de Middletown.”—N.D.É.] Frère Sullivan.',
        );
        expect(sermonMarkupToPlainText(FR_NOTE_OVER_TWO_LINES)).toBe(
            'du cha-…\n[Un frère lit I Corinthiens 13.11-13 :\nLorsque j’étais enfant, je parlais comme un enfant.—N.D.É.]',
        );
    });

    it('keeps the bracket of a note that opens or closes in another paragraph, without its tilde', () => {
        expect(sermonMarkupToPlainText(FR_NOTE_OPENED_IN_PREVIOUS_PARAGRAPH)).toBe(
            'Est-ce que vous comprenez? L’assemblée dit : “Amen.” — N.D.É.]',
        );
        expect(sermonMarkupToPlainText(FR_NOTE_CLOSED_IN_NEXT_PARAGRAPH)).toBe(
            'Bonsoir, monsieur. Croyez-vous le Seigneur Jésus-Christ? [Le frère dit : “Amen.”—N.D.É.',
        );
    });

    it('drops the backticks the older French translation wraps its notes in, and keeps others', () => {
        expect(sermonMarkupToPlainText(FR_BACKTICK_NOTES)).toBe(
            'Vous avez mal aux pieds. [La dame dit: "Oui." - N.D.E.] C\'est exact. ["Oui."] Et vous avez un grand désir.',
        );
        expect(sermonMarkupToPlainText(FR_BACKTICK_ASIDE)).toBe(
            "Laisse-moi abattre l'orgueil (pour marcher avec les autres),",
        );
        expect(sermonMarkupToPlainText('Et nous y sommes aujourd`hui.')).toBe(
            'Et nous y sommes aujourd`hui.',
        );
    });

    it('cleans a fragment of a paragraph, such as a snippet saved by an older version', () => {
        expect(sermonMarkupToPlainText('^Now faith is the substance')).toBe(
            'Now faith is the substance',
        );
        expect(sermonMarkupToPlainText('yet^ spake^.^')).toBe('yet spake.');
        expect(sermonMarkupToPlainText('~[Blank spot on tape')).toBe('[Blank spot on tape');
    });

    it('joins segment texts exactly, for every sample paragraph', () => {
        for (const text of [
            EN_HEBREWS,
            EN_SONG_NOTE,
            EN_NOTE_INSIDE_SONG,
            EN_SMALL_CAPS_LORD,
            EN_QUESTION,
            FR_NESTED_NOTE,
            FR_NOTE_OVER_TWO_LINES,
            FR_NOTE_OPENED_IN_PREVIOUS_PARAGRAPH,
            FR_NOTE_CLOSED_IN_NEXT_PARAGRAPH,
            FR_BACKTICK_NOTES,
            FR_BACKTICK_ASIDE,
            FR_SONG_LINES,
        ]) {
            expectSegmentsJoinToPlainText(text);
        }
    });
});

describe('parseSermonMarkup', () => {
    it('marks Scripture as Scripture', () => {
        expect(parseSermonMarkup('Hebrews 11:\n^Now faith is the substance.^')).toEqual([
            { type: 'text', text: 'Hebrews 11:\n' },
            { type: 'scripture', text: 'Now faith is the substance.', emphasis: false },
        ]);
    });

    it('pairs Scripture markers across the lines of a paragraph', () => {
        expect(parseSermonMarkup(FR_SONG_LINES)).toEqual([
            { type: 'text', text: "J'abandonne tout, Seigneur.\n" },
            { type: 'scripture', text: '... abandonne tout,', emphasis: false },
            { type: 'text', text: '\n' },
            { type: 'scripture', text: 'Tout à Toi, mon Sauveur béni.', emphasis: false },
        ]);
    });

    it('gives a note its own markup, apart from the Scripture around it', () => {
        expect(parseSermonMarkup(EN_NOTE_INSIDE_SONG)).toEqual([
            { type: 'text', text: '[Congregation sings, ' },
            { type: 'scripture', text: 'Only Believe', emphasis: false },
            { type: 'text', text: '—Ed.]' },
            { type: 'scripture', text: '…Lord, I believe', emphasis: false },
        ]);
    });

    it('marks emphasis, also inside a note', () => {
        const segments = parseSermonMarkup(EN_QUESTION);
        expect(segments).toContainEqual({ type: 'emphasis', text: '14.' });
        expect(segments).toContainEqual({
            type: 'emphasis',
            text: 'Is not Isaiah’s meaning of “the beating of the swords into plowshares” to come to pass during the one-thousand-year reign of Christ?',
        });
    });
});

describe('sermon highlight offsets', () => {
    it('shows a highlight saved on the raw paragraph on the same words', () => {
        const plain = sermonMarkupToPlainText(EN_HEBREWS);
        const saved = [
            rawRangeOf(EN_HEBREWS, 'excellent sacrifice'),
            rawRangeOf(EN_HEBREWS, '^by which he obtained^'),
            rawRangeOf(EN_HEBREWS, 'dead yet^ spake^.^'),
        ];
        expect(
            mapSermonRangesToPlain(EN_HEBREWS, saved).map(({ start, end }) =>
                plain.slice(start, end),
            ),
        ).toEqual(['excellent sacrifice', 'by which he obtained', 'dead yet spake.']);
    });

    it('shows a highlight inside a nested note and after it on the same words', () => {
        const plain = sermonMarkupToPlainText(FR_NESTED_NOTE);
        const saved = [
            rawRangeOf(FR_NESTED_NOTE, '~[19 km]~'),
            rawRangeOf(FR_NESTED_NOTE, 'de Middletown'),
            rawRangeOf(FR_NESTED_NOTE, 'Frère Sullivan'),
        ];
        expect(
            mapSermonRangesToPlain(FR_NESTED_NOTE, saved).map(({ start, end }) =>
                plain.slice(start, end),
            ),
        ).toEqual(['[19 km]', 'de Middletown', 'Frère Sullivan']);
    });

    it('drops a saved range that covers only markers', () => {
        expect(mapSermonRangesToPlain(EN_HEBREWS, [{ start: 0, end: 1 }])).toEqual([]);
    });

    it('saves a selection of the shown text on the raw words, without the markers at its edges', () => {
        const plain = sermonMarkupToPlainText(EN_HEBREWS);
        const selected = rawRangeOf(plain, 'by which he obtained');
        const raw = mapSermonRangeToRaw(EN_HEBREWS, selected);
        expect(EN_HEBREWS.slice(raw.start, raw.end)).toBe('by which he obtained');
        expect(mapSermonRangesToPlain(EN_HEBREWS, [raw])).toEqual([selected]);
    });

    it('saves a selected note with its tildes', () => {
        const plain = sermonMarkupToPlainText(EN_SONG_NOTE);
        const selected = rawRangeOf(plain, '[Congregation sings Only Believe—Ed.]');
        const raw = mapSermonRangeToRaw(EN_SONG_NOTE, selected);
        expect(EN_SONG_NOTE.slice(raw.start, raw.end)).toBe(
            '~[Congregation sings ^Only Believe^—Ed.]~',
        );
    });

    it('round-trips every selection of a marked-up paragraph', () => {
        for (const text of [EN_HEBREWS, EN_NOTE_INSIDE_SONG, FR_NESTED_NOTE, FR_BACKTICK_NOTES]) {
            const plain = sermonMarkupToPlainText(text);
            for (let start = 0; start < plain.length; start += 3) {
                for (let end = start + 1; end <= plain.length; end += 7) {
                    const raw = mapSermonRangeToRaw(text, { start, end });
                    expect(mapSermonRangesToPlain(text, [raw])).toEqual([{ start, end }]);
                }
            }
        }
    });

    it('clamps a selection past the end of the paragraph', () => {
        const raw = mapSermonRangeToRaw(EN_SONG_NOTE, { start: 5, end: 10_000 });
        expect(raw).toEqual({ start: 5, end: EN_SONG_NOTE.length });
    });

    it('saves a selection from the start of the paragraph from offset 0', () => {
        const raw = mapSermonRangeToRaw(EN_HEBREWS, { start: 0, end: 8 });
        expect(raw.start).toBe(0);
        expect(EN_HEBREWS.slice(raw.start, raw.end)).toBe('^By faith');
    });
});
