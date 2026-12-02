import {
    buildBookCitation,
    formatBookChapterHeading,
    formatBookLineSource,
    getBookCitationStyle,
    type BookCitationContext,
} from './book-citation';
import type {
    BookChapterContent,
    BookChapterSummary,
    BookParagraph,
    BookReferenceNote,
    BookSummary,
} from './books.types';
import { buildBookWmbLink, type BookWmbRef } from './wmb-link';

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

/** Why a link cannot be placed: no such book, no chapter found, or a page with no chapter. */
export type UnresolvedBookLinkReason = 'book' | 'chapter' | 'page-only';

/**
 * `unresolved`: the catalogue has no such book or chapter. `unverified`: the catalogue could
 * not be read, so the link is left as the model wrote it.
 */
export type ResolvedBookLink =
    | { status: 'resolved'; href: string; label: string }
    | { status: 'unresolved'; reason: UnresolvedBookLinkReason }
    | { status: 'unverified' };

interface CitedPages {
    first: string;
    last: string;
}

interface Edition {
    book: BookSummary;
    chapters: BookChapterSummary[];
}

/** Where a link lands; `lineKeyHolds` when the link's line key belongs to that chapter. */
interface PlacedChapter {
    book: BookSummary;
    chapter: BookChapterSummary;
    lineKeyHolds: boolean;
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

/** The paragraph number a label cites, as the Spanish Church Ages prints it: "¶ 88". */
function parseCitedParagraph(label: string): string | null {
    return /¶\s*(\d+)/u.exec(label)?.[1] ?? null;
}

/** The Building Stone number a label cites: "No. 62", "n° 62", "n.º 62", "Nr. 62". */
function parseCitedStoneNumber(label: string): string | null {
    return /(?:No\.|n°|n\.º|Nr\.)\s*(\d+)/iu.exec(label)?.[1] ?? null;
}

function stoneNumber(chapter: BookChapterSummary): string {
    return chapter.pdf?.displayNumber || chapter.label;
}

function chapterByTitle(
    chapters: readonly BookChapterSummary[],
    label: string,
): BookChapterSummary | undefined {
    const normalizedLabel = ` ${normalizeForMatch(label)} `;
    return chapters
        .filter((chapter) => normalizeForMatch(chapter.title).length >= MIN_MATCHED_TITLE_LENGTH)
        .filter((chapter) => normalizedLabel.includes(` ${normalizeForMatch(chapter.title)} `))
        .sort((a, b) => b.title.length - a.title.length)[0];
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

/** The line a label cites in its own edition: by ¶ number where printed, else by page. */
function lineCitedBy(
    label: string,
    chapter: BookChapterSummary,
    paragraphs: BookParagraph[],
): BookParagraph | undefined {
    const paragraphNumber = parseCitedParagraph(label);
    const numbered =
        paragraphNumber &&
        paragraphs.find((paragraph) => paragraph.reference?.paragraphNumber === paragraphNumber);
    if (numbered) return numbered;
    const cited = parseCitedPages(label);
    return cited && isWithinChapter(chapter, cited.first)
        ? lineOnPage(paragraphs, cited.first)
        : undefined;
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
        displayNumber: stoneNumber(chapter),
        notes,
    };
}

/** The last page of a range the model cited from this line, when it starts on the line's page. */
function citedThroughPage(
    book: BookSummary,
    chapter: BookChapterSummary,
    line: BookParagraph,
    label: string,
): string | undefined {
    const cited = parseCitedPages(label);
    if (!cited || getBookCitationStyle(book.bookId) !== 'page') return undefined;
    const own = buildBookCitation(book.bookId, book.languageCode, '', line.reference);
    const reachesFurther = pageNumber(cited.last) > pageNumber(own.lastPage);
    if (cited.first !== own.firstPage || !reachesFurther) return undefined;
    return isWithinChapter(chapter, cited.last) ? cited.last : undefined;
}

class LinkPlacer {
    private english: Promise<Edition | undefined> | null = null;

    constructor(
        private readonly catalogue: BookCatalogue,
        private readonly ref: BookWmbRef,
        private readonly label: string,
        private readonly home: Edition,
        private readonly linkChapters: BookChapterSummary[],
    ) {}

    private get linked(): BookChapterSummary | undefined {
        return this.linkChapters.find((chapter) => chapter.chapter === this.ref.chapter);
    }

    private englishEdition(): Promise<Edition | undefined> {
        this.english ??= editionIn(this.catalogue, this.ref.bookId, FALLBACK_LANGUAGE);
        return this.english;
    }

    private placed(edition: Edition, chapter: BookChapterSummary): PlacedChapter {
        const linkedHere =
            edition.book.languageCode === this.ref.languageCode &&
            this.linked?.chapter === chapter.chapter;
        return { book: edition.book, chapter, lineKeyHolds: linkedHere };
    }

    private unplaced(): UnresolvedBookLinkReason {
        return parseCitedPages(this.label) ? 'page-only' : 'chapter';
    }

    /** The Church Ages chapters are numbered alike in every edition, so any edition's title names one. */
    private async chapterIndexNamedInLabel(): Promise<number | undefined> {
        const named =
            chapterByTitle(this.home.chapters, this.label) ??
            chapterByTitle(this.linkChapters, this.label) ??
            chapterByTitle((await this.englishEdition())?.chapters ?? [], this.label);
        return named?.chapter;
    }

    async placeChapter(): Promise<PlacedChapter | UnresolvedBookLinkReason> {
        const index =
            this.linked?.chapter ??
            (await this.chapterIndexNamedInLabel()) ??
            (this.linkChapters.length === 0 ? this.ref.chapter : undefined);
        const chapter = this.home.chapters.find((candidate) => candidate.chapter === index);
        if (index == null || (!chapter && !this.linked)) return this.unplaced();
        if (chapter) return this.placed(this.home, chapter);
        const linkEdition = await editionIn(this.catalogue, this.ref.bookId, this.ref.languageCode);
        const linked = this.linked;
        return linked && linkEdition?.book.languageCode === this.ref.languageCode
            ? this.placed(linkEdition, linked)
            : 'chapter';
    }

    /** A Stone the library edition lacks is read in English, like the library's fallback books. */
    async placeStone(): Promise<PlacedChapter | UnresolvedBookLinkReason> {
        const number = this.linked ? stoneNumber(this.linked) : parseCitedStoneNumber(this.label);
        if (!number) return this.unplaced();
        const numbered = (edition: Edition | undefined) =>
            edition?.chapters.find((candidate) => stoneNumber(candidate) === number);
        const inLibrary = numbered(this.home);
        if (inLibrary) return this.placed(this.home, inLibrary);
        const english = await this.englishEdition();
        const inEnglish = numbered(english);
        return english && inEnglish ? this.placed(english, inEnglish) : 'chapter';
    }
}

async function editionIn(
    catalogue: BookCatalogue,
    bookId: number,
    languageCode: string | null,
): Promise<Edition | undefined> {
    const book = (await catalogue.getBooks(languageCode)).find(
        (candidate) => candidate.bookId === bookId,
    );
    if (!book) return undefined;
    return { book, chapters: await catalogue.getChapters(bookId, book.languageCode) };
}

async function resolvePlacedLink(
    { book, chapter, lineKeyHolds }: PlacedChapter,
    ref: BookWmbRef,
    label: string,
    catalogue: BookCatalogue,
): Promise<ResolvedBookLink> {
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
    const labelCitesThisEdition = book.languageCode === ref.languageCode;
    const line =
        (lineKeyHolds
            ? paragraphs.find((paragraph) => paragraph.lineIndex === ref.line)
            : undefined) ??
        (labelCitesThisEdition ? lineCitedBy(label, chapter, paragraphs) : undefined);
    const context = citationContext(book, chapter, content?.references?.notes);

    return {
        status: 'resolved',
        href: buildBookWmbLink(line ? { ...target, line: line.lineIndex } : target),
        label: formatBookLineSource(
            context,
            line?.reference,
            line && labelCitesThisEdition
                ? citedThroughPage(book, chapter, line, label)
                : undefined,
        ),
    };
}

/**
 * Checks a book link the model wrote against the catalogue and repairs what it can. It lands
 * in the library's edition of the book (English for a fallback book or a Stone the library
 * edition lacks); an unknown chapter is found from a chapter title or Stone number in the
 * label, and the line is kept or found from the cited ¶ or page only when the link is in that
 * edition. The label is always rebuilt from the passage the link opens, the way the app cites it.
 */
export async function resolveBookLink(
    ref: BookWmbRef,
    modelLabel: string,
    libraryLanguage: string | null,
    catalogue: BookCatalogue,
): Promise<ResolvedBookLink> {
    try {
        const home = await editionIn(catalogue, ref.bookId, libraryLanguage);
        if (!home) return { status: 'unresolved', reason: 'book' };
        const linkChapters =
            home.book.languageCode === ref.languageCode
                ? home.chapters
                : await catalogue.getChapters(ref.bookId, ref.languageCode);
        const placer = new LinkPlacer(catalogue, ref, modelLabel, home, linkChapters);
        const placed =
            getBookCitationStyle(ref.bookId) === 'stone'
                ? await placer.placeStone()
                : await placer.placeChapter();
        if (typeof placed === 'string') return { status: 'unresolved', reason: placed };
        return await resolvePlacedLink(placed, ref, modelLabel, catalogue);
    } catch {
        return { status: 'unverified' };
    }
}
