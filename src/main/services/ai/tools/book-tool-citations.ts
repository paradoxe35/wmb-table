import { buildBookCitation, formatBookPages, formatBookSource } from '@shared/book-citation';
import type { BookLineReference, BookReferenceNote } from '@shared/books.types';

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

interface Insertion {
    offset: number;
    text: string;
}

/**
 * The line as the model reads it: "[p. 136]" where a printed page starts and "[^4]" after the
 * passage a Building Stone footnote [4] stands for, so it can cite the page or footnote.
 */
export function annotateBookLineForModel(
    plainText: string,
    reference: BookLineReference | undefined,
    languageCode: string,
): string {
    if (!reference) return plainText;
    const insertions: Insertion[] = [
        ...(reference.pageStart && reference.page
            ? [{ offset: 0, text: `[${formatBookPages(languageCode, reference.page)}] ` }]
            : []),
        ...reference.pageBreaks.map((pageBreak) => ({
            offset: pageBreak.offset,
            text: `[${formatBookPages(languageCode, pageBreak.page)}]`,
        })),
        ...reference.footnotes.map((footnote) => ({
            offset: footnote.end,
            text: `[^${footnote.n}]`,
        })),
    ];
    let text = plainText;
    for (const insertion of insertions.sort((a, b) => b.offset - a.offset)) {
        text = `${text.slice(0, insertion.offset)}${insertion.text}${text.slice(insertion.offset)}`;
    }
    return text;
}

/**
 * The citation the model should give for a line, ready to use as a link label:
 * "An Exposition of the Seven Church Ages, p. 135",
 * "Spiritual Building Stone No. 62, [4] “The Seventh Seal” (63-0324E), par. 23".
 */
export function citeBookLineForModel(
    context: BookCitationContext,
    reference: BookLineReference | undefined,
): string {
    const citation = buildBookCitation(
        context.bookId,
        context.languageCode,
        context.displayNumber,
        reference,
    );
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
