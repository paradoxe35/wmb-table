import React, { memo, useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Dropdown, message, Tooltip } from 'antd';
import type { MenuProps } from 'antd';
import { getHighlightRanges } from '@renderer/utils/searchable';
import { HIGHLIGHT_EVENT } from '@renderer/utils/events';
import { hexToRgba } from '@renderer/utils/functions';
import type { SearchHighlightState } from './hooks';
import type { SermonParagraph as SermonParagraphType, HighlightItem } from '@shared/types';
import type { BookMarkupSegment } from '@shared/book-markup';
import type { BookParagraphMarks } from '@renderer/lib/book-display';
import { BookMarkupContent } from './book-markup-content';
import { BookPageLabel } from './book-page-marks';
import { getDisplayNumber, type CopyParagraph } from './copy-format';

export type DocumentParagraph = Pick<SermonParagraphType, 'paragraphIndex' | 'content'> &
    Pick<CopyParagraph, 'displayNumber'> & {
        /** Book or sermon markup; joined, the segments' text is exactly `content`. */
        segments?: BookMarkupSegment[];
        variant?: 'heading' | 'epigraph';
        book?: BookParagraphMarks;
    };

interface HighlightRange {
    start: number;
    end: number;
    color: string;
    comment?: string;
    highlightId?: string;
    type: 'search' | 'persistent' | 'tts';
    joinsPrevious?: boolean;
    joinsNext?: boolean;
}

function markClassName(range: HighlightRange, ...classNames: (string | false)[]): string {
    return [
        ...classNames,
        range.joinsPrevious && 'mark--joins-previous',
        range.joinsNext && 'mark--joins-next',
    ]
        .filter(Boolean)
        .join(' ');
}

function mergeRanges(
    searchRanges: HighlightRange[],
    persistentRanges: HighlightRange[],
): HighlightRange[] {
    const all = [...searchRanges, ...persistentRanges];
    all.sort((a, b) => a.start - b.start || a.end - b.end);
    return all;
}

// ---------------------------------------------------------------------------
// Persistent highlight with context menu to delete
// ---------------------------------------------------------------------------

function PersistentHighlight({
    text,
    color,
    comment,
    highlightId,
    reactKey,
    className,
}: {
    text: string;
    color: string;
    comment?: string;
    highlightId?: string;
    reactKey: string;
    className: string;
}) {
    const { t } = useTranslation();
    const [menuOpen, setMenuOpen] = useState(false);
    const handleDelete = useCallback(async () => {
        if (!highlightId) return;
        try {
            await window.api.highlights.delete(highlightId);
            window.dispatchEvent(new Event(HIGHLIGHT_EVENT.highlightsUpdated));
            message.success(t('Surlignage supprimé'));
        } catch {
            message.error(t('Erreur lors de la suppression'));
        }
    }, [highlightId, t]);

    const menuItems: MenuProps['items'] = [
        ...(comment
            ? [
                  {
                      key: 'comment',
                      label: comment,
                      disabled: true,
                      style: {
                          fontSize: 'var(--fs-rel-xl)',
                          fontStyle: 'italic',
                          whiteSpace: 'normal' as const,
                          maxWidth: 250,
                      },
                  },
                  { type: 'divider' as const, key: 'divider' },
              ]
            : []),
        {
            key: 'delete',
            label: t('Supprimer le surlignage'),
            danger: true,
            onClick: handleDelete,
        },
    ];

    const stopPropagation = useCallback((e: React.MouseEvent) => {
        e.stopPropagation();
    }, []);
    const handleOpenChange = useCallback((open: boolean) => {
        setMenuOpen(open);
    }, []);

    const bgColor = hexToRgba(color, 0.4);

    const markEl = (
        <mark
            key={reactKey}
            className={className || undefined}
            style={{
                backgroundColor: bgColor,
                cursor: 'pointer',
            }}
        >
            {text}
        </mark>
    );

    const wrapped = comment ? (
        <Tooltip open={menuOpen ? false : undefined} title={comment}>
            {markEl}
        </Tooltip>
    ) : (
        markEl
    );

    return (
        <span key={`dd-${reactKey}`} onContextMenu={stopPropagation}>
            <Dropdown
                menu={{ items: menuItems }}
                onOpenChange={handleOpenChange}
                trigger={['contextMenu']}
            >
                {wrapped}
            </Dropdown>
        </span>
    );
}

// ---------------------------------------------------------------------------
// Render ranges
// ---------------------------------------------------------------------------

function renderWithRanges(
    content: string,
    ranges: HighlightRange[],
    activeSearch = false,
): (string | React.ReactElement)[] {
    if (ranges.length === 0) return [content];

    const result: (string | React.ReactElement)[] = [];
    let lastIndex = 0;

    for (let i = 0; i < ranges.length; i++) {
        const range = ranges[i];
        const start = Math.max(range.start, lastIndex);
        const end = range.end;
        if (start >= end) continue;

        if (start > lastIndex) {
            result.push(content.slice(lastIndex, start));
        }

        const text = content.slice(start, end);
        if (range.type === 'tts') {
            result.push(
                <mark key={`tts-${i}`} className={markClassName(range, 'tts-active-sentence')}>
                    {text}
                </mark>,
            );
        } else if (range.type === 'search') {
            result.push(
                <mark
                    key={`s-${i}`}
                    className={markClassName(range, activeSearch && 'mark-current') || undefined}
                >
                    {text}
                </mark>,
            );
        } else {
            result.push(
                <PersistentHighlight
                    key={`h-${i}`}
                    reactKey={`h-${i}`}
                    text={text}
                    color={range.color}
                    comment={range.comment}
                    highlightId={range.highlightId}
                    className={markClassName(range)}
                />,
            );
        }
        lastIndex = end;
    }

    if (lastIndex < content.length) {
        result.push(content.slice(lastIndex));
    }

    return result;
}

// ---------------------------------------------------------------------------
// Paragraph view
// ---------------------------------------------------------------------------

const SermonParagraphView = memo(function SermonParagraphView({
    paragraph,
    search,
    isActiveMatch,
    highlights,
    ttsHighlight,
}: {
    paragraph: DocumentParagraph;
    search: SearchHighlightState | null;
    isActiveMatch?: boolean;
    highlights?: HighlightItem[];
    ttsHighlight?: { isActive: boolean; highlightRange: { start: number; end: number } | null };
}) {
    const paragraphContent = paragraph.content;
    const paragraphIndex = paragraph.paragraphIndex;
    const segments = paragraph.segments;
    const book = paragraph.book;

    const renderedContent = useMemo(() => {
        const searchRanges: HighlightRange[] = [];
        const persistentRanges: HighlightRange[] = [];
        const ttsRanges: HighlightRange[] = [];

        if (ttsHighlight?.isActive && ttsHighlight.highlightRange) {
            ttsRanges.push({
                start: ttsHighlight.highlightRange.start,
                end: Math.min(ttsHighlight.highlightRange.end, paragraphContent.length),
                color: '',
                type: 'tts',
            });
        }

        if (search) {
            const paragraphSearchRanges =
                search.highlightsByParagraph.get(paragraphIndex) ??
                getHighlightRanges(paragraphContent, search.term, search.mode);

            for (const r of paragraphSearchRanges) {
                searchRanges.push({ start: r.start, end: r.end, color: '', type: 'search' });
            }
        }

        // Build persistent highlight ranges
        if (highlights?.length) {
            for (const h of highlights) {
                persistentRanges.push({
                    start: h.startOffset,
                    end: Math.min(h.endOffset, paragraphContent.length),
                    color: h.color,
                    comment: h.comment,
                    highlightId: h.id,
                    type: 'persistent',
                });
            }
        }

        const allRanges = mergeRanges(searchRanges, [...persistentRanges, ...ttsRanges]);
        if (segments) {
            return (
                <BookMarkupContent
                    segments={segments}
                    marks={book}
                    ranges={allRanges}
                    renderRanges={(text, ranges) => renderWithRanges(text, ranges, isActiveMatch)}
                />
            );
        }
        if (allRanges.length === 0) {
            return paragraphContent;
        }

        return renderWithRanges(paragraphContent, allRanges, isActiveMatch);
    }, [
        paragraphContent,
        paragraphIndex,
        segments,
        book,
        search,
        highlights,
        ttsHighlight,
        isActiveMatch,
    ]);

    const className = [
        'sermon-paragraph',
        paragraph.variant && `sermon-paragraph--${paragraph.variant}`,
        book && 'sermon-paragraph--book',
        book?.reference?.paragraphNumber && 'sermon-paragraph--numbered',
        ttsHighlight?.isActive && 'tts-active-paragraph',
    ]
        .filter(Boolean)
        .join(' ');

    return (
        <p
            data-paragraph-index={paragraphIndex}
            className={className}
            {...(paragraph.variant === 'heading' ? { role: 'heading', 'aria-level': 3 } : {})}
        >
            <span className="line-number">{getDisplayNumber(paragraph)}</span>
            {book?.reference?.pageStart && book.reference.page && (
                <BookPageLabel languageCode={book.languageCode} page={book.reference.page} />
            )}
            <span className="paragraph-content">{renderedContent}</span>
        </p>
    );
});

export default SermonParagraphView;
