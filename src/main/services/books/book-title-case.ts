const LETTER_RUN = /[\p{L}\p{M}]+/gu;
const ROMAN_NUMERAL = /^(?=[IVX])X{0,3}(IX|IV|V?I{0,3})$/;
const SCRIPTURE_ONLY = /^\s*\^[^^]*\^\s*$/;
const UPPERCASE = /\p{Lu}/u;
const LOWERCASE = /\p{Ll}/u;
const DIGIT = /\d/;
const APOSTROPHES = new Set(["'", '’']);
const ELISION_PREFIXES = new Set(['qu', 'jusqu', 'lorsqu', 'puisqu', 'quelqu', 'presqu']);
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

function caseLetterRun(text: string, run: LetterRun, previous: LetterRun | null): string {
    const { word, offset } = run;
    if (offset > 0 && DIGIT.test(text.charAt(offset - 1))) return word;
    if (ROMAN_NUMERAL.test(word) || isMixedCase(word)) return word;

    const apostrophePrefix = getApostrophePrefix(text, run, previous);
    if (apostrophePrefix === null) return capitalise(word);

    const startsNewWord =
        isElisionPrefix(apostrophePrefix) && !CONTRACTION_SUFFIXES.has(word.toLocaleLowerCase());
    return startsNewWord ? capitalise(word) : word.toLocaleLowerCase();
}

/**
 * Capitalises every word, as the library's sermon titles do ("Exposé Des Sept Âges De L’Église").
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
