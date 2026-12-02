import * as booksRepo from '@main/database/repositories/books.repository';
import * as tantivyService from '@main/services/tantivy.service';
import { parseFileSizeLabel } from '@main/lib/pack-archive';
import { bookMarkupToPlainText, normalizeBookText } from '@shared/book-markup';
import { getBookCitationStyle } from '@shared/book-citation';
import { sermonDatesIn } from '@shared/stone-identity';
import type {
    BookChapterContent,
    BookChapterSummary,
    BookInfo,
    BookParagraph,
    BookParagraphKind,
    BookSummary,
} from '@shared/books.types';
import { isBookPackUpdateAvailable } from './book-pack.service';
import { formatBookTitle, toBookTitleCase } from './book-title-case';
import {
    buildChapterPdfReferences,
    getChapterPdfMap,
    isPdfLayerUsable,
    type ChapterPdfReferences,
} from './book-pdf-layer.service';
import type { PdfMarkedLine } from './book-pdf-marks';

export const FALLBACK_BOOK_LANGUAGE = 'en';

const PARAGRAPH_KINDS: Record<number, BookParagraphKind> = {
    0: 'text',
    1: 'heading',
    2: 'epigraph',
};

export interface ResolvedBookLanguage {
    languageCode: string;
    isFallback: boolean;
}

function parseSurfaces(surfaces: string | null): string[] {
    try {
        const parsed: unknown = JSON.parse(surfaces ?? '[]');
        return Array.isArray(parsed) ? parsed.map(String) : [];
    } catch {
        return [];
    }
}

/** The catalogue lists some text packs (Arabic, Albanian) at "0.00 MB": they hold no text. */
function hasDownloadableText(bookId: number, langCode: string): boolean {
    const title = booksRepo.getBookTitle(bookId, langCode);
    if (!title || !parseSurfaces(title.surfaces).includes('text')) return false;
    const textPackage = booksRepo.getTextPackage(langCode);
    return !!textPackage && parseFileSizeLabel(textPackage.file_size) > 0;
}

/** Each book follows the library language when that language has its text, English otherwise. */
export function resolveBookLanguage(
    bookId: number,
    libraryLang: string | null,
): ResolvedBookLanguage | null {
    if (libraryLang && hasDownloadableText(bookId, libraryLang)) {
        return { languageCode: libraryLang, isFallback: false };
    }
    if (!hasDownloadableText(bookId, FALLBACK_BOOK_LANGUAGE)) return null;
    return {
        languageCode: FALLBACK_BOOK_LANGUAGE,
        isFallback: !!libraryLang && libraryLang !== FALLBACK_BOOK_LANGUAGE,
    };
}

function formatChapterName(name: string | null, langCode: string): string | null {
    return name && formatBookTitle(name, langCode);
}

export function getBookInfo(bookId: number, langCode: string): BookInfo | null {
    const book = booksRepo.getBooks().find((row) => row.isar_id === bookId);
    const title = booksRepo.getBookTitle(bookId, langCode);
    if (!book || !title) return null;
    return {
        bookId,
        slug: book.slug,
        title: formatBookTitle(title.title, langCode),
        languageCode: langCode,
        chapterName: formatChapterName(title.chapter_name, langCode),
        shortChapterName: formatChapterName(title.short_chapter_name, langCode),
        chapterCount: title.chapter_count,
    };
}

export function getBooks(libraryLang: string | null): BookSummary[] {
    return booksRepo.getBooks().flatMap((book): BookSummary[] => {
        const resolved = resolveBookLanguage(book.isar_id, libraryLang);
        const info = resolved && getBookInfo(book.isar_id, resolved.languageCode);
        const textPackage = resolved && booksRepo.getTextPackage(resolved.languageCode);
        if (!resolved || !info || !textPackage) return [];
        return [
            {
                ...info,
                isFallback: resolved.isFallback,
                pack: {
                    languageCode: resolved.languageCode,
                    fileName: textPackage.file,
                    fileSize: parseFileSizeLabel(textPackage.file_size),
                    installed: tantivyService.isBookIndexInstalled(resolved.languageCode),
                    updateAvailable: isBookPackUpdateAvailable(resolved.languageCode),
                },
            },
        ];
    });
}

function formatSectionTitle(title: string | null, langCode: string): string {
    return bookMarkupToPlainText(formatBookTitle(title ?? '', langCode));
}

export function getChapters(bookId: number, langCode: string): BookChapterSummary[] {
    const sectionsByChapter = new Map<number, BookChapterSummary['sections']>();
    for (const section of booksRepo.getSections(bookId, langCode)) {
        const sections = sectionsByChapter.get(section.idx) ?? [];
        sections.push({
            lineIndex: section.line_index,
            title: formatSectionTitle(section.title, langCode),
        });
        sectionsByChapter.set(section.idx, sections);
    }

    const pdfByChapter = getChapterPdfMap(bookId, langCode);
    const sermonDates =
        getBookCitationStyle(bookId) === 'stone' ? getStoneSermonDates(langCode) : new Map();
    return booksRepo.getChapters(bookId, langCode).map((chapter) => {
        const summary: BookChapterSummary = {
            chapter: chapter.idx,
            label: chapter.chapter_index ?? '',
            title: formatBookTitle(chapter.title ?? '', langCode),
            sections: sectionsByChapter.get(chapter.idx) ?? [],
        };
        const pdf = pdfByChapter.get(chapter.idx);
        const dates = sermonDates.get(chapter.idx);
        return { ...summary, ...(pdf && { pdf }), ...(dates && { sermonDates: dates }) };
    });
}

/** The catalogue's Reference lists name a Stone in any edition, whatever pack is installed. */
function getStoneSermonDates(langCode: string): Map<number, string[]> {
    const byChapter = new Map<number, Set<string>>();
    for (const row of booksRepo.getPdfReferenceDates(langCode)) {
        const dates = sermonDatesIn(row.date);
        const found = dates.length > 0 ? dates : sermonDatesIn(row.raw);
        const chapterDates = byChapter.get(row.chapter_idx) ?? new Set<string>();
        for (const date of found) chapterDates.add(date);
        byChapter.set(row.chapter_idx, chapterDates);
    }
    return new Map(
        [...byChapter].flatMap(([chapter, dates]) =>
            dates.size > 0 ? [[chapter, [...dates].sort()] as const] : [],
        ),
    );
}

export function toParagraphKind(contentKind: number): BookParagraphKind {
    return PARAGRAPH_KINDS[contentKind] ?? 'text';
}

/**
 * A pack line as the chapter view shows it. Search snippets use the same text, so their
 * highlight offsets fit the view; casing keeps the length, so ranges mapped from the raw
 * line with `mapBookMarkupRangesToPlain` still fit it.
 */
export function formatBookLineContent(kind: BookParagraphKind, content: string): string {
    const normalized = normalizeBookText(content);
    return kind === 'heading' ? toBookTitleCase(normalized) : normalized;
}

function toMarkedLine(line: tantivyService.BookLineResult): PdfMarkedLine {
    return {
        lineIndex: line.lineIndex,
        kind: toParagraphKind(line.contentKind),
        rawContent: line.content,
    };
}

/** What the PDF edition prints for each line of a chapter; null without a usable layer. */
export async function getChapterPdfReferences(
    bookId: number,
    langCode: string,
    chapter: number,
): Promise<ChapterPdfReferences | null> {
    if (!isPdfLayerUsable(bookId, langCode)) return null;
    const lines = await tantivyService.getBookChapterLines(langCode, bookId, chapter);
    return buildChapterPdfReferences(bookId, langCode, chapter, lines.map(toMarkedLine));
}

function toParagraph(
    line: tantivyService.BookLineResult,
    pdf: ChapterPdfReferences | null,
): BookParagraph {
    const kind = toParagraphKind(line.contentKind);
    const paragraph: BookParagraph = {
        lineIndex: line.lineIndex,
        kind,
        content: formatBookLineContent(kind, line.content),
    };
    const reference = pdf?.lines.get(line.lineIndex);
    return reference ? { ...paragraph, reference } : paragraph;
}

function inPrintedOrder(paragraphs: BookParagraph[], order: number[] | undefined): BookParagraph[] {
    if (!order) return paragraphs;
    const byLine = new Map(paragraphs.map((paragraph) => [paragraph.lineIndex, paragraph]));
    return order.flatMap((lineIndex) => byLine.get(lineIndex) ?? []);
}

/** Null for an unknown book or chapter; throws when the language's pack is not installed. */
export async function getChapterContent(
    bookId: number,
    langCode: string,
    chapter: number,
): Promise<BookChapterContent | null> {
    const book = getBookInfo(bookId, langCode);
    const chapterSummary = getChapters(bookId, langCode).find((item) => item.chapter === chapter);
    if (!book || !chapterSummary) return null;

    const lines = await tantivyService.getBookChapterLines(langCode, bookId, chapter);
    const pdf = chapterSummary.pdf
        ? buildChapterPdfReferences(bookId, langCode, chapter, lines.map(toMarkedLine))
        : null;
    const content: BookChapterContent = {
        book,
        chapter: chapterSummary,
        paragraphs: inPrintedOrder(
            lines.map((line) => toParagraph(line, pdf)),
            pdf?.order,
        ),
    };
    return pdf ? { ...content, references: pdf.chapter } : content;
}
