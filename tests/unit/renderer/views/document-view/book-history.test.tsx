// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BookTab } from '@shared/types';
import { buildBookDocumentIdentity } from '@shared/types';
import { useAppStore } from '@renderer/stores/app.store';
import { useDocumentTabsStore } from '@renderer/stores/document-tabs.store';

vi.mock('@renderer/components/document-tabs', () => ({ default: () => null }));
vi.mock('@renderer/views/document-view/similar-sermons-modal', () => ({ default: () => null }));
vi.mock('@renderer/views/document-view/bible-tts-continuation', () => ({
    useBibleTtsContinuation: () => undefined,
}));
vi.mock('@renderer/views/document-view/book-document-view', () => ({
    default: () => <div>book view</div>,
}));
vi.mock('@renderer/views/document-view/sermon-document-view', () => ({
    default: () => <div>sermon view</div>,
}));

const { default: DocumentView } = await import('@renderer/views/document-view/document-view');

const stoneInEnglish: BookTab = {
    type: 'book',
    title: 'Spiritual Building Stones — Stone 6',
    documentId: '2:5',
    bookId: 2,
    bookChapter: 5,
    bookLanguageCode: 'en',
    active: true,
};

let addHistoryEntry: ReturnType<typeof vi.fn>;

beforeEach(() => {
    addHistoryEntry = vi.fn(async () => undefined);
    (window as unknown as { api: unknown }).api = { app: { addHistoryEntry } };
    useAppStore.setState({ contentLanguage: 'fr', mainView: 'document', readingMode: false });
    useDocumentTabsStore.setState({ tabs: [stoneInEnglish] });
});

afterEach(() => {
    cleanup();
});

describe('DocumentView with a book tab', () => {
    it('shows the book view', () => {
        render(<DocumentView />);
        screen.getByText('book view');
    });

    it('records the chapter in the library language history, even when shown in English', async () => {
        render(<DocumentView />);
        await waitFor(() => expect(addHistoryEntry).toHaveBeenCalledTimes(1));
        expect(addHistoryEntry).toHaveBeenCalledWith('fr', {
            documentTitle: 'Spiritual Building Stones — Stone 6',
            documentIdentity: buildBookDocumentIdentity(2, 5, 'en'),
        });
    });
});
