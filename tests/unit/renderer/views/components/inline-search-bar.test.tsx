// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import type { BookTab } from '@shared/types';
import { getTabKey } from '@shared/types';
import { useDocumentTabsStore } from '@renderer/stores/document-tabs.store';
import { useSearchStore } from '@renderer/stores/search.store';
import InlineSearchBar from '@renderer/views/components/inline-search-bar';

const tab: BookTab = {
    type: 'book',
    title: 'L’Âge de l’Église d’Éphèse',
    documentId: '1:3',
    bookId: 1,
    bookChapter: 3,
    bookLanguageCode: 'fr',
    active: true,
};

beforeEach(() => {
    const tabKey = getTabKey(tab);
    useDocumentTabsStore.setState({ tabs: [tab], hydrated: true });
    useSearchStore.getState().openSearchBar(tabKey, true);
    useSearchStore.getState().setTotalMatches(tabKey, 22);
    useSearchStore.getState().setCurrentMatchIndex(tabKey, 0);
    useSearchStore.getState().setCurrentParagraphIndex(tabKey, 17);
});

describe('InlineSearchBar location', () => {
    it('shows the paragraph number of a sermon match', () => {
        render(<InlineSearchBar />);
        expect(screen.getByText('¶17 · 1 / 22')).toBeTruthy();
    });

    it('shows how the document cites the match instead of its internal line', () => {
        render(<InlineSearchBar describeParagraph={(line) => (line === 17 ? 'p. 65' : '')} />);
        expect(screen.getByText('p. 65 · 1 / 22')).toBeTruthy();
        expect(screen.queryByText(/¶/)).toBeNull();
    });

    it('shows only the count when the document cites nothing for that line', () => {
        render(<InlineSearchBar describeParagraph={() => ''} />);
        expect(screen.getByText('1 / 22')).toBeTruthy();
    });
});

describe('InlineSearchBar Escape', () => {
    it('closes the bar and marks the key as handled, so reading mode stays on', () => {
        useSearchStore.getState().openSearchBar(getTabKey(tab), false);
        render(<InlineSearchBar />);
        const escape = new KeyboardEvent('keydown', {
            key: 'Escape',
            bubbles: true,
            cancelable: true,
        });

        screen.getByRole('textbox').dispatchEvent(escape);

        expect(escape.defaultPrevented).toBe(true);
        expect(useSearchStore.getState().searchUiByTab[getTabKey(tab)]?.searchBarOpen).toBe(false);
    });
});
