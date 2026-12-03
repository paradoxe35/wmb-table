import type { TFunction } from 'i18next';
import type {
    BookChapterSummary,
    BookInfo,
    BookLineReference,
    BookParagraph,
    BookReferenceNote,
} from '@shared/books.types';
import type { HighlightParagraphRange } from '@shared/types';
import {
    buildBookCitation,
    formatBookChapterHeading,
    formatBookSource,
    formatStoneNumber,
    getBookCitationStyle,
    getChapterCitationNumber,
} from '@shared/book-citation';
import {
    bookMarkupToPlainText,
    parseBookMarkup,
    type BookMarkupSegment,
} from '@shared/book-markup';
import { searchList } from '@shared/searchable';
import { getSupportedUiLanguage } from '@shared/constants';
import {
    formatSermonDay,
    parseSermonIdDate,
    type SermonTimeOfDay,
} from '@renderer/utils/sermon-utils';

export { formatBookChapterHeading };

const SPIRITUAL_BUILDING_STONES_SLUG = 'spiritual-building-stones';
const UNNUMBERED_CHAPTER_MARKER = '•';

type ChapterNames = Pick<BookInfo, 'chapterName' | 'shortChapterName'>;
type ChapterLabel = Pick<BookChapterSummary, 'label' | 'title'>;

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

/** What a book line shows beside its text: the edition's pages, ¶ number and footnotes. */
export interface BookParagraphMarks {
    languageCode: string;
    reference?: BookLineReference;
    notes: ReadonlyMap<number, BookReferenceNote>;
}

export interface BookDocumentParagraph {
    /** The line index: the key of highlights, positions and scrolling. Never shown. */
    paragraphIndex: number;
    /** The edition's paragraph number where it prints one (Spanish Church Ages); null otherwise. */
    displayNumber: string | null;
    /** Plain text: highlight, search and read-aloud offsets index into it. */
    content: string;
    segments: BookMarkupSegment[];
    variant?: 'heading' | 'epigraph';
    book: BookParagraphMarks;
}

export function toBookDocumentParagraphs(
    paragraphs: BookParagraph[],
    languageCode: string,
    notes: BookReferenceNote[] = [],
): BookDocumentParagraph[] {
    const notesByNumber = new Map(notes.map((note) => [note.n, note]));
    return paragraphs.map((paragraph) => ({
        paragraphIndex: paragraph.lineIndex,
        displayNumber: paragraph.reference?.paragraphNumber ?? null,
        content: bookMarkupToPlainText(paragraph.content),
        segments: parseBookMarkup(paragraph.content),
        ...(paragraph.kind === 'text' ? {} : { variant: paragraph.kind }),
        book: { languageCode, reference: paragraph.reference, notes: notesByNumber },
    }));
}

/** The chapter heading of a Building Stone as its edition prints it: "Spiritual Building Stone No. 62". */
export function formatBookChapterDisplayHeading(
    book: BookInfo,
    chapter: Pick<BookChapterSummary, 'label' | 'pdf'>,
): string | null {
    const displayNumber = getChapterCitationNumber(chapter);
    if (getBookCitationStyle(book.bookId) === 'stone' && displayNumber) {
        return formatStoneNumber(book.languageCode, book.chapterName, displayNumber);
    }
    return formatBookChapterHeading(book.chapterName, chapter.label);
}

/**
 * Cites copied ranges of a chapter like the edition: "Exposé…, pp. 135–136",
 * "Pierre de Construction Spirituelle n° 62, [4]", or "Book, Chapitre 3" without its data.
 */
export function describeBookSelection(
    book: BookInfo,
    chapter: Pick<BookChapterSummary, 'label' | 'title' | 'pdf'>,
    paragraphs: readonly BookDocumentParagraph[],
    ranges: readonly HighlightParagraphRange[],
): string {
    const byIndex = new Map(paragraphs.map((paragraph) => [paragraph.paragraphIndex, paragraph]));
    const displayNumber = getChapterCitationNumber(chapter);
    const citations = ranges.map((range) =>
        buildBookCitation(
            book.bookId,
            book.languageCode,
            displayNumber,
            byIndex.get(range.paragraphIndex)?.book.reference,
            { start: range.startOffset, end: range.endOffset },
        ),
    );
    const first =
        citations[0] ?? buildBookCitation(book.bookId, book.languageCode, displayNumber, undefined);
    const last = citations.at(-1) ?? first;
    const merged = {
        ...first,
        lastPage: last.lastPage ?? first.lastPage,
        paragraphNumber: citations.length > 1 ? undefined : first.paragraphNumber,
        footnotes: [...new Set(citations.flatMap((citation) => citation.footnotes))],
    };
    return formatBookSource(merged, {
        bookTitle: book.title,
        chapterName: book.chapterName,
        chapterHeading: formatBookChapterHeading(book.chapterName, chapter.label) ?? chapter.title,
    });
}

/** The text read aloud: citations turn into as many spaces, so the voice skips them and offsets still fit. */
export function toSpokenBookParagraphs(
    paragraphs: readonly BookDocumentParagraph[],
): { paragraphIndex: number; content: string }[] {
    return paragraphs.map((paragraph) => ({
        paragraphIndex: paragraph.paragraphIndex,
        content: paragraph.segments
            .map((segment) =>
                segment.type === 'citation' ? ' '.repeat(segment.text.length) : segment.text,
            )
            .join(''),
    }));
}

function translateTimeOfDay(t: TFunction, timeOfDay: SermonTimeOfDay, lng: string): string {
    switch (timeOfDay) {
        case 'morning':
            return t('matin', { lng });
        case 'afternoon':
            return t('après-midi', { lng });
        case 'evening':
            return t('soir', { lng });
    }
}

/**
 * A sermon citation as the book view shows it: "[Questions & Réponses - 15 mai 1954]",
 * "[… - 25 juillet 1965, matin, § 12]". The date is in the book's language; the part of day only
 * where the app speaks that language, so the label never mixes two.
 */
export function formatBookCitationLabel(
    t: TFunction,
    citation: { title: string; sermonId: string },
    languageCode: string,
    fallbackLanguage: string,
    locator?: string | null,
): string {
    const date = parseSermonIdDate(citation.sermonId);
    const uiLanguage = getSupportedUiLanguage(languageCode);
    const details = [
        date && formatSermonDay(date.dateMs, languageCode, fallbackLanguage),
        uiLanguage && date?.timeOfDay && translateTimeOfDay(t, date.timeOfDay, uiLanguage),
        locator,
    ].filter(Boolean);
    const title = citation.title.trim();
    return details.length > 0 ? `[${title} - ${details.join(', ')}]` : `[${title}]`;
}
