import { normalizeBookText } from '@shared/book-markup';

const LETTER_RUN = /[\p{L}\p{M}]+/gu;
const LETTER = /\p{L}/u;
const ROMAN_NUMERAL = /^(?=[IVX])X{0,3}(IX|IV|V?I{0,3})$/;
const SCRIPTURE_ONLY = /^\s*\^[^^]*\^\s*$/;
const UPPERCASE = /\p{Lu}/u;
const LOWERCASE = /\p{Ll}/u;
const DIGIT = /\d/;
const APOSTROPHES = new Set(["'", '’', '‘', 'ʼ', '´']);
const ELISION_PREFIXES = new Set([
    'qu',
    'jusqu',
    'lorsqu',
    'puisqu',
    'quelqu',
    'presqu',
    'all',
    'dall',
    'dell',
    'nell',
    'sull',
    'quell',
    'quest',
]);
const CONTRACTION_SUFFIXES = new Set(['s', 't', 'm', 'd', 'll', 've', 're']);

interface LetterRun {
    word: string;
    offset: number;
}

function isMixedCase(word: string): boolean {
    return UPPERCASE.test(word.slice(1)) && LOWERCASE.test(word);
}

function capitalise(word: string): string {
    return word.charAt(0).toLocaleUpperCase() + word.slice(1).toLocaleLowerCase();
}

function isElisionPrefix(word: string): boolean {
    const lowered = word.toLocaleLowerCase();
    return lowered.length === 1 || ELISION_PREFIXES.has(lowered);
}

/** The run right before `run`, when only an apostrophe separates them ("L’Église", "Lord’s"). */
function getApostrophePrefix(
    text: string,
    run: LetterRun,
    previous: LetterRun | null,
): string | null {
    const joinedToPrevious = previous && previous.offset + previous.word.length === run.offset - 1;
    return joinedToPrevious && APOSTROPHES.has(text.charAt(run.offset - 1)) ? previous.word : null;
}

/** Afrikaans "’n" (a, an) is written lowercase even at the start of a title. */
function isAfrikaansArticle(text: string, { word, offset }: LetterRun): boolean {
    return (
        word.toLocaleLowerCase() === 'n' &&
        APOSTROPHES.has(text.charAt(offset - 1)) &&
        !LETTER.test(text.charAt(offset - 2))
    );
}

function caseLetterRun(text: string, run: LetterRun, previous: LetterRun | null): string {
    const { word, offset } = run;
    if (offset > 0 && DIGIT.test(text.charAt(offset - 1))) return word;
    if (isAfrikaansArticle(text, run)) return 'n';
    if (isMixedCase(word)) return word;

    const apostrophePrefix = getApostrophePrefix(text, run, previous);
    if (apostrophePrefix === null) return ROMAN_NUMERAL.test(word) ? word : capitalise(word);

    const startsNewWord =
        isElisionPrefix(apostrophePrefix) && !CONTRACTION_SUFFIXES.has(word.toLocaleLowerCase());
    return startsNewWord ? capitalise(word) : word.toLocaleLowerCase();
}

/**
 * Capitalises every word of a heading line, as the library's sermon titles do ("Exposé Des Sept Âges De L’Église").
 * Parts after a hyphen or an elided article are words too ("Jésus-Christ", "L’Église"), but an
 * English contraction is not ("The Lord’s Day"). Roman numerals, words glued to a number
 * ("63-0901E", "1st") and mixed-case names ("McKay") are kept, and a line that is only a
 * `^Scripture^` reference is left untouched.
 */
export function toBookTitleCase(text: string): string {
    if (SCRIPTURE_ONLY.test(text)) {
        return text;
    }

    let previous: LetterRun | null = null;
    return text.replace(LETTER_RUN, (word: string, offset: number) => {
        const run = { word, offset };
        const cased = caseLetterRun(text, run, previous);
        previous = run;
        return cased;
    });
}

const SPACE_RUN = /\s{2,}/g;
const SPACE_BEFORE_COMMA_OR_STOP = /\s+(?=,|\.(?!\.))/g;
const COMMA_BEFORE_LETTER = /,(?=\p{L})/gu;
const SPACE_BEFORE_HIGH_PUNCTUATION = /\s+(?=[?!;:])/g;
/** French typography puts a space before ? ! ; and :, so only French titles keep it. */
const SPACED_HIGH_PUNCTUATION_LANGUAGES = new Set(['fr']);

function tidyTitleSpacing(title: string, langCode: string): string {
    const tidied = title
        .trim()
        .replace(SPACE_RUN, ' ')
        .replace(SPACE_BEFORE_COMMA_OR_STOP, '')
        .replace(COMMA_BEFORE_LETTER, ', ');
    return SPACED_HIGH_PUNCTUATION_LANGUAGES.has(langCode)
        ? tidied
        : tidied.replace(SPACE_BEFORE_HIGH_PUNCTUATION, '');
}

/** A catalogue title (book, chapter, section) as the book writes it, with its spacing tidied. */
export function formatBookTitle(title: string, langCode: string): string {
    return tidyTitleSpacing(normalizeBookText(title), langCode);
}
