import * as booksRepo from '@main/database/repositories/books.repository';
import * as tantivyService from '@main/services/tantivy.service';
import { parseFileSizeLabel } from '@main/lib/pack-archive';
import { bookMarkupToPlainText, normalizeBookText } from '@shared/book-markup';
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

export function getBookInfo(bookId: number, langCode: string): BookInfo | null {
    const book = booksRepo.getBooks().find((row) => row.isar_id === bookId);
    const title = booksRepo.getBookTitle(bookId, langCode);
    if (!book || !title) return null;
    return {
        bookId,
        slug: book.slug,
        title: formatBookTitle(title.title, langCode),
        languageCode: langCode,
        chapterName: title.chapter_name,
        shortChapterName: title.short_chapter_name,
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

    return booksRepo.getChapters(bookId, langCode).map((chapter) => ({
        chapter: chapter.idx,
        label: chapter.chapter_index ?? '',
        title: formatBookTitle(chapter.title ?? '', langCode),
        sections: sectionsByChapter.get(chapter.idx) ?? [],
    }));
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

function toParagraph(line: tantivyService.BookLineResult): BookParagraph {
    const kind = toParagraphKind(line.contentKind);
    return {
        lineIndex: line.lineIndex,
        kind,
        content: formatBookLineContent(kind, line.content),
    };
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
    return { book, chapter: chapterSummary, paragraphs: lines.map(toParagraph) };
}
