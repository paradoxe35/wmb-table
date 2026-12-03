// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import '@renderer/i18n';
import type { MenuProps } from 'antd';
import type { BibleBook, BibleDocumentIdentity } from '@shared/types';
import { CHILD_PARENT_WINDOW_EVENT } from '@renderer/utils/events';
import { useContextMenuItems } from '@renderer/views/document-view/hooks';

type Item = { key: string; onClick?: () => void };

const identity: BibleDocumentIdentity = {
    documentType: 'bible',
    bibleBook: '43N',
    bibleChapter: '3',
    bibleVersionAbbreviation: 'LSG',
};
const verse: BibleBook = {
    id: '43N-3-16',
    bookName: 'Jean',
    book: '43N',
    testament: 'N',
    chapter: '3',
    verse: '16',
    content: "Car Dieu a tant aimé le monde qu'il a donné son Fils unique.",
};

afterEach(() => {
    window.getSelection()?.removeAllRanges();
    document.body.innerHTML = '';
});

function addToSubjectFrom(target: Element) {
    const { result } = renderHook(() =>
        useContextMenuItems(
            {
                documentTitle: 'Jean 3 (LSG)',
                documentIdentity: identity,
                languageCode: 'fr',
                paragraphs: [{ paragraphIndex: 16, content: verse.content }],
            },
            { current: target },
            'bible',
            [verse],
        ),
    );
    const items = (result.current as NonNullable<MenuProps['items']>).filter(
        (item): item is Item => !!item && 'key' in item && item.type !== 'divider',
    );
    const listener = vi.fn();
    window.addEventListener(CHILD_PARENT_WINDOW_EVENT.addDocumentRefSubject, listener);
    items.find((item) => item.key === 'add-to-subject')!.onClick!();
    window.removeEventListener(CHILD_PARENT_WINDOW_EVENT.addDocumentRefSubject, listener);
    return (listener.mock.calls[0][0] as CustomEvent).detail;
}

describe('adding a Bible verse to a subject from an open chapter', () => {
    const chapter = `<p data-paragraph-index="16"><span class="paragraph-content">${verse.content}</span></p>`;

    it('sends the right-clicked verse with its Bible preview', () => {
        document.body.innerHTML = chapter;
        const detail = addToSubjectFrom(document.querySelector('.paragraph-content')!);
        expect(detail).toMatchObject({
            documentTitle: 'Jean 3 (LSG)',
            documentPreview: { kind: 'bible-verse', bibleVerse: verse },
            textContent: verse.content,
            documentReference: { paragraphIndex: 16, documentIdentity: identity },
        });
    });

    it('sends only the selected words of the verse', () => {
        document.body.innerHTML = chapter;
        const text = document.querySelector('.paragraph-content')!.firstChild!;
        const range = document.createRange();
        range.setStart(text, 4);
        range.setEnd(text, 25);
        window.getSelection()!.addRange(range);

        const detail = addToSubjectFrom(document.querySelector('.paragraph-content')!);
        expect(detail.textContent).toBe('Dieu a tant aimé le m');
        expect(detail.documentPreview).toEqual({ kind: 'bible-verse', bibleVerse: verse });
        expect(detail.documentReference).toMatchObject({
            paragraphIndex: 16,
            documentIdentity: identity,
        });
    });
});
