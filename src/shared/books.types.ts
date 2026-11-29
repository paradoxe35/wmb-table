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

export interface BookChapterSummary {
    /** `book_chapter.idx`, the pack's `chapter_index`. */
    chapter: number;
    /** `book_chapter.chapter_index`: "1", "2"…, or '' for an unnumbered chapter such as the Introduction. */
    label: string;
    title: string;
    sections: BookSection[];
}

export interface BookParagraph {
    /** 1-based and unique per chapter; this is the paragraph key for highlights and references. */
    lineIndex: number;
    kind: BookParagraphKind;
    /** Raw book markup; render with `parseBookMarkup`. Headings are title-cased. */
    content: string;
}

export interface BookChapterContent {
    book: BookInfo;
    chapter: BookChapterSummary;
    paragraphs: BookParagraph[];
}

export interface BookSearchLine {
    lineIndex: number;
    kind: BookParagraphKind;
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
