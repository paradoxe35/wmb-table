import type { BookChapterSummary, BookLineReference, BookReferenceNote } from './books.types';

/**
 * Readers cite the books from the official PDF editions, which print no paragraph numbers
 * (except the Spanish Church Ages): the Church Ages by printed page, a Building Stone by its
 * number and the footnote [n] that points to the source sermon.
 */
export type BookCitationStyle = 'page' | 'stone';

const SPIRITUAL_BUILDING_STONES_ID = 2;

export function getBookCitationStyle(bookId: number): BookCitationStyle {
    return bookId === SPIRITUAL_BUILDING_STONES_ID ? 'stone' : 'page';
}

interface EditionWords {
    page: string;
    pages: string;
    number: string;
}

/** The words each edition prints, so a citation reads like the book in hand. */
const EDITION_WORDS: Record<string, EditionWords> = {
    en: { page: 'p.', pages: 'pp.', number: 'No.' },
    fr: { page: 'p.', pages: 'pp.', number: 'n°' },
    es: { page: 'p.', pages: 'pp.', number: 'n.º' },
    pt: { page: 'p.', pages: 'pp.', number: 'n.º' },
    de: { page: 'S.', pages: 'S.', number: 'Nr.' },
};

function wordsFor(languageCode: string): EditionWords {
    return EDITION_WORDS[languageCode] ?? EDITION_WORDS.en;
}

/** "p. 135", or "pp. 135–136" across a page turn. */
export function formatBookPages(languageCode: string, first: string, last?: string): string {
    const words = wordsFor(languageCode);
    if (!last || last === first) return `${words.page} ${first}`;
    return `${words.pages} ${first}–${last}`;
}

const PRINTED_DATE = /^(\d{2})-(\d{2})-?(\d{2})([A-Z]?)$/;

/** The sermon id a Reference entry's printed date names; the French lists print some as "64-04-09". */
export function toSermonId(date: string | null): string | null {
    const match = date?.trim().match(PRINTED_DATE);
    return match ? `${match[1]}-${match[2]}${match[3]}${match[4]}` : null;
}

/** The sermon a Reference entry cites: the library's, else the one its printed date names. */
export function getNoteSermonId(note: Pick<BookReferenceNote, 'sermonId' | 'date'>): string | null {
    return note.sermonId ?? toSermonId(note.date);
}

const LETTERED_NUMBER = /^(\d+)[A-Z]$/i;

/**
 * Some editions print one number for two Stones (101 for 101A and 101B); the catalogue's
 * label keeps the letter that tells them apart, so a citation names the right one.
 */
export function withStoneLetter(printedNumber: string, label: string): string {
    return LETTERED_NUMBER.exec(label)?.[1] === printedNumber ? label : printedNumber;
}

/** The number a chapter is cited by: the edition's, else the catalogue's label. */
export function getChapterCitationNumber(
    chapter: Pick<BookChapterSummary, 'label' | 'pdf'>,
): string {
    return chapter.pdf?.displayNumber || chapter.label;
}

/** "Spiritual Building Stone No. 62", « Pierre de Construction Spirituelle n° 62 ». */
export function formatStoneNumber(
    languageCode: string,
    chapterName: string | null,
    displayNumber: string,
): string {
    const numbered = `${wordsFor(languageCode).number} ${displayNumber}`;
    return chapterName ? `${chapterName} ${numbered}` : numbered;
}

/** "Chapitre 3"; null for an unnumbered chapter such as the Introduction. */
export function formatBookChapterHeading(chapterName: string | null, label: string): string | null {
    if (!label) return null;
    return chapterName ? `${chapterName} ${label}` : label;
}

/** What a reference to part of a line cites, without the book title. */
export interface BookCitation {
    style: BookCitationStyle;
    languageCode: string;
    /** The Building Stone number. */
    displayNumber?: string;
    firstPage?: string;
    lastPage?: string;
    paragraphNumber?: string;
    footnotes: number[];
}

/** Pages and footnotes of the plain-text range [start, end) of a line; the whole line by default. */
export function buildBookCitation(
    bookId: number,
    languageCode: string,
    displayNumber: string,
    reference: BookLineReference | undefined,
    range: { start: number; end: number } = { start: 0, end: Number.MAX_SAFE_INTEGER },
): BookCitation {
    const style = getBookCitationStyle(bookId);
    const citation: BookCitation = { style, languageCode, footnotes: [] };
    if (style === 'stone' && displayNumber) citation.displayNumber = displayNumber;
    if (!reference) return citation;

    let page = reference.page;
    for (const pageBreak of reference.pageBreaks) {
        if (pageBreak.offset <= range.start) page = pageBreak.page;
    }
    const later = reference.pageBreaks.filter(
        (pageBreak) => pageBreak.offset > range.start && pageBreak.offset < range.end,
    );
    citation.firstPage = page;
    citation.lastPage = later.at(-1)?.page ?? page;
    citation.paragraphNumber = reference.paragraphNumber;
    citation.footnotes = reference.footnotes
        .filter((footnote) => footnote.end >= range.start && footnote.start <= range.end)
        .map((footnote) => footnote.n);
    return citation;
}

function formatFootnotes(footnotes: number[]): string {
    return footnotes.map((n) => `[${n}]`).join('');
}

/**
 * The short form shown next to a book line: "p. 135", "pp. 135–136", "¶ 88 (p. 21)",
 * "No. 62 · [4]". Empty when the edition gives nothing to cite.
 */
export function formatBookCitation(citation: BookCitation): string {
    if (citation.style === 'stone') {
        const parts = [
            citation.displayNumber &&
                `${wordsFor(citation.languageCode).number} ${citation.displayNumber}`,
            formatFootnotes(citation.footnotes),
        ];
        return parts.filter(Boolean).join(' · ');
    }
    const pages = citation.firstPage
        ? formatBookPages(citation.languageCode, citation.firstPage, citation.lastPage)
        : '';
    if (citation.paragraphNumber) {
        return pages ? `¶ ${citation.paragraphNumber} (${pages})` : `¶ ${citation.paragraphNumber}`;
    }
    return pages;
}

/**
 * The label a highlight or subject reference shows before its text: the paragraph number of a
 * sermon or document ("45"), the edition's citation of a book line ("p. 135", "No. 62 · [4]").
 * Null for a book line the edition gives nothing to cite by.
 */
export function formatListedParagraph(
    documentType: string,
    paragraphIndex: number,
    bookCitation: BookCitation | undefined,
): string | null {
    if (documentType !== 'book') return String(paragraphIndex);
    const cited = bookCitation ? formatBookCitation(bookCitation) : '';
    return cited || null;
}

/**
 * The source a copied or exported passage is cited by: "An Exposition of the Seven Church
 * Ages, p. 135"; "Spiritual Building Stone No. 62, [4]". Without the edition's data it falls
 * back to the title and chapter.
 */
export function formatBookSource(
    citation: BookCitation,
    names: { bookTitle: string; chapterName: string | null; chapterHeading: string },
): string {
    if (citation.style === 'stone' && citation.displayNumber) {
        const stone = formatStoneNumber(
            citation.languageCode,
            names.chapterName,
            citation.displayNumber,
        );
        const footnotes = formatFootnotes(citation.footnotes);
        return footnotes ? `${stone}, ${footnotes}` : stone;
    }
    const cited = formatBookCitation(citation);
    return cited ? `${names.bookTitle}, ${cited}` : `${names.bookTitle}, ${names.chapterHeading}`;
}

export interface BookCitationContext {
    bookId: number;
    languageCode: string;
    bookTitle: string;
    /** The catalogue's chapter name, e.g. "Spiritual Building Stone". */
    chapterName: string | null;
    /** What to cite when the edition's data is missing, e.g. "Chapter 3". */
    chapterHeading: string;
    displayNumber: string;
    notes?: BookReferenceNote[];
}

/**
 * How a book line is cited as a source, the label of a link to it:
 * "An Exposition of the Seven Church Ages, p. 135",
 * "Spiritual Building Stone No. 62, [4] “The Seventh Seal” (63-0324E), par. 23".
 */
export function formatBookLineSource(
    context: BookCitationContext,
    reference: BookLineReference | undefined,
    throughPage?: string,
): string {
    const citation = buildBookCitation(
        context.bookId,
        context.languageCode,
        context.displayNumber,
        reference,
    );
    if (throughPage && citation.firstPage) citation.lastPage = throughPage;
    const source = formatBookSource(citation, context);
    if (citation.style !== 'stone' || citation.footnotes.length === 0) return source;

    const notes = new Map((context.notes ?? []).map((note) => [note.n, note]));
    const sources = citation.footnotes.flatMap((n) => {
        const note = notes.get(n);
        return note ? [`[${n}] ${note.raw}`] : [];
    });
    if (sources.length === 0) return source;
    return `${formatBookSource({ ...citation, footnotes: [] }, context)}, ${sources.join('; ')}`;
}
