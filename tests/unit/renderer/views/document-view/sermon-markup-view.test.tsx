// @vitest-environment jsdom
import type { ComponentProps } from 'react';
import { cleanup, render, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import '@renderer/i18n';
import type { MenuProps } from 'antd';
import { buildSermonDocumentIdentity, type HighlightItem } from '@shared/types';
import { CHILD_PARENT_WINDOW_EVENT, DOCUMENT_CONTAINER_ID } from '@renderer/utils/events';
import { useContextMenuItems } from '@renderer/views/document-view/hooks';
import SermonParagraphView from '@renderer/views/document-view/sermon-paragraph';
import {
    toSavedSermonRanges,
    toSermonDocumentParagraphs,
    toShownSermonHighlights,
} from '@renderer/lib/sermon-display';

// Paragraph 1 of the English 47-0412, with a note as the pack writes it.
const MARKUP =
    'Hebrews 11:\n^Now faith is the substance of things hoped for,^ ~[Congregation says, “^Amen^.”—Ed.]~ *Faith* is.';
const identity = buildSermonDocumentIdentity('47-0412', 0, 'en');
const [paragraph] = toSermonDocumentParagraphs([
    { paragraphIndex: 1, translationId: 0, sermonId: 0, content: MARKUP },
]);

function savedHighlight(words: string): HighlightItem {
    const start = MARKUP.indexOf(words);
    return {
        id: words,
        groupId: words,
        documentTitle: 'Faith Is The Substance',
        documentIdentity: identity,
        paragraphIndex: 1,
        startOffset: start,
        endOffset: start + words.length,
        textSnippet: words,
        color: '#ffeb3b',
        languageCode: 'en',
        createdAt: new Date(0),
        updatedAt: new Date(0),
    };
}

function renderParagraph(
    highlights: HighlightItem[] = [],
    props: Partial<ComponentProps<typeof SermonParagraphView>> = {},
) {
    const shown = toShownSermonHighlights([paragraph], new Map([[1, highlights]]));
    return render(
        <div id={DOCUMENT_CONTAINER_ID}>
            <SermonParagraphView
                paragraph={paragraph}
                search={null}
                highlights={shown.get(1)}
                {...props}
            />
        </div>,
    );
}

function shownRange(words: string): { start: number; end: number } {
    const start = paragraph.content.indexOf(words);
    return { start, end: start + words.length };
}

function markEdges(container: HTMLElement, selector: string) {
    return [...container.querySelectorAll<HTMLElement>(selector)].map((mark) => ({
        text: mark.textContent,
        joinsPrevious: mark.classList.contains('mark--joins-previous'),
        joinsNext: mark.classList.contains('mark--joins-next'),
    }));
}

const SENTENCE_OVER_THREE_PIECES = 'hoped for, [Congregation says, “Amen.”—Ed.]';
const PIECES_OF_THE_SENTENCE = [
    { text: 'hoped for,', joinsPrevious: false, joinsNext: true },
    { text: ' [Congregation says, “', joinsPrevious: true, joinsNext: true },
    { text: 'Amen', joinsPrevious: true, joinsNext: true },
    { text: '.”—Ed.]', joinsPrevious: true, joinsNext: false },
];

afterEach(() => {
    cleanup();
    window.getSelection()?.removeAllRanges();
});

describe('a sermon paragraph with markup', () => {
    it('shows the text without markers, Scripture and emphasis styled as in books', () => {
        const { container } = renderParagraph();
        const content = container.querySelector('.paragraph-content')!;

        expect(content.textContent).toBe(
            'Hebrews 11:\nNow faith is the substance of things hoped for, [Congregation says, “Amen.”—Ed.] Faith is.',
        );
        expect(
            [...content.querySelectorAll('.book-scripture')].map((node) => node.textContent),
        ).toEqual(['Now faith is the substance of things hoped for,', 'Amen']);
        expect(content.querySelector('.book-emphasis')?.textContent).toBe('Faith');
    });

    it('shows a sermon citation as the pack writes it, unlike a book', () => {
        const [cited] = toSermonDocumentParagraphs([
            {
                paragraphIndex: 2,
                translationId: 0,
                sermonId: 0,
                content: 'As I said ~[The Token - 63-0901M]~ here.',
            },
        ]);
        const { container } = render(
            <div id={DOCUMENT_CONTAINER_ID}>
                <SermonParagraphView paragraph={cited} search={null} />
            </div>,
        );
        const citation = container.querySelector('.book-citation')!;
        expect(citation.textContent).toBe('[The Token - 63-0901M]');
        expect(citation.hasAttribute('data-label')).toBe(false);
        expect(citation.querySelector('.book-citation__source')).toBeNull();
    });

    it('marks a highlight saved on the raw paragraph on the same words', () => {
        const { container } = renderParagraph([
            savedHighlight('substance of things hoped for,^ ~[Congregation'),
            savedHighlight('*Faith*'),
        ]);

        expect([...container.querySelectorAll('mark')].map((mark) => mark.textContent)).toEqual([
            'substance of things hoped for,',
            ' [Congregation',
            'Faith',
        ]);
    });
});

describe('a highlight over several markup pieces', () => {
    it('reads as one sentence: only its first and last piece have rounded ends', () => {
        const { container } = renderParagraph([], {
            ttsHighlight: {
                isActive: true,
                highlightRange: shownRange(SENTENCE_OVER_THREE_PIECES),
            },
        });

        expect(markEdges(container, 'mark.tts-active-sentence')).toEqual(PIECES_OF_THE_SENTENCE);
    });

    it('joins the pieces of a search hit and of a saved highlight the same way', () => {
        const range = shownRange(SENTENCE_OVER_THREE_PIECES);
        const search = {
            term: SENTENCE_OVER_THREE_PIECES,
            mode: 'exact' as const,
            matchedParagraphIndices: [1],
            highlightsByParagraph: new Map([[1, [range]]]),
        };
        const searched = renderParagraph([], { search });
        expect(markEdges(searched.container, 'mark')).toEqual(PIECES_OF_THE_SENTENCE);
        cleanup();

        const saved = renderParagraph([
            savedHighlight('hoped for,^ ~[Congregation says, “^Amen^.”—Ed.]~'),
        ]);
        expect(markEdges(saved.container, 'mark')).toEqual(PIECES_OF_THE_SENTENCE);
    });

    it('keeps a highlight inside one piece rounded at both ends', () => {
        const { container } = renderParagraph([], {
            ttsHighlight: { isActive: true, highlightRange: shownRange('substance') },
        });

        expect(markEdges(container, 'mark.tts-active-sentence')).toEqual([
            { text: 'substance', joinsPrevious: false, joinsNext: false },
        ]);
    });
});

describe('a question of the older French translation', () => {
    const SHP_QUESTION =
        'Genèse 2.7.\n%1. Quelle est la différence entre le premier et le second  homme?%';
    const [shp] = toSermonDocumentParagraphs([
        { paragraphIndex: 78, translationId: 2, sermonId: 0, content: SHP_QUESTION },
    ]);

    it('is shown in bold without its percent signs, with an older highlight on the same words', () => {
        const start = SHP_QUESTION.indexOf('%1. Quelle');
        const [highlight] = toShownSermonHighlights(
            [shp],
            new Map([
                [
                    78,
                    [
                        {
                            ...savedHighlight('Faith'),
                            paragraphIndex: 78,
                            startOffset: start,
                            endOffset: start + '%1. Quelle est'.length,
                        },
                    ],
                ],
            ]),
        ).get(78)!;
        const { container } = render(
            <SermonParagraphView paragraph={shp} search={null} highlights={[highlight]} />,
        );

        expect(container.querySelector('.paragraph-content')!.textContent).toBe(
            'Genèse 2.7.\n1. Quelle est la différence entre le premier et le second  homme?',
        );
        expect(container.querySelector('.book-emphasis')!.textContent).toBe(
            '1. Quelle est la différence entre le premier et le second  homme?',
        );
        expect(container.querySelector('mark')!.textContent).toBe('1. Quelle est');
    });
});

describe('highlighting a selection of a sermon paragraph', () => {
    function selectShownWords(container: HTMLElement, words: string): void {
        const content = container.querySelector('.paragraph-content')!;
        const walker = document.createTreeWalker(content, NodeFilter.SHOW_TEXT);
        const range = document.createRange();
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
            const index = node.textContent!.indexOf(words);
            if (index >= 0) {
                range.setStart(node, index);
                range.setEnd(node, index + words.length);
                break;
            }
        }
        window.getSelection()!.removeAllRanges();
        window.getSelection()!.addRange(range);
    }

    it('saves the highlight on the raw paragraph, so it shows on the same words', () => {
        const { container } = renderParagraph();
        selectShownWords(container, 'faith is the substance');

        const { result } = renderHook(() =>
            useContextMenuItems(
                {
                    documentTitle: 'Faith Is The Substance',
                    documentIdentity: identity,
                    languageCode: 'en',
                    paragraphs: [paragraph],
                    toSavedRanges: (ranges) => toSavedSermonRanges([paragraph], ranges),
                },
                { current: null },
            ),
        );
        const listener = vi.fn();
        window.addEventListener(CHILD_PARENT_WINDOW_EVENT.openHighlightModal, listener);
        const items = result.current as NonNullable<MenuProps['items']>;
        const highlight = items.find((item) => item?.key === 'highlight-text') as {
            onClick: () => void;
        };
        highlight.onClick();
        window.removeEventListener(CHILD_PARENT_WINDOW_EVENT.openHighlightModal, listener);

        const detail = (listener.mock.calls[0][0] as CustomEvent).detail;
        const [saved] = detail.paragraphs;
        expect(MARKUP.slice(saved.startOffset, saved.endOffset)).toBe('faith is the substance');
        expect(detail.textSnippet).toBe('faith is the substance');
    });
});
