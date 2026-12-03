import * as booksRepo from '@main/database/repositories/books.repository';
import * as referenceRepo from '@main/database/repositories/reference.repository';
import * as tantivyService from '@main/services/tantivy.service';
import { getBookCitationStyle, toSermonId, withStoneLetter } from '@shared/book-citation';
import type {
    BookChapterPdf,
    BookChapterReferences,
    BookLineReference,
    BookReferenceNote,
} from '@shared/books.types';
import { parseFileSizeLabel } from '@main/lib/pack-archive';
import { readBookPackManifest } from './book-pack-manifest';
import { isBookPackUpdateAvailable } from './book-pack.service';
import { applyPdfMarks, toPrintedPage, type PdfMarkedLine } from './book-pdf-marks';

/**
 * The layer was built from one text pack. Its offsets mean nothing for another, so it applies
 * only while that very pack is installed: no references beat wrong ones.
 */
export function isPdfLayerUsable(bookId: number, langCode: string): boolean {
    const layer = booksRepo.getPdfLayer(bookId, langCode);
    if (!layer || !tantivyService.isBookIndexInstalled(langCode)) return false;
    const packDir = tantivyService.getBookIndexPath(langCode);
    // A pack installed by an older build has no manifest yet; the update check writes one.
    const manifest =
        readBookPackManifest(packDir) ??
        (isBookPackUpdateAvailable(langCode) ? null : readBookPackManifest(packDir));
    if (!manifest) return false;
    return (
        (manifest.storagePath ?? null) === (layer.pack_storage_path ?? null) &&
        parseFileSizeLabel(manifest.fileSize) === parseFileSizeLabel(layer.pack_file_size ?? '')
    );
}

function toChapterPdf(row: booksRepo.BookPdfChapterRow, label: string): BookChapterPdf {
    const pdf: BookChapterPdf = { displayNumber: withStoneLetter(row.display_number ?? '', label) };
    const startPage = toPrintedPage(row.start_page);
    const endPage = toPrintedPage(row.end_page);
    if (startPage) pdf.startPage = startPage;
    if (endPage) pdf.endPage = endPage;
    return pdf;
}

/** Empty when the layer does not apply to the installed pack. */
export function getChapterPdfMap(bookId: number, langCode: string): Map<number, BookChapterPdf> {
    if (!isPdfLayerUsable(bookId, langCode)) return new Map();
    const labels = new Map(
        booksRepo.getChapters(bookId, langCode).map((row) => [row.idx, row.chapter_index ?? '']),
    );
    return new Map(
        booksRepo
            .getPdfChapters(bookId, langCode)
            .map((row) => [row.chapter_idx, toChapterPdf(row, labels.get(row.chapter_idx) ?? '')]),
    );
}

/** "par. 23", "pár. 125", "Absch. 9-25": a plain paragraph number, not "E-23" or a page. */
const PARAGRAPH_LOCATION = /^(?:par|pár|Absch)\.?\s*(\d+)\b/i;

function findLibrarySermon(sermonId: string | null): string | undefined {
    if (!sermonId) return undefined;
    try {
        return referenceRepo.getSermonById(sermonId)?.id ?? undefined;
    } catch {
        return undefined;
    }
}

export function toReferenceNote(row: booksRepo.BookPdfReferenceRow): BookReferenceNote {
    const note: BookReferenceNote = {
        n: row.n,
        title: row.title,
        date: row.date,
        location: row.location,
        raw: row.raw,
    };
    const sermonId = findLibrarySermon(toSermonId(row.date));
    if (sermonId) note.sermonId = sermonId;
    const paragraph = row.location?.trim().match(PARAGRAPH_LOCATION);
    if (sermonId && paragraph) note.paragraph = Number(paragraph[1]);
    return note;
}

export interface ChapterPdfReferences {
    lines: Map<number, BookLineReference>;
    /** Line indexes in the printed order. */
    order: number[];
    chapter: BookChapterReferences;
}

/** Null when the layer does not apply or has nothing for this chapter. */
export function buildChapterPdfReferences(
    bookId: number,
    langCode: string,
    chapter: number,
    lines: PdfMarkedLine[],
): ChapterPdfReferences | null {
    const pdf = getChapterPdfMap(bookId, langCode).get(chapter);
    if (!pdf) return null;
    const citesPages = getBookCitationStyle(bookId) === 'page';
    // A Building Stone is cited by number and footnote; its pages restart in every stone.
    const marks = booksRepo
        .getPdfMarks(bookId, langCode, chapter)
        .filter((mark) => citesPages || mark.mark !== 'page');
    const applied = applyPdfMarks(lines, marks, citesPages ? pdf.startPage : undefined);
    const ownsReferences = !citesPages && !belongsToMarkedSibling(bookId, langCode, chapter, marks);
    return {
        lines: applied.references,
        order: applied.order,
        chapter: {
            ...pdf,
            notes: ownsReferences
                ? booksRepo.getPdfReferences(langCode, chapter).map(toReferenceNote)
                : [],
        },
    };
}

const hasFootnotes = (marks: booksRepo.BookPdfMarkRow[]) =>
    marks.some((mark) => mark.mark === 'footnote');

/**
 * Some editions print one Stone for two of the catalogue (101 for 101A and 101B), and the layer
 * then gives both the same Reference list; it belongs to the one its footnotes were placed in.
 */
function belongsToMarkedSibling(
    bookId: number,
    langCode: string,
    chapter: number,
    marks: booksRepo.BookPdfMarkRow[],
): boolean {
    if (hasFootnotes(marks)) return false;
    const rows = booksRepo.getPdfChapters(bookId, langCode);
    const own = rows.find((row) => row.chapter_idx === chapter)?.display_number;
    return rows.some(
        (row) =>
            row.chapter_idx !== chapter &&
            !!own &&
            row.display_number === own &&
            hasFootnotes(booksRepo.getPdfMarks(bookId, langCode, row.chapter_idx)),
    );
}
