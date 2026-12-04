import type { BookReferenceNote } from '@shared/books.types';
import { getNoteSermonId } from '@shared/book-citation';
import type { BookDocumentParagraph } from './book-display';
import type { SermonListItem } from '@shared/types';
import {
    findParagraphPlace,
    getLibraryNumbering,
    namesChurchAgesBook,
    PARAGRAPH_TOKEN,
    type LibraryNumbering,
    type ParagraphPlace,
} from './book-paragraph-places';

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
        const citation =
            byFootnote.get(note.n) ??
            bySermonCitation ??
            (sermonId ? undefined : findCitationCompleting(note, bySermon.values()));
        return [
            citation
                ? { ...note, citation: { title: citation.title, sermonId: citation.sermonId } }
                : note,
        ];
    });
}

function normalizeTitle(title: string): string {
    return title
        .normalize('NFD')
        .replace(/\p{M}/gu, '')
        .replace(/[^\p{L}\p{N}]+/gu, ' ')
        .trim()
        .toLowerCase();
}

/** "11-11-" fits 62-1111 printed day first ("11-11-62") or as its code. */
function fitsPrintedDate(sermonId: string, raw: string): boolean {
    const open = raw.search(/[(（]/);
    const digits = open < 0 ? '' : /^[^,)）]*/.exec(raw.slice(open + 1))![0].replace(/\D/g, '');
    const date = /^(\d{2})-(\d{2})(\d{2})/.exec(sermonId);
    if (!date) return false;
    const [, year, month, day] = date;
    return [`${day}${month}${year}`, `${year}${month}${day}`].some((form) =>
        form.startsWith(digits),
    );
}

/** For an entry cut short before its date: the one sermon the chapter cites by its title and that date. */
function findCitationCompleting(
    note: BookReferenceNote,
    citations: Iterable<NoteCitation>,
): NoteCitation | undefined {
    if (!isTruncatedReference(note.raw)) return undefined;
    const title = normalizeTitle(getNoteTitle(note));
    const matching = [...citations].filter(
        (citation) =>
            normalizeTitle(citation.title) === title &&
            fitsPrintedDate(citation.sermonId, note.raw),
    );
    return matching.length === 1 ? matching[0] : undefined;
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

const UNKNOWN_SERMON: NoteCitation = { title: '', sermonId: '' };

/** An entry cut short that nothing completes: its broken date goes and its title is closed. */
export function closeReference(raw: string): string {
    let text = raw.trim().replace(/\s*-$/, '').replace(DANGLING_PLACE, '');
    const { open } = unmatchedParentheses(text);
    if (open >= 0) {
        text = PARTIAL_DATE.test(text.slice(open + 1).trim())
            ? text.slice(0, open).trimEnd()
            : `${text})`;
    }
    return completeTitle(text, UNKNOWN_SERMON);
}

const PRINTED_PLACE = /,\s*([^,()（）]*\d[^()（）]*)$/;
/** ", S. 172 (engl.)", ", Livre des Sceaux pg. 453-470 (Anglais)". */
const PLACE_BEFORE_NOTE = /,\s*([^,()（）]*\d.*)$/;
/** What is left of the date some locations start with: "E), par. 64-70", "m, par. 53", ". Par. 64". */
const DATE_TAIL = /^(?:[^()（）]*[)）])?(?:\p{L}?,|[.;])?\s*/u;

/** pg., p., pp., pág., página, page, Seite, (engl.) S., стр., pahina, tsamba before a number. */
const PAGE_TOKEN =
    /(?<![\p{L}\p{N}])(?:engl\.\s*)?(?:pgs?\.?|pp?\.|p[áa]g\.|páginas?|pages?|seiten?|S\.|стр\.|pahina|tsamba)\s*(?=\d)/iu;

/**
 * The place an entry prints after its title: after its date, else from its first paragraph or
 * page word or the comma before it, whichever comes first.
 */
function findPrintedPlace(raw: string): string | undefined {
    const rest = raw.slice(titleEnd(raw));
    const afterDate = rest.replace(/^[^)）]*[)）]+/, '');
    if (afterDate !== rest && /\d/.test(afterDate)) return afterDate.replace(DATE_TAIL, '');
    const starts = [rest.search(PARAGRAPH_TOKEN), rest.search(PAGE_TOKEN)];
    for (const afterComma of [PRINTED_PLACE.exec(rest), PLACE_BEFORE_NOTE.exec(rest)]) {
        if (afterComma) starts.push(afterComma.index + afterComma[0].indexOf(afterComma[1]));
    }
    const start = Math.min(...starts.filter((index) => index >= 0));
    return Number.isFinite(start) ? rest.slice(start).trim() : undefined;
}

/** Another quoted title after the place: a second source, or the edition's footer glued on. */
const ANOTHER_SOURCE = /[“„«"]/;

/** The place before any other quoted title in it. */
function ownPlace(printed: string): string {
    return printed.split(ANOTHER_SOURCE)[0];
}

/**
 * The place an entry prints, or null when it has none of its own: `“Third Exodus”, pg. 33 /
 * “God’s Power To Transform”, par. 177` names its paragraphs for the second source only.
 */
function getPrintedLocator(note: Pick<BookReferenceNote, 'location' | 'raw'>): string | null {
    const printed = (
        note.location?.trim().replace(DATE_TAIL, '') || findPrintedPlace(note.raw)
    )?.replace(/[\s-]+$/, '');
    if (!printed || !/\d/.test(printed)) return null;
    const own = ownPlace(printed);
    const namesAnotherSource = !PARAGRAPH_TOKEN.test(own) && PARAGRAPH_TOKEN.test(printed);
    return namesAnotherSource ? null : printed;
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

/** Where an entry points in the library's sermon, when it names a paragraph there. */
export function getNoteParagraphPlace(
    note: Pick<BookReferenceNote, 'location' | 'raw'>,
    numbering: LibraryNumbering | null,
): ParagraphPlace | null {
    const printed = getPrintedLocator(note);
    if (!printed) return null;
    const rest = note.raw.slice(titleEnd(note.raw));
    const paragraphWord = rest.search(PARAGRAPH_TOKEN);
    if (paragraphWord >= 0 && namesChurchAgesBook(rest.slice(0, paragraphWord))) return null;
    return findParagraphPlace(ownPlace(printed), numbering);
}

/** "65-0725" names 65-0725M as well; "65-0725E" does not. */
const sameSermon = (a: string, b: string) =>
    a === b || ((a.length === 7 || b.length === 7) && a.slice(0, 7) === b.slice(0, 7));

/**
 * The place an entry names in the sermon a citation opens, numbered like the translation it
 * opens in: what the label shows and where the click lands. None when the entry dates another
 * sermon. A sermon not in the library opens nothing, so its place is only shown.
 */
export function findPlaceInSermon(
    note: Pick<BookReferenceNote, 'location' | 'raw' | 'sermonId' | 'date'> | undefined,
    sermon: Pick<SermonListItem, 'sermonId' | 'languageCode' | 'translationId'> | undefined,
): ParagraphPlace | null {
    if (!note) return null;
    const noteSermonId = getNoteSermonId(note);
    if (sermon && noteSermonId && !sameSermon(noteSermonId, sermon.sermonId)) return null;
    return getNoteParagraphPlace(note, getLibraryNumbering(sermon));
}

function withoutPlace(entry: string, place: string | null): string {
    const at = place ? entry.lastIndexOf(place) : -1;
    if (at < titleEnd(entry) || at < 0) return entry;
    const after = entry.slice(at + place!.length);
    if (!/^[\s.)）]*$/.test(after)) return entry;
    const before = entry.slice(0, at).replace(/[\s,.;:，-]+$/u, '');
    const closing = after.replace(/[^)）]/g, '');
    return /[(（]$/.test(before)
        ? before.slice(0, -1).replace(/[\s,]+$/, '') + closing.slice(1)
        : before + closing;
}

const MAGAZINE_NUMBER = /\s*[(（]\s*Vol\.?\s*\d[^()（）]*[)）]/giu;

/** A magazine number printed where the date goes, "(Vol.2 No.17)", is no place in the sermon either. */
function withoutMagazineNumber(entry: string): string {
    const cut = titleEnd(entry);
    const rest = entry
        .slice(cut)
        .replace(MAGAZINE_NUMBER, (group) => (/\d{2}-\d{4}/.test(group) ? group : ''));
    return entry.slice(0, cut) + rest;
}

const DAY_FIRST_DATE = /([(（]\s*)(\d{2})([-.])(\d{2})\3(\d{2})(?:\s?(\p{L}))?(?=\s*[)）,])/u;
/** The Russian lists mark the part of day in Cyrillic: утро, день, вечер. */
const PART_OF_DAY: Record<string, string> = { у: 'M', д: 'A', в: 'E' };

function partOfDay(letter: string | undefined): string {
    if (!letter) return '';
    return /[A-Z]/i.test(letter) ? letter.toUpperCase() : (PART_OF_DAY[letter.toLowerCase()] ?? '');
}

const CODE_WITH_PART_OF_DAY = /([(（]\s*\d{2}-\d{4})(\p{L})(?=\s*[)）,])/u;

/** "(63-0412в)" reads "(63-0412E)"; a letter that names no part of day goes. */
function withLatinPartOfDay(entry: string): string {
    return entry.replace(CODE_WITH_PART_OF_DAY, (_, code, letter) => code + partOfDay(letter));
}

/** "(25-09-57)" reads "(57-0925)" like the other entries, when it is the date of the entry's sermon. */
function withSermonCode(entry: string, sermonId: string | null): string {
    if (!sermonId) return entry;
    return entry.replace(DAY_FIRST_DATE, (printed, open, day, _, month, year, letter) => {
        const code = `${year}-${month}${day}`;
        const date = new Date(Date.UTC(1900 + +year, +month - 1, +day));
        const isDate = date.getUTCMonth() === +month - 1 && date.getUTCDate() === +day;
        return isDate && sermonId.startsWith(code) ? `${open}${code}${partOfDay(letter)}` : printed;
    });
}

/**
 * A printed entry as the Reference list shows it: its quoted title as printed, its date as a
 * sermon code, and of its place only the paragraphs the library's sermon numbers the same way.
 */
export function formatPrintedReference(
    entry: string,
    note: Pick<BookReferenceNote, 'location' | 'raw'>,
    place: ParagraphPlace | null,
    sermonId: string | null,
): string {
    const printed = getPrintedLocator(note);
    const text = withLatinPartOfDay(
        withSermonCode(withoutMagazineNumber(withoutPlace(entry, printed)), sermonId),
    );
    return place ? `${text}, ${place.label}` : text;
}
