import type { HighlightRange, SearchMode } from './types';

export type BookParagraphKind = 'text' | 'heading' | 'epigraph';

export interface BookPackInfo {
    languageCode: string;
    fileName: string;
    /** Download size in bytes, parsed from the catalogue label (e.g. "6.90 MB"). */
    fileSize: number;
    installed: boolean;
    /** The catalogue lists a newer pack than the installed one. */
    updateAvailable: boolean;
}

export interface BookInfo {
    bookId: number;
    slug: string;
    title: string;
    /** Language the book is shown in, after the per-book English fallback. */
    languageCode: string;
    /** e.g. "Chapitre", "Spiritual Building Stone"; null when the catalogue has none. */
    chapterName: string | null;
    /** e.g. "Stone"; null when the catalogue has none. */
    shortChapterName: string | null;
    chapterCount: number;
}

export interface BookSummary extends BookInfo {
    /** True when the library language has no text for this book and English is used instead. */
    isFallback: boolean;
    pack: BookPackInfo;
}

export interface BookSection {
    lineIndex: number;
    /** Plain text, title-cased unless it is a Scripture reference. */
    title: string;
}

/** Where a chapter sits in the official PDF edition of its language. */
export interface BookChapterPdf {
    /**
     * The number the edition prints: the Building Stone number ("62"), with the catalogue's
     * letter where the edition prints one number for two Stones ("101A", "101B"); or the chapter.
     */
    displayNumber: string;
    startPage?: string;
    endPage?: string;
}

export interface BookChapterSummary {
    /** `book_chapter.idx`, the pack's `chapter_index`. */
    chapter: number;
    /** `book_chapter.chapter_index`: "1", "2"…, or '' for an unnumbered chapter such as the Introduction. */
    label: string;
    title: string;
    sections: BookSection[];
    /** Only when the installed pack is the one the PDF layer was built for. */
    pdf?: BookChapterPdf;
    /**
     * The sermons a Building Stone's Reference list cites ("63-0324"), sorted. The same Stone
     * cites the same sermons in every edition, unlike its number or its place in the book.
     */
    sermonDates?: string[];
}

/** A printed page that starts inside a line, at a plain-text offset. */
export interface BookPageBreak {
    offset: number;
    page: string;
}

/** Where a printed page begins: with a line (`offset` null) or inside it, at a plain-text offset. */
export interface BookPageStop {
    page: string;
    lineIndex: number;
    offset: number | null;
}

/**
 * A footnote [n] of a Building Stone, at plain-text offsets. When `end > start` it stands for the
 * `[Title - date]` sermon citation in that range; otherwise it sits at the point `start`.
 */
export interface BookFootnote {
    n: number;
    start: number;
    end: number;
}

/** What the official PDF edition prints for a line, for reading and citing it. */
export interface BookLineReference {
    /** The printed page the line starts on. */
    page?: string;
    /** A printed page starts with this line. */
    pageStart: boolean;
    pageBreaks: BookPageBreak[];
    /** The paragraph number of editions that print them (the Spanish Church Ages). */
    paragraphNumber?: string;
    footnotes: BookFootnote[];
}

/** An entry of a Building Stone's Reference list. */
export interface BookReferenceNote {
    n: number;
    title: string | null;
    /** As printed, e.g. "63-0324E". */
    date: string | null;
    /** As printed, e.g. "par. 23", "pg. 44". */
    location: string | null;
    raw: string;
    /** The sermon in the library, when the date names one. */
    sermonId?: string;
    /** The sermon paragraph the location starts at, when it is a plain number. */
    paragraph?: number;
}

export interface BookChapterReferences extends BookChapterPdf {
    notes: BookReferenceNote[];
}

export interface BookParagraph {
    /** 1-based and unique per chapter: the key of highlights, positions, scrolling and links. Never shown. */
    lineIndex: number;
    kind: BookParagraphKind;
    /** Raw book markup; render with `parseBookMarkup`. Headings are title-cased. */
    content: string;
    /** Only when the installed pack is the one the PDF layer was built for. */
    reference?: BookLineReference;
}

export interface BookChapterContent {
    book: BookInfo;
    chapter: BookChapterSummary;
    /** In the printed order: a heading the pack misplaces is moved to where the edition prints it. */
    paragraphs: BookParagraph[];
    references?: BookChapterReferences;
}

export interface BookSearchLine {
    lineIndex: number;
    kind: BookParagraphKind;
    reference?: BookLineReference;
    /** `bookMarkupToPlainText(content)`; highlight ranges index into this string. */
    snippet: string;
    highlights: HighlightRange[];
    sectionTitle: string | null;
}

export interface BookSearchHit {
    bookId: number;
    bookTitle: string;
    languageCode: string;
    chapter: number;
    chapterLabel: string;
    chapterTitle: string;
    /** Section of the first matching line. */
    sectionTitle: string | null;
    score: number;
    hitCount: number;
    lines: BookSearchLine[];
}

export interface BookSearchResult {
    hits: BookSearchHit[];
    /** Number of matching chapters across all pages. */
    total: number;
    page: number;
    query: string;
    mode: SearchMode;
    /** Resolved book languages whose pack is not installed, so they were not searched. */
    missingPackLanguages: string[];
}

export interface InstalledBookPack {
    languageCode: string;
    sizeOnDisk: number;
}

export interface BookPackDownloadProgress {
    languageCode: string;
    percentage: number;
}

export interface BookPackInstalledEvent {
    languageCode: string;
}

export interface BookPackInstallFailedEvent {
    languageCode: string;
    error: string;
}
