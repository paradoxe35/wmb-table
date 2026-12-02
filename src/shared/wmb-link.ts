import { normalizeBibleAbbreviation } from './types';

export interface SermonWmbRef {
    type: 'sermon';
    sermonId: string;
    languageCode: string;
    translationId: number;
    paragraphIndex: number;
}

export interface BibleWmbRef {
    type: 'bible';
    bookCode: string;
    chapter: string;
    verse?: string;
    bibleVersionAbbreviation: string;
    bookName: string;
}

export interface DocWmbRef {
    type: 'doc';
    documentId: string;
    title: string;
}

/** `chapter` is the chapter's `idx`, and `line` its 1-based `line_index`. */
export interface BookWmbRef {
    type: 'book';
    bookId: number;
    languageCode: string;
    chapter: number;
    line?: number;
}

export type WmbRef = SermonWmbRef | BibleWmbRef | DocWmbRef | BookWmbRef;

function parseIntegerSegment(segment: string | undefined): number | null {
    if (!segment) {
        return null;
    }

    const value = Number.parseInt(segment, 10);
    return Number.isNaN(value) ? null : value;
}

export function buildSermonWmbLink(ref: SermonWmbRef): string {
    return [
        'wmb://sermon',
        encodeURIComponent(ref.sermonId),
        encodeURIComponent(ref.languageCode),
        String(ref.translationId),
        String(ref.paragraphIndex),
    ].join('/');
}

export function buildBibleWmbLink(ref: BibleWmbRef): string {
    return [
        'wmb://bible',
        encodeURIComponent(ref.bookCode),
        encodeURIComponent(ref.chapter),
        encodeURIComponent(ref.verse ?? ''),
        encodeURIComponent(normalizeBibleAbbreviation(ref.bibleVersionAbbreviation)),
        encodeURIComponent(ref.bookName),
    ].join('/');
}

export function buildDocWmbLink(ref: DocWmbRef): string {
    return ['wmb://doc', encodeURIComponent(ref.documentId), encodeURIComponent(ref.title)].join(
        '/',
    );
}

export function buildBookWmbLink(ref: BookWmbRef): string {
    const segments = [
        'wmb://book',
        String(ref.bookId),
        encodeURIComponent(ref.languageCode),
        String(ref.chapter),
    ];
    if (ref.line != null) segments.push(String(ref.line));
    return segments.join('/');
}

export function parseWmbLink(href: string): WmbRef | null {
    if (!href.startsWith('wmb://')) {
        return null;
    }

    const parts = href.slice(6).split('/').map(decodeURIComponent);
    const refType = parts[0];

    switch (refType) {
        case 'sermon': {
            const [, sermonId, languageCode, translationIdSegment, paragraphIndexSegment] = parts;
            if (!sermonId || !languageCode) {
                return null;
            }

            const translationId = parseIntegerSegment(translationIdSegment);
            const paragraphIndex = parseIntegerSegment(paragraphIndexSegment);
            if (translationId == null || paragraphIndex == null) {
                return null;
            }

            return {
                type: 'sermon',
                sermonId,
                languageCode,
                translationId,
                paragraphIndex,
            };
        }
        case 'bible': {
            const [, bookCode, chapter, verse, bibleVersionAbbreviation, ...bookNameParts] = parts;
            if (!bookCode || !chapter || !bibleVersionAbbreviation || bookNameParts.length === 0) {
                return null;
            }

            return {
                type: 'bible',
                bookCode,
                chapter,
                verse: verse || undefined,
                bibleVersionAbbreviation: normalizeBibleAbbreviation(bibleVersionAbbreviation),
                bookName: bookNameParts.join('/') || bookCode,
            };
        }
        case 'doc': {
            const [, documentId, ...titleParts] = parts;
            if (!documentId) {
                return null;
            }

            return {
                type: 'doc',
                documentId,
                title: titleParts.join('/') || documentId,
            };
        }
        case 'book': {
            const [, bookIdSegment, languageCode, chapterSegment, lineSegment] = parts;
            const bookId = parseIntegerSegment(bookIdSegment);
            const chapter = parseIntegerSegment(chapterSegment);
            if (bookId == null || chapter == null || !languageCode) {
                return null;
            }

            const line = parseIntegerSegment(lineSegment);
            return {
                type: 'book',
                bookId,
                languageCode,
                chapter,
                ...(line != null && { line }),
            };
        }
        default:
            return null;
    }
}

/**
 * Turns the reference links models write in other shapes into Markdown links: one wrapped in
 * a code span, or one whose label is in 【】 brackets instead of [].
 */
export function repairWmbMarkdownLinks(content: string): string {
    return content
        .replace(/`(\[[^\]]+\]\(wmb:\/\/[^)]+\))`/g, '$1')
        .replace(/【([^】]+)】\((wmb:\/\/[^)]+)\)/g, '[$1]($2)');
}
