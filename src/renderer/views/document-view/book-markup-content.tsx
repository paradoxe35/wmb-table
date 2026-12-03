import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { BookMarkupSegment } from '@shared/book-markup';
import type { BookFootnote, BookReferenceNote } from '@shared/books.types';
import { getNoteSermonId } from '@shared/book-citation';
import { formatBookCitationLabel, type BookParagraphMarks } from '@renderer/lib/book-display';
import {
    findSoleNoteFor,
    formatNoteLocator,
    getNoteTitle,
} from '@renderer/lib/book-reference-notes';
import { BookPageBreakMark } from './book-page-marks';
import { useOpenLibrarySermon } from './use-open-library-sermon';

export interface OffsetRange {
    start: number;
    end: number;
}

/** A range cut down to one segment, and whether it goes on into the segment before or after. */
export type ClippedRange<R extends OffsetRange> = R & {
    joinsPrevious: boolean;
    joinsNext: boolean;
};

type CitationSegment = Extract<BookMarkupSegment, { type: 'citation' }>;

/** Cuts paragraph-wide ranges down to one segment and makes them relative to its start. */
export function clipRangesToSegment<R extends OffsetRange>(
    ranges: R[],
    segmentStart: number,
    segmentEnd: number,
): ClippedRange<R>[] {
    return ranges
        .filter((range) => range.end > segmentStart && range.start < segmentEnd)
        .map((range) => ({
            ...range,
            start: Math.max(range.start, segmentStart) - segmentStart,
            end: Math.min(range.end, segmentEnd) - segmentStart,
            joinsPrevious: range.start < segmentStart,
            joinsNext: range.end > segmentEnd,
        }));
}

function activateOnEnter(open: () => void) {
    return (event: React.KeyboardEvent) => {
        if (event.key === 'Enter') {
            event.preventDefault();
            open();
        }
    };
}

/**
 * A sermon citation. In a book it reads "[Title - 15 mai 1954, § 23]", the footnote's Reference
 * entry giving the place: the citation stays in the DOM, hidden, so offsets and copies keep the
 * plain text, and the label is CSS content. A footnote with no citation in the text is the label alone.
 */
function BookCitationLink({
    segment,
    footnote,
    note,
    languageCode,
    children,
}: {
    segment?: CitationSegment;
    footnote?: BookFootnote;
    note?: BookReferenceNote;
    languageCode?: string;
    children?: ReactNode;
}) {
    const { t, i18n } = useTranslation();
    const { getSermonById, open } = useOpenLibrarySermon();
    const sermon = getSermonById(note?.sermonId ?? segment?.sermonId ?? '');
    const paragraph = note?.sermonId ? note.paragraph : undefined;
    const label =
        languageCode === undefined
            ? undefined
            : formatBookCitationLabel(
                  t,
                  {
                      title: sermon?.title ?? segment?.title ?? (note && getNoteTitle(note)) ?? '',
                      sermonId:
                          sermon?.sermonId ??
                          segment?.sermonId ??
                          (note && getNoteSermonId(note)) ??
                          '',
                  },
                  languageCode,
                  i18n.language,
                  note && formatNoteLocator(note, languageCode),
              );
    const className = ['book-citation', label && 'book-citation--readable']
        .filter(Boolean)
        .join(' ');
    const content =
        label && children ? (
            <span className="book-citation__source" aria-hidden="true">
                {children}
            </span>
        ) : (
            children
        );

    if (!sermon) {
        return (
            <span
                className={`${className} book-citation--unavailable`}
                data-label={label}
                data-footnote={footnote?.n}
                role={label ? 'note' : undefined}
                aria-label={label}
                title={t("Cette prédication n'est pas dans la bibliothèque")}
            >
                {content}
            </span>
        );
    }

    const openSermon = () => open(sermon, paragraph);
    return (
        <a
            className={className}
            data-label={label}
            data-footnote={footnote?.n}
            aria-label={label}
            role="link"
            tabIndex={0}
            title={t('Ouvrir la prédication « {{title}} »', { title: sermon.title })}
            onClick={openSermon}
            onKeyDown={activateOnEnter(openSermon)}
        >
            {content}
        </a>
    );
}

function BookSegment({ segment, children }: { segment: BookMarkupSegment; children: ReactNode }) {
    switch (segment.type) {
        case 'text':
            return <>{children}</>;
        case 'emphasis':
            return <strong className="book-emphasis">{children}</strong>;
        case 'scripture':
            return (
                <span className="book-scripture">
                    {segment.emphasis ? (
                        <strong className="book-emphasis">{children}</strong>
                    ) : (
                        children
                    )}
                </span>
            );
        case 'citation':
            return <BookCitationLink segment={segment}>{children}</BookCitationLink>;
    }
}

interface InlineMark {
    offset: number;
    key: string;
    node: ReactNode;
}

function collectInlineMarks(
    marks: BookParagraphMarks | undefined,
    citedFootnotes: Set<BookFootnote>,
) {
    if (!marks?.reference) return [];
    const inline: InlineMark[] = [
        ...marks.reference.pageBreaks.map((pageBreak) => ({
            offset: pageBreak.offset,
            key: `page-${pageBreak.offset}`,
            node: <BookPageBreakMark page={pageBreak.page} />,
        })),
        ...marks.reference.footnotes
            .filter((footnote) => !citedFootnotes.has(footnote) && marks.notes.has(footnote.n))
            .map((footnote) => ({
                offset: footnote.end,
                key: `footnote-${footnote.n}-${footnote.end}`,
                node: (
                    <BookCitationLink
                        footnote={footnote}
                        note={marks.notes.get(footnote.n)}
                        languageCode={marks.languageCode}
                    />
                ),
            })),
    ];
    return inline.sort((a, b) => a.offset - b.offset);
}

function findCitationFootnote(
    marks: BookParagraphMarks | undefined,
    start: number,
    end: number,
): BookFootnote | undefined {
    return marks?.reference?.footnotes.find(
        (footnote) => footnote.start === start && footnote.end === end,
    );
}

/**
 * Renders only each segment's `text`, so the DOM text is the plain text that highlight, search
 * and read-aloud offsets index into. Page turns and footnotes without a citation are inserted as
 * empty elements.
 */
export function BookMarkupContent<R extends OffsetRange>({
    segments,
    marks,
    ranges,
    renderRanges,
}: {
    segments: BookMarkupSegment[];
    marks?: BookParagraphMarks;
    ranges: R[];
    renderRanges: (text: string, ranges: R[]) => ReactNode;
}) {
    const renderText = (text: string, start: number) => {
        const pieceRanges = clipRangesToSegment(ranges, start, start + text.length);
        return pieceRanges.length > 0 ? renderRanges(text, pieceRanges) : text;
    };

    const bounds = segments.reduce<number[]>(
        (offsets, segment) => [...offsets, offsets[offsets.length - 1] + segment.text.length],
        [0],
    );
    const citedFootnotes = new Set(
        segments.flatMap((segment, index) => {
            const footnote =
                segment.type === 'citation'
                    ? findCitationFootnote(marks, bounds[index], bounds[index + 1])
                    : undefined;
            return footnote ? [footnote] : [];
        }),
    );
    const pending = collectInlineMarks(marks, citedFootnotes);
    const out: ReactNode[] = [];
    const emitMarksUpTo = (offset: number) => {
        while (pending.length > 0 && pending[0].offset <= offset) {
            const mark = pending.shift()!;
            out.push(<span key={mark.key}>{mark.node}</span>);
        }
    };

    segments.forEach((segment, index) => {
        const start = bounds[index];
        const end = bounds[index + 1];
        emitMarksUpTo(start);
        if (segment.type === 'citation') {
            const footnote = findCitationFootnote(marks, start, end);
            out.push(
                <BookCitationLink
                    key={`segment-${index}`}
                    segment={segment}
                    footnote={footnote}
                    note={
                        footnote
                            ? marks?.notes.get(footnote.n)
                            : marks && findSoleNoteFor(marks.notes.values(), segment.sermonId)
                    }
                    languageCode={marks?.languageCode}
                >
                    {renderText(segment.text, start)}
                </BookCitationLink>,
            );
            return;
        }
        const cuts = [
            start,
            ...pending
                .filter((mark) => mark.offset > start && mark.offset < end)
                .map((m) => m.offset),
            end,
        ];
        const pieces: ReactNode[] = [];
        for (let piece = 0; piece < cuts.length - 1; piece++) {
            if (piece > 0) {
                while (pending.length > 0 && pending[0].offset <= cuts[piece]) {
                    const mark = pending.shift()!;
                    pieces.push(<span key={mark.key}>{mark.node}</span>);
                }
            }
            pieces.push(
                <span key={`piece-${piece}`}>
                    {renderText(
                        segment.text.slice(cuts[piece] - start, cuts[piece + 1] - start),
                        cuts[piece],
                    )}
                </span>,
            );
        }
        out.push(
            <BookSegment key={`segment-${index}`} segment={segment}>
                {pieces.length === 1 ? renderText(segment.text, start) : pieces}
            </BookSegment>,
        );
    });
    emitMarksUpTo(Number.MAX_SAFE_INTEGER);
    return <>{out}</>;
}
