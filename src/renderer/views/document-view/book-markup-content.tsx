import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { BookMarkupSegment } from '@shared/book-markup';
import { useOpenDocumentRequest, useSermonLookup } from '@renderer/hooks';

export interface OffsetRange {
    start: number;
    end: number;
}

type CitationSegment = Extract<BookMarkupSegment, { type: 'citation' }>;

/** Cuts paragraph-wide ranges down to one segment and makes them relative to its start. */
export function clipRangesToSegment<R extends OffsetRange>(
    ranges: R[],
    segmentStart: number,
    segmentEnd: number,
): R[] {
    return ranges
        .filter((range) => range.end > segmentStart && range.start < segmentEnd)
        .map((range) => ({
            ...range,
            start: Math.max(range.start, segmentStart) - segmentStart,
            end: Math.min(range.end, segmentEnd) - segmentStart,
        }));
}

function hasTextSelection(): boolean {
    const selection = window.getSelection();
    return !!selection && !selection.isCollapsed;
}

function BookCitationLink({
    segment,
    children,
}: {
    segment: CitationSegment;
    children: ReactNode;
}) {
    const { t } = useTranslation();
    const { getSermonById } = useSermonLookup();
    const openDocumentRequest = useOpenDocumentRequest();
    const sermon = getSermonById(segment.sermonId);

    if (!sermon) {
        return (
            <span
                className="book-citation book-citation--unavailable"
                title={t("Cette prédication n'est pas dans la bibliothèque")}
            >
                {children}
            </span>
        );
    }

    const open = () => {
        if (hasTextSelection()) return;
        void openDocumentRequest({
            title: sermon.title,
            documentType: 'sermon',
            sermonId: sermon.sermonId,
            translationId: sermon.translationId,
            languageCode: sermon.languageCode,
        });
    };

    return (
        <a
            className="book-citation"
            role="link"
            tabIndex={0}
            title={t('Ouvrir la prédication « {{title}} »', { title: sermon.title })}
            onClick={open}
            onKeyDown={(event) => {
                if (event.key === 'Enter') {
                    event.preventDefault();
                    open();
                }
            }}
        >
            {children}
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

/**
 * Renders only each segment's `text`, so the DOM text is the plain text that highlight,
 * search and read-aloud offsets index into.
 */
export function BookMarkupContent<R extends OffsetRange>({
    segments,
    ranges,
    renderRanges,
}: {
    segments: BookMarkupSegment[];
    ranges: R[];
    renderRanges: (text: string, ranges: R[]) => ReactNode;
}) {
    let offset = 0;
    return (
        <>
            {segments.map((segment, index) => {
                const start = offset;
                offset += segment.text.length;
                const segmentRanges = clipRangesToSegment(ranges, start, offset);
                return (
                    <BookSegment key={index} segment={segment}>
                        {segmentRanges.length > 0
                            ? renderRanges(segment.text, segmentRanges)
                            : segment.text}
                    </BookSegment>
                );
            })}
        </>
    );
}
