import { buildBookCitation, type BookCitation } from '@shared/book-citation';
import type { BookDocumentIdentity } from '@shared/types';
import type { ChapterPdfReferences } from './book-pdf-layer.service';
import { getChapterPdfReferences } from './books.service';

export interface BookLineLocation {
    identity: BookDocumentIdentity;
    lineIndex: number;
    /** The cited part of the line, in plain-text offsets; the whole line by default. */
    range?: { start: number; end: number };
}

function chapterKey({ bookLanguageCode, bookId, bookChapter }: BookDocumentIdentity): string {
    return `${bookLanguageCode}:${bookId}:${bookChapter}`;
}

async function readChapters(
    identities: BookDocumentIdentity[],
): Promise<Map<string, ChapterPdfReferences | null>> {
    const chapters = new Map<string, ChapterPdfReferences | null>();
    for (const identity of identities) {
        const key = chapterKey(identity);
        if (chapters.has(key)) continue;
        try {
            chapters.set(
                key,
                await getChapterPdfReferences(
                    identity.bookId,
                    identity.bookLanguageCode,
                    identity.bookChapter,
                ),
            );
        } catch {
            chapters.set(key, null);
        }
    }
    return chapters;
}

/**
 * Adds what each book line is cited by in the PDF edition (page, Stone number, footnotes) to a
 * list such as highlights or subject references, reading each chapter once. Lines whose pack
 * has no usable layer get nothing.
 */
export async function withBookCitations<T extends { bookCitation?: BookCitation }>(
    items: readonly T[],
    locate: (item: T) => BookLineLocation | null,
): Promise<T[]> {
    const locations = items.map(locate);
    const chapters = await readChapters(
        locations.flatMap((location) => (location ? [location.identity] : [])),
    );
    return items.map((item, index) => {
        const location = locations[index];
        const chapter = location && chapters.get(chapterKey(location.identity));
        if (!location || !chapter) return item;
        const { identity, lineIndex, range } = location;
        const bookCitation = buildBookCitation(
            identity.bookId,
            identity.bookLanguageCode,
            chapter.chapter.displayNumber,
            chapter.lines.get(lineIndex),
            range,
        );
        return { ...item, bookCitation };
    });
}
