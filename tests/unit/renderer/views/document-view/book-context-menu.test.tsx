// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import '@renderer/i18n';
import type { MenuProps } from 'antd';
import { buildBookDocumentIdentity } from '@shared/types';
import { CHILD_PARENT_WINDOW_EVENT } from '@renderer/utils/events';
import { useContextMenuItems } from '@renderer/views/document-view/hooks';
import { clipRangesToSegment } from '@renderer/views/document-view/book-markup-content';

type Item = { key: string; onClick?: () => void };

const identity = buildBookDocumentIdentity(2, 5, 'en');
const paragraphs = [{ paragraphIndex: 4, content: 'But God has to restore.' }];

afterEach(() => {
    document.body.innerHTML = '';
});

function menuFor(target: Element) {
    const { result } = renderHook(() =>
        useContextMenuItems(
            {
                documentTitle: 'Spiritual Building Stones, Spiritual Building Stone 6',
                documentIdentity: identity,
                languageCode: 'en',
                paragraphs,
            },
            { current: target },
            'book',
        ),
    );
    return (result.current as NonNullable<MenuProps['items']>).filter(
        (item): item is Item => !!item && 'key' in item && item.type !== 'divider',
    );
}

describe('book context menu', () => {
    it('offers copy, highlight, subject and note, and nothing sermon-only', () => {
        document.body.innerHTML = '<p data-paragraph-index="4"><span>x</span></p>';
        const keys = menuFor(document.querySelector('span')!).map((item) => item.key);
        expect(keys).toEqual(['copy-text', 'highlight-text', 'add-to-subject', 'add-to-note']);
    });

    it('refers to the book line in the book language when adding to a subject', () => {
        document.body.innerHTML = '<p data-paragraph-index="4"><span>x</span></p>';
        const listener = vi.fn();
        window.addEventListener(CHILD_PARENT_WINDOW_EVENT.addDocumentRefSubject, listener);
        menuFor(document.querySelector('span')!).find((item) => item.key === 'add-to-subject')!
            .onClick!();
        window.removeEventListener(CHILD_PARENT_WINDOW_EVENT.addDocumentRefSubject, listener);

        const detail = (listener.mock.calls[0][0] as CustomEvent).detail;
        expect(detail).toMatchObject({
            documentTitle: 'Spiritual Building Stones, Spiritual Building Stone 6',
            textContent: 'But God has to restore.',
            documentReference: {
                kind: 'paragraph',
                paragraphIndex: 4,
                languageCode: 'en',
                documentIdentity: identity,
            },
        });
    });
});

describe('clipRangesToSegment', () => {
    const ranges = [
        { start: 2, end: 6, tag: 'a' },
        { start: 8, end: 12, tag: 'b' },
    ];

    it('keeps the part of each range inside the segment, relative to its start', () => {
        expect(clipRangesToSegment(ranges, 4, 10)).toEqual([
            { start: 0, end: 2, tag: 'a', joinsPrevious: true, joinsNext: false },
            { start: 4, end: 6, tag: 'b', joinsPrevious: false, joinsNext: true },
        ]);
    });

    it('tells whether a range goes on before or after the segment', () => {
        expect(clipRangesToSegment(ranges, 2, 6)).toEqual([
            { start: 0, end: 4, tag: 'a', joinsPrevious: false, joinsNext: false },
        ]);
        expect(clipRangesToSegment(ranges, 3, 5)).toEqual([
            { start: 0, end: 2, tag: 'a', joinsPrevious: true, joinsNext: true },
        ]);
    });

    it('drops ranges that only touch the segment edge', () => {
        expect(clipRangesToSegment(ranges, 6, 8)).toEqual([]);
        expect(clipRangesToSegment(ranges, 12, 20)).toEqual([]);
    });
});
