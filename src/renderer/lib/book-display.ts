import type { TFunction } from 'i18next';
import type { BookChapterSummary, BookInfo, BookParagraph } from '@shared/books.types';
import {
    bookMarkupToPlainText,
    parseBookMarkup,
    type BookMarkupSegment,
} from '@shared/book-markup';
import { searchList } from '@shared/searchable';

const SPIRITUAL_BUILDING_STONES_SLUG = 'spiritual-building-stones';
const UNNUMBERED_CHAPTER_MARKER = '•';

type ChapterNames = Pick<BookInfo, 'chapterName' | 'shortChapterName'>;
type ChapterLabel = Pick<BookChapterSummary, 'label' | 'title'>;

/** "Chapitre 3"; null for an unnumbered chapter such as the Introduction. */
export function formatBookChapterHeading(chapterName: string | null, label: string): string | null {
    if (!label) return null;
    return chapterName ? `${chapterName} ${label}` : label;
}

/** The short name for tight places: "Pierre 12" rather than "Pierre de Construction Spirituelle 12". */
export function formatBookChapterShortLabel(
    book: ChapterNames | undefined,
    chapter: ChapterLabel,
): string {
    const chapterName = book?.shortChapterName || book?.chapterName || null;
    return formatBookChapterHeading(chapterName, chapter.label) ?? chapter.title;
}

export function bookChapterMarker(label: string): string {
    return label || UNNUMBERED_CHAPTER_MARKER;
}

export function formatBookChapterCount(
    t: TFunction,
    book: Pick<BookInfo, 'slug' | 'chapterCount'>,
): string {
    const count = book.chapterCount;
    if (book.slug === SPIRITUAL_BUILDING_STONES_SLUG) {
        return count === 1 ? t('1 pierre') : t('{{count}} pierres', { count });
    }
    return count === 1 ? t('1 chapitre') : t('{{count}} chapitres', { count });
}

/**
 * The plain title of a book tab, its history entry key and de-duplication: the chapter title. The
 * tab shows the chapter marker in front of it, so chapters whose titles start alike still differ.
 */
export function buildBookChapterTabTitle(
    book: ChapterNames | undefined,
    chapter: ChapterLabel,
): string {
    return chapter.title || formatBookChapterShortLabel(book, chapter);
}

/** "Chapitre 3 · L’Âge De L’Église D’Éphèse — Exposé Des Sept Âges De L’Église" */
export function buildBookChapterFullTitle(
    book: (ChapterNames & Pick<BookInfo, 'title'>) | undefined,
    chapter: ChapterLabel,
): string {
    const heading = chapter.label ? formatBookChapterShortLabel(book, chapter) : '';
    const chapterPart = [heading, chapter.title].filter(Boolean).join(' · ');
    return [chapterPart, book?.title].filter(Boolean).join(' — ');
}

/** The source line used when copying, highlighting or citing: "Book, Chapitre 3". */
export function buildBookSourceTitle(book: BookInfo, chapter: ChapterLabel): string {
    const heading = formatBookChapterHeading(book.chapterName, chapter.label) ?? chapter.title;
    return `${book.title}, ${heading}`;
}

/** Matches the label ("3") or the title, ignoring accents and case; the exact number ranks first. */
export function filterBookChapters<T extends BookChapterSummary>(
    chapters: readonly T[],
    query: string,
): T[] {
    return searchList(
        chapters,
        query,
        (chapter) => `${chapter.label} ${chapter.title}`,
        (a, b) => a.chapter - b.chapter,
    );
}

export interface BookDocumentParagraph {
    paragraphIndex: number;
    /** Plain text: highlight, search and read-aloud offsets index into it. */
    content: string;
    segments: BookMarkupSegment[];
    variant?: 'heading' | 'epigraph';
}

export function toBookDocumentParagraphs(paragraphs: BookParagraph[]): BookDocumentParagraph[] {
    return paragraphs.map((paragraph) => ({
        paragraphIndex: paragraph.lineIndex,
        content: bookMarkupToPlainText(paragraph.content),
        segments: parseBookMarkup(paragraph.content),
        ...(paragraph.kind === 'text' ? {} : { variant: paragraph.kind }),
    }));
}
