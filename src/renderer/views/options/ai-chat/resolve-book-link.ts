import {
    buildBookCitation,
    formatBookLineSource,
    getBookCitationStyle,
    type BookCitationContext,
} from '@shared/book-citation';
import type {
    BookChapterContent,
    BookChapterSummary,
    BookParagraph,
    BookReferenceNote,
    BookSummary,
} from '@shared/books.types';
import { buildBookWmbLink, type BookWmbRef } from '@shared/wmb-link';
import { formatBookChapterHeading } from '@renderer/lib/book-display';

const FALLBACK_LANGUAGE = 'en';
const MIN_MATCHED_TITLE_LENGTH = 4;

export interface BookCatalogue {
    getBooks(libraryLanguage: string | null): Promise<BookSummary[]>;
    getChapters(bookId: number, languageCode: string): Promise<BookChapterSummary[]>;
    getChapterContent(
        bookId: number,
        languageCode: string,
        chapter: number,
    ): Promise<BookChapterContent | null>;
}

/**
 * `unresolved`: the catalogue has no such book or chapter. `unverified`: the catalogue could
 * not be read, so the link is left as the model wrote it.
 */
export type ResolvedBookLink =
    | { status: 'resolved'; href: string; label: string }
    | { status: 'unresolved' }
    | { status: 'unverified' };

interface CitedPages {
    first: string;
    last: string;
}

function normalizeForMatch(text: string): string {
    return text
        .normalize('NFD')
        .replace(/\p{M}/gu, '')
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, ' ')
        .trim();
}

/** The pages a label cites: "p. 235" or "pp. 89-90", "S. 12–13" in German. */
export function parseCitedPages(label: string): CitedPages | null {
    const match = /(?:^|[\s,(])(?:pp?|S)\.\s*(\d+)(?:\s*[-–—]\s*(\d+))?/u.exec(label);
    if (!match) return null;
    return { first: match[1], last: match[2] ?? match[1] };
}

/** The Building Stone number a label cites: "No. 62", "n° 62", "n.º 62", "Nr. 62". */
function parseCitedStoneNumber(label: string): string | null {
    return /(?:No\.|n°|n\.º|Nr\.)\s*(\d+)/iu.exec(label)?.[1] ?? null;
}

function chapterByTitle<T extends Pick<BookChapterSummary, 'chapter' | 'title'>>(
    chapters: readonly T[],
    label: string,
): T | undefined {
    const normalizedLabel = ` ${normalizeForMatch(label)} `;
    return chapters
        .filter((chapter) => normalizeForMatch(chapter.title).length >= MIN_MATCHED_TITLE_LENGTH)
        .filter((chapter) => normalizedLabel.includes(` ${normalizeForMatch(chapter.title)} `))
        .sort((a, b) => b.title.length - a.title.length)[0];
}

async function chapterNamedInLabel(
    book: BookSummary,
    chapters: BookChapterSummary[],
    label: string,
    catalogue: BookCatalogue,
): Promise<BookChapterSummary | undefined> {
    if (getBookCitationStyle(book.bookId) === 'stone') {
        const stone = parseCitedStoneNumber(label);
        return stone
            ? chapters.find((chapter) => (chapter.pdf?.displayNumber || chapter.label) === stone)
            : undefined;
    }
    const named = chapterByTitle(chapters, label);
    if (named || book.languageCode === FALLBACK_LANGUAGE) return named;
    // The Church Ages chapters are numbered alike in every edition, so an English title names one.
    const english = chapterByTitle(
        await catalogue.getChapters(book.bookId, FALLBACK_LANGUAGE),
        label,
    );
    return english && chapters.find((chapter) => chapter.chapter === english.chapter);
}

function pageNumber(page: string | undefined): number {
    return page ? Number.parseInt(page, 10) : Number.NaN;
}

function isWithinChapter(chapter: BookChapterSummary, page: string): boolean {
    const start = pageNumber(chapter.pdf?.startPage ?? undefined);
    const end = pageNumber(chapter.pdf?.endPage ?? undefined);
    const value = pageNumber(page);
    return Number.isFinite(start) && Number.isFinite(end) && value >= start && value <= end;
}

function lineOnPage(paragraphs: BookParagraph[], page: string): BookParagraph | undefined {
    return paragraphs.find(
        (paragraph) =>
            paragraph.reference?.page === page ||
            paragraph.reference?.pageBreaks.some((pageBreak) => pageBreak.page === page),
    );
}

function citationContext(
    book: BookSummary,
    chapter: BookChapterSummary,
    notes: BookReferenceNote[] = [],
): BookCitationContext {
    return {
        bookId: book.bookId,
        languageCode: book.languageCode,
        bookTitle: book.title,
        chapterName: book.chapterName,
        chapterHeading: formatBookChapterHeading(book.chapterName, chapter.label) ?? chapter.title,
        displayNumber: chapter.pdf?.displayNumber || chapter.label,
        notes,
    };
}

/** The last page of a range the model cited from this line, when it starts on the line's page. */
function citedThroughPage(
    book: BookSummary,
    chapter: BookChapterSummary,
    line: BookParagraph,
    cited: CitedPages | null,
): string | undefined {
    if (!cited || getBookCitationStyle(book.bookId) !== 'page') return undefined;
    const own = buildBookCitation(book.bookId, book.languageCode, '', line.reference);
    const reachesFurther = pageNumber(cited.last) > pageNumber(own.lastPage);
    if (cited.first !== own.firstPage || !reachesFurther) return undefined;
    return isWithinChapter(chapter, cited.last) ? cited.last : undefined;
}

async function findBook(
    catalogue: BookCatalogue,
    bookId: number,
    languageCode: string | null,
): Promise<BookSummary | undefined> {
    return (await catalogue.getBooks(languageCode)).find((book) => book.bookId === bookId);
}

/**
 * Checks a book link the model wrote against the catalogue and repairs what it can: the
 * language falls back like the library does, an unknown chapter is found from the chapter
 * title or Stone number in the label, an unknown line from the cited page. The label is
 * always rebuilt from the passage the link opens, the way the app cites it.
 */
export async function resolveBookLink(
    ref: BookWmbRef,
    modelLabel: string,
    libraryLanguage: string | null,
    catalogue: BookCatalogue,
): Promise<ResolvedBookLink> {
    try {
        const inLinkLanguage = await findBook(catalogue, ref.bookId, ref.languageCode);
        const linkLanguageHolds = inLinkLanguage?.languageCode === ref.languageCode;
        const book = linkLanguageHolds
            ? inLinkLanguage
            : await findBook(catalogue, ref.bookId, libraryLanguage);
        if (!book) return { status: 'unresolved' };

        const chapters = await catalogue.getChapters(book.bookId, book.languageCode);
        const linked = chapters.find((chapter) => chapter.chapter === ref.chapter);
        const keepsLinkedChapter =
            linked && (linkLanguageHolds || getBookCitationStyle(book.bookId) === 'page');
        const chapter = keepsLinkedChapter
            ? linked
            : await chapterNamedInLabel(book, chapters, modelLabel, catalogue);
        if (!chapter) return { status: 'unresolved' };

        const lineKeyHolds = linkLanguageHolds && chapter === linked;
        const target: BookWmbRef = {
            type: 'book',
            bookId: book.bookId,
            languageCode: book.languageCode,
            chapter: chapter.chapter,
        };

        if (!book.pack.installed) {
            const line = lineKeyHolds ? ref.line : undefined;
            return {
                status: 'resolved',
                href: buildBookWmbLink({ ...target, ...(line != null && { line }) }),
                label: formatBookLineSource(citationContext(book, chapter), undefined),
            };
        }

        const content = await catalogue.getChapterContent(
            book.bookId,
            book.languageCode,
            chapter.chapter,
        );
        const paragraphs = content?.paragraphs ?? [];
        const cited = parseCitedPages(modelLabel);
        const linkedLine = lineKeyHolds
            ? paragraphs.find((paragraph) => paragraph.lineIndex === ref.line)
            : undefined;
        const line =
            linkedLine ??
            (cited && isWithinChapter(chapter, cited.first)
                ? lineOnPage(paragraphs, cited.first)
                : undefined);
        const context = citationContext(book, chapter, content?.references?.notes);

        return {
            status: 'resolved',
            href: buildBookWmbLink(line ? { ...target, line: line.lineIndex } : target),
            label: formatBookLineSource(
                context,
                line?.reference,
                line && citedThroughPage(book, chapter, line, cited),
            ),
        };
    } catch {
        return { status: 'unverified' };
    }
}
