import type { BookReferenceNote } from '@shared/books.types';
import { getNoteSermonId } from '@shared/book-citation';
import type { BookDocumentParagraph } from './book-display';

type NoteCitation = { title: string; sermonId: string };

export type CitedReferenceNote = BookReferenceNote & {
    /** The sermon citation of the text the entry stands for: its footnote's, else one naming its sermon. */
    citation?: NoteCitation;
};

type ChapterParagraph = Pick<BookDocumentParagraph, 'segments' | 'book'>;

function citationsOf(paragraph: Pick<BookDocumentParagraph, 'segments'>) {
    let start = 0;
    return paragraph.segments.flatMap((segment) => {
        const range = { start, end: start + segment.text.length };
        start = range.end;
        return segment.type === 'citation'
            ? [{ ...range, title: segment.title, sermonId: segment.sermonId }]
            : [];
    });
}

/**
 * The Reference list entries the chapter cites: those a footnote mark points to, and those
 * naming a sermon the text cites. A chapter the layer placed no footnote in keeps them all.
 */
export function selectCitedReferenceNotes(
    paragraphs: readonly ChapterParagraph[],
    notes: readonly BookReferenceNote[],
): CitedReferenceNote[] {
    const byFootnote = new Map<number, NoteCitation | undefined>();
    const bySermon = new Map<string, NoteCitation>();
    for (const paragraph of paragraphs) {
        const citations = citationsOf(paragraph);
        for (const citation of citations) bySermon.set(citation.sermonId, citation);
        for (const footnote of paragraph.book.reference?.footnotes ?? []) {
            const citation = citations.find(
                (candidate) => candidate.start === footnote.start && candidate.end === footnote.end,
            );
            if (!byFootnote.get(footnote.n)) byFootnote.set(footnote.n, citation);
        }
    }
    const keepsAll = byFootnote.size === 0;
    return notes.flatMap((note) => {
        const sermonId = getNoteSermonId(note);
        const bySermonCitation = sermonId ? bySermon.get(sermonId) : undefined;
        if (!keepsAll && !byFootnote.has(note.n) && !bySermonCitation) return [];
        const citation = byFootnote.get(note.n) ?? bySermonCitation;
        return [
            citation
                ? { ...note, citation: { title: citation.title, sermonId: citation.sermonId } }
                : note,
        ];
    });
}

/** The one Reference entry naming `sermonId`; none when several do, as their places differ. */
export function findSoleNoteFor(
    notes: Iterable<BookReferenceNote>,
    sermonId: string,
): BookReferenceNote | undefined {
    const matching = [...notes].filter((note) => getNoteSermonId(note) === sermonId);
    return matching.length === 1 ? matching[0] : undefined;
}

const QUOTES = new Set(['„', '“', '”', '"', '«', '»', '‚', '‘', '’']);
const CLOSING_QUOTE_FOR: Record<string, string> = {
    '„': '“',
    '“': '”',
    '"': '"',
    '«': '»',
    '‚': '‘',
    '‘': '’',
};
const OPENING_QUOTE_FOR: Record<string, string> = {
    '”': '“',
    '“': '„',
    '"': '"',
    '»': '«',
    '’': '‘',
};
const LETTER = /\p{L}/u;
const OPENING_PARENTHESES = new Set(['(', '（']);
const CLOSING_PARENTHESES = new Set([')', '）']);
/** What is left of a printed date: "11-11-", "63-0112", "24.03.63в", or nothing. */
const PARTIAL_DATE = /^[\d\s.\-–]*\p{L}?$/u;
/** A place cut before its number: ", par. E-". */
const DANGLING_PLACE =
    /,?\s+(?<![\p{L}\p{N}])(?:pars?|pár|párr|пар|absch|pgs?|p|pág)\.?\s*\p{L}?\s*-?$/iu;

interface QuoteMark {
    start: number;
    end: number;
}

/**
 * The quote marks of a printed entry: a doubled mark ("‘‘…’’") counts as one, and an apostrophe
 * inside a word ("L’Influence") as none.
 */
function quoteMarks(text: string): QuoteMark[] {
    const marks: QuoteMark[] = [];
    for (let index = 0; index < text.length; index++) {
        if (!QUOTES.has(text[index])) continue;
        const inWord =
            (text[index] === '’' || text[index] === '‘') &&
            LETTER.test(text[index - 1] ?? '') &&
            LETTER.test(text[index + 1] ?? '');
        if (inWord) continue;
        const previous = marks.at(-1);
        if (previous?.end === index) previous.end = index + 1;
        else marks.push({ start: index, end: index + 1 });
    }
    return marks;
}

/** A lone mark before any letter opens the title (whatever its glyph: ”O Véu…); after one, it closes it. */
function isOpeningMark(text: string, mark: QuoteMark): boolean {
    return !LETTER.test(text.slice(0, mark.start));
}

/** Where the quoted title of an entry ends: after its closing quote, or 0 when it has none. */
function titleEnd(text: string): number {
    const marks = quoteMarks(text);
    if (marks.length >= 2) return marks[1].end;
    if (marks.length === 1 && !isOpeningMark(text, marks[0])) return marks[0].end;
    return 0;
}

function findLoneQuote(text: string): QuoteMark | undefined {
    const marks = quoteMarks(text);
    return marks.length === 1 ? marks[0] : undefined;
}

/** The unclosed "(" and the ")" that closes none, in a printed entry. */
function unmatchedParentheses(text: string): { open: number; close: number } {
    const open: number[] = [];
    let close = -1;
    for (let index = 0; index < text.length; index++) {
        if (OPENING_PARENTHESES.has(text[index])) open.push(index);
        else if (CLOSING_PARENTHESES.has(text[index]) && open.pop() === undefined && close < 0) {
            close = index;
        }
    }
    return { open: open.at(-1) ?? -1, close };
}

/**
 * A printed entry cut short in the data, such as `"Dédicace" (11-11-`: it ends on "-" or "(",
 * a parenthesis is left open or closes none, or a quote mark has no partner, whatever its style.
 */
export function isTruncatedReference(raw: string): boolean {
    const text = raw.trim();
    const parentheses = unmatchedParentheses(text);
    return (
        /[-(（]$/.test(text) ||
        parentheses.open >= 0 ||
        parentheses.close >= 0 ||
        findLoneQuote(text) !== undefined
    );
}

function completeTitle(text: string, sermon: NoteCitation): string {
    const lone = findLoneQuote(text);
    if (!lone) return text;
    if (!isOpeningMark(text, lone)) {
        const firstLetter = text.search(LETTER);
        const at = firstLetter >= 0 && firstLetter < lone.start ? firstLetter : 0;
        const opening = OPENING_QUOTE_FOR[text[lone.start]] ?? '“';
        return `${text.slice(0, at)}${opening}${text.slice(at)}`;
    }
    const parenthesis = text.slice(lone.end).search(/[(（]/);
    const place = PRINTED_PLACE.exec(text.slice(lone.end));
    const end =
        parenthesis >= 0 ? lone.end + parenthesis : place ? lone.end + place.index : text.length;
    const segment = text.slice(lone.end, end);
    const leading = /^\s*/.exec(segment)![0];
    const printed = segment.trim().replace(/[\s,-]+$/, '');
    const full = sermon.title.trim();
    const title = printed && full.toLowerCase().startsWith(printed.toLowerCase()) ? full : printed;
    const opening = text.slice(lone.start, lone.end);
    const closing = [...opening].map((mark) => CLOSING_QUOTE_FOR[mark] ?? mark).join('');
    const rest = end < text.length ? `${parenthesis >= 0 ? ' ' : ''}${text.slice(end)}` : '';
    return `${text.slice(0, lone.end)}${leading}${title}${leading ? ' ' : ''}${closing}${rest}`;
}

function completeParentheses(text: string, sermon: NoteCitation): string {
    const { open, close } = unmatchedParentheses(text);
    if (close >= 0 && open < 0) {
        const code = /\S+$/.exec(text.slice(0, close));
        if (code?.[0].startsWith('(')) return text.slice(0, close) + text.slice(close + 1);
        return code && /\d/.test(code[0])
            ? `${text.slice(0, code.index)}(${text.slice(code.index)}`
            : text;
    }
    if (open < 0) {
        if (/[(（]/.test(text)) return text;
        const cut = titleEnd(text) || text.length;
        const rest = text.slice(cut);
        const gap = rest && !/^[\s,.;]/.test(rest) ? ' ' : '';
        return `${text.slice(0, cut)} (${sermon.sermonId})${gap}${rest}`;
    }
    const inside = text.slice(open + 1);
    const comma = inside.indexOf(',');
    const before = (comma >= 0 ? inside.slice(0, comma) : inside).trim();
    if (!PARTIAL_DATE.test(before)) return `${text.trimEnd()})`;
    const after = comma >= 0 ? inside.slice(comma) : '';
    return `${text.slice(0, open).trimEnd()} (${sermon.sermonId})${after}`;
}

/**
 * Completes an entry cut short in the data from its sermon and keeps all that is printed:
 * `“L’Influence” (63-0112, par. E-14` reads `“L’Influence” (63-0112), par. E-14`, and a title
 * cut short (`“Acts Of The`) the sermon's title starts with is written whole.
 */
export function repairReference(raw: string, sermon: NoteCitation): string {
    let text = raw.trim().replace(/\s*-$/, '').replace(DANGLING_PLACE, '');
    text = completeTitle(text, sermon);
    if (quoteMarks(text).length === 0 && /^[(（]|^$/.test(text)) {
        text = `“${sermon.title.trim()}” ${text}`.trim();
    }
    return completeParentheses(text, sermon);
}

const PRINTED_PLACE = /,\s*([^,()（）]*\d[^()（）]*)$/;

function getPrintedLocator(note: Pick<BookReferenceNote, 'location' | 'raw'>): string | null {
    const printed =
        note.location?.trim() ||
        PRINTED_PLACE.exec(note.raw.slice(titleEnd(note.raw)))?.[1].trim() ||
        null;
    return printed && /\d/.test(printed) ? printed : null;
}

/** The sermon title an entry names: the data's, else the one in its quotes, else the entry before its date. */
export function getNoteTitle(note: Pick<BookReferenceNote, 'title' | 'raw'>): string {
    if (note.title?.trim()) return note.title.trim();
    const [open, close] = quoteMarks(note.raw);
    if (close) return note.raw.slice(open.end, close.start).trim();
    const beforeDate = note.raw
        .replace(/\s*[(（].*$/, '')
        .replace(PRINTED_PLACE, '')
        .trim();
    return beforeDate.replace(/^["“„«‚‘’]\s*|["”»’]$/g, '').trim() || note.raw;
}

const NOT_IN_WORD = String.raw`(?<![\p{L}\p{N}])`;
const NUMBER_AHEAD = String.raw`(?=(?:\p{L} ?-? ?)?\d)`;
/** par. (fr, en, es, pt, it, ro…), pár./párr./párrafos (es), parágrafo(s) (pt), пар./п./п.п. (ru), Absch./Abschn. (de), ndime (nya). */
/** The word ends there: a dot, a colon, a space or the number itself follows, never more letters. */
const WORD_END = String.raw`(?:[.:][:\s]*|\s+|(?=\d))`;
const PARAGRAPH_TOKEN = new RegExp(
    `${NOT_IN_WORD}(?:pars?|párr?|párrafos?|parágrafos?|пар|absch|abschn|ndime|п\\.\\s?п|п)${WORD_END}${NUMBER_AHEAD}`,
    'giu',
);
const PAGE_TOKENS = String.raw`pgs?\.?|p\.|pág\.|pag\.|páginas?|стр\.|pahina|tsamba`;
const PAGE_WORDS: Record<string, [string, string]> = {
    fr: ['page', 'pages'],
    en: ['page', 'pages'],
    es: ['página', 'páginas'],
    pt: ['página', 'páginas'],
    de: ['Seite', 'Seiten'],
};

function pageToken(languageCode: string): RegExp {
    const tokens = languageCode === 'de' ? `${PAGE_TOKENS}|S\\.` : PAGE_TOKENS;
    return new RegExp(`${NOT_IN_WORD}(${tokens})\\s*(?=\\d)`, 'giu');
}

/**
 * Paragraph places read `§ E-23` in every language; page places use the book language's word
 * ("page 44", "página 44", "Seite 44") and stay as printed where the app knows none.
 */
export function formatLocators(text: string, languageCode: string): string {
    const pageWords = PAGE_WORDS[languageCode];
    const withParagraphs = text.replace(PARAGRAPH_TOKEN, '§ ');
    if (!pageWords) return withParagraphs;
    return withParagraphs.replace(pageToken(languageCode), (token: string) => {
        const plural = /^(pgs|páginas)/i.test(token);
        return `${pageWords[plural ? 1 : 0]} `;
    });
}

/** Where an entry points in its sermon, written like `formatLocators`. */
export function formatNoteLocator(
    note: Pick<BookReferenceNote, 'location' | 'raw'>,
    languageCode: string,
): string | null {
    const printed = getPrintedLocator(note);
    return printed && formatLocators(printed, languageCode);
}

/** A printed entry with its places written like the inline citations; its quoted title stays as printed. */
export function formatPrintedReference(entry: string, languageCode: string): string {
    const cut = titleEnd(entry);
    return entry.slice(0, cut) + formatLocators(entry.slice(cut), languageCode);
}
