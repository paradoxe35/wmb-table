import type { SermonListItem } from '@shared/types';

const NOT_IN_WORD = String.raw`(?<![\p{L}\p{N}])`;
/** The "E" of the older tape transcripts, Latin or Cyrillic ("пар. Е14"), and its dash. */
const TRANSCRIPT = String.raw`[EЕ]\s?[-–]?\s?`;
const NUMBER_AHEAD = String.raw`(?=(?:${TRANSCRIPT})?\d)`;
/** The word ends there: punctuation or a space follows ("ndime . 121", "ndime ,115"), or the number itself. */
const WORD_END = String.raw`(?:[.:,\s][.:,\s]*|(?=\d))`;
/** par. (fr, en, es, pt, it, ro…), pár./párr./párrafos (es), parágrafo(s) (pt), пар./п./п.п. (ru), Absch./Abschn. (de), ndime (nya). */
export const PARAGRAPH_TOKEN = new RegExp(
    `${NOT_IN_WORD}(?:pars?|párr?|párrafos?|parágrafos?|пар|absch|abschn|ndime|п\\.\\s?п|п)${WORD_END}${NUMBER_AHEAD}`,
    'iu',
);
const PARAGRAPH_NUMBER = String.raw`(?:${TRANSCRIPT})?\d+[a-z]?`;
const PARAGRAPH_NUMBERS = new RegExp(
    `^${PARAGRAPH_NUMBER}(?:\\s*[-–,+/;&]\\s*${PARAGRAPH_NUMBER})*`,
    'iu',
);
const TRANSCRIPT_MARK = new RegExp(`${TRANSCRIPT}(?=\\d)`, 'giu');
const LISTED_NUMBER = new RegExp(`(${TRANSCRIPT})?\\d+`, 'giu');
/** The Church Ages book numbers its own paragraphs: "Church Age Book pg. 43 / par. 90", "Libro Edades par. 180". */
const CHURCH_AGES_BOOK =
    /church[\s-]*age|\bCAB\b|edades|gde-?za|gemeindezeitalter|livre des âges|era da igreja/iu;

/** Whether the paragraphs after `text` are the Church Ages book's, not a sermon's. */
export function namesChurchAgesBook(text: string): boolean {
    return CHURCH_AGES_BOOK.test(text);
}

/** Which printed paragraph numbers a library translation numbers the same way. */
export interface LibraryNumbering {
    /** "par. 23", the numbering of the current transcripts. */
    plain: boolean;
    /** "par. E-23", the numbering of the older tape transcripts. */
    transcript: boolean;
}

const CURRENT: LibraryNumbering = { plain: true, transcript: false };
const TRANSCRIPT_ONLY: LibraryNumbering = { plain: false, transcript: true };
const BOTH: LibraryNumbering = { plain: true, transcript: true };

/**
 * By language and translation id, the numberings that fit: checked once against the Stones'
 * quotes, kept where at least 80 % of ten or more entries quote the cited paragraphs (±2). See
 * specs/books.md for the figures. Translations not listed, or with too few entries, name none.
 */
const TRANSLATION_NUMBERING: Record<string, LibraryNumbering> = {
    'en:0': CURRENT,
    'fr:2': BOTH,
    'fr:3': CURRENT,
    'fr:4': CURRENT,
    'es:1': TRANSCRIPT_ONLY,
    'es:2': CURRENT,
    'de:1': TRANSCRIPT_ONLY,
    'de:2': CURRENT,
    'it:2': CURRENT,
    'nya:2': CURRENT,
    'pt:1': TRANSCRIPT_ONLY,
    'pt:2': TRANSCRIPT_ONLY,
    'pt:3': CURRENT,
    'ru:6': CURRENT,
};

/**
 * How the library's sermon numbers its paragraphs, from the translation it opens in. A sermon
 * not in the library is taken as numbered like the current transcripts the Stones mostly cite.
 */
export function getLibraryNumbering(
    sermon?: Pick<SermonListItem, 'languageCode' | 'translationId'>,
): LibraryNumbering | null {
    if (!sermon) return CURRENT;
    return TRANSLATION_NUMBERING[`${sermon.languageCode}:${sermon.translationId}`] ?? null;
}

/** A number after an "E" one is of its numbering too: "E-24-26,36". */
function fitsNumbering(numbers: string, numbering: LibraryNumbering): boolean {
    let transcript = false;
    for (const [, mark] of numbers.matchAll(LISTED_NUMBER)) {
        transcript ||= !!mark;
        if (!(transcript ? numbering.transcript : numbering.plain)) return false;
    }
    return true;
}

export interface ParagraphPlace {
    /** "§ 53-55" in every language. */
    label: string;
    /** The sermon paragraph the place starts at. */
    paragraph: number;
}

/**
 * The paragraphs a printed place names in the library's sermon. Null when it names none the
 * library numbers the same way: a page ("pg. 44", "Seite 12"), a question ("Q-No. 379"), the
 * Church Ages book's paragraphs, a bare number, or numbers of another numbering.
 */
export function findParagraphPlace(
    printed: string,
    numbering: LibraryNumbering | null,
): ParagraphPlace | null {
    const token = PARAGRAPH_TOKEN.exec(printed);
    if (!token || !numbering || namesChurchAgesBook(printed.slice(0, token.index))) return null;
    const numbers = PARAGRAPH_NUMBERS.exec(printed.slice(token.index + token[0].length))?.[0];
    if (!numbers || !fitsNumbering(numbers, numbering)) return null;
    const label = numbers.replace(TRANSCRIPT_MARK, '');
    return { label: `§ ${label}`, paragraph: Number(/\d+/.exec(label)![0]) };
}
