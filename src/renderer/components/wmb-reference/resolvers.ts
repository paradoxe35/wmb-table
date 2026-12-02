import { bookMarkupToPlainText } from '@shared/book-markup';
import { sermonMarkupToPlainText } from '@shared/sermon-markup';
import {
    buildBookCitation,
    formatBookCitation,
    getChapterCitationNumber,
} from '@shared/book-citation';
import type { BibleWmbRef, BookWmbRef, DocWmbRef, SermonWmbRef } from '@shared/wmb-link';
import { fetchBookChapterHeading } from '@renderer/hooks/book-wmb-link';

import type {
    BibleReferenceContent,
    BookReferenceContent,
    DocReferenceContent,
    SermonReferenceContent,
} from './content';

const DOC_PREVIEW_MAX_CHARS = 500;

function truncate(content: string, max: number): string {
    return content.length > max ? `${content.slice(0, max).trimEnd()}…` : content;
}

export async function resolveSermonFromWmb(ref: SermonWmbRef): Promise<SermonReferenceContent> {
    try {
        const sermon = await window.api.documents.getSermonContent(
            ref.languageCode,
            ref.translationId,
            ref.sermonId,
        );
        const meta = sermon?.meta ?? null;
        const paragraph =
            sermon?.paragraphs?.find((p) => p.paragraphIndex === ref.paragraphIndex) ?? null;
        return {
            type: 'sermon',
            title: meta?.title ?? ref.sermonId,
            dateMs: meta?.dateMs ?? null,
            location: meta?.location ?? null,
            paragraphIndex: paragraph?.paragraphIndex ?? ref.paragraphIndex,
            paragraphText: paragraph ? sermonMarkupToPlainText(paragraph.content) : null,
        };
    } catch {
        return {
            type: 'sermon',
            title: ref.sermonId,
            dateMs: null,
            location: null,
            paragraphIndex: ref.paragraphIndex,
            paragraphText: null,
        };
    }
}

export async function resolveBibleFromWmb(ref: BibleWmbRef): Promise<BibleReferenceContent> {
    const label = `${ref.bookName} ${ref.chapter}${ref.verse ? `:${ref.verse}` : ''}`;
    try {
        const verses = await window.api.bible.getBooks({
            book: ref.bookCode,
            chapter: ref.chapter,
            verse: ref.verse,
            bibleVersionAbbreviation: ref.bibleVersionAbbreviation,
        });
        return {
            type: 'bible',
            label,
            versionAbbreviation: ref.bibleVersionAbbreviation,
            verses: verses ?? [],
        };
    } catch {
        return {
            type: 'bible',
            label,
            versionAbbreviation: ref.bibleVersionAbbreviation,
            verses: [],
        };
    }
}

export async function resolveDocFromWmb(ref: DocWmbRef): Promise<DocReferenceContent> {
    try {
        const document = await window.api.app.getCustomDocumentContent(ref.documentId);
        return {
            type: 'doc',
            title: document?.title || ref.title,
            contentSnippet: document ? truncate(document.content, DOC_PREVIEW_MAX_CHARS) : null,
        };
    } catch {
        return { type: 'doc', title: ref.title, contentSnippet: null };
    }
}

async function fetchBookLine(
    ref: BookWmbRef,
): Promise<{ text: string; citation: string | null } | null> {
    if (ref.line == null) return null;
    try {
        const content = await window.api.books.getChapterContent(
            ref.bookId,
            ref.languageCode,
            ref.chapter,
        );
        const line = content?.paragraphs.find((paragraph) => paragraph.lineIndex === ref.line);
        if (!content || !line) return null;
        const citation = formatBookCitation(
            buildBookCitation(
                content.book.bookId,
                content.book.languageCode,
                getChapterCitationNumber(content.chapter),
                line.reference,
            ),
        );
        return { text: bookMarkupToPlainText(line.content), citation: citation || null };
    } catch {
        return null;
    }
}

export async function resolveBookFromWmb(ref: BookWmbRef): Promise<BookReferenceContent> {
    const heading = await fetchBookChapterHeading(ref);
    const line = heading?.textInstalled ? await fetchBookLine(ref) : null;
    return {
        type: 'book',
        bookTitle: heading?.bookTitle ?? '',
        chapterHeading: heading?.chapterHeading ?? String(ref.chapter),
        chapterTitle: heading?.chapterTitle ?? '',
        citation: line?.citation ?? null,
        hasLine: ref.line != null,
        lineText: line?.text ?? null,
        textInstalled: heading?.textInstalled ?? false,
    };
}

export { DOC_PREVIEW_MAX_CHARS, truncate };
