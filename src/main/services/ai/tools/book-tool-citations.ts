import { formatBookPages } from '@shared/book-citation';
import type { BookLineReference } from '@shared/books.types';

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
