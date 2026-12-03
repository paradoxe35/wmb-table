// @vitest-environment jsdom
import { cleanup, render, waitFor } from '@testing-library/react';
import { Reorder } from 'framer-motion';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BookTab, DocumentTab } from '@shared/types';
import TabItem from '@renderer/components/document-tabs/tab-item';
import { useTtsStore } from '@renderer/stores/tts.store';
import { CHURCH_AGES_CHAPTERS, CHURCH_AGES_FR } from '../../../helpers/renderer-books';

const bookTab = (overrides: Partial<BookTab> = {}): BookTab => ({
    type: 'book',
    title: 'L’Âge De L’Église D’Éphèse',
    documentId: '1:3',
    bookId: 1,
    bookChapter: 3,
    bookLanguageCode: 'fr',
    active: true,
    ...overrides,
});

function renderTab(tab: DocumentTab) {
    return render(
        <Reorder.Group axis="x" values={[tab]} onReorder={() => undefined} as="div">
            <TabItem
                tab={tab}
                isActive={tab.active}
                onActivate={() => undefined}
                onRemove={() => undefined}
                contextMenuItems={[]}
            />
        </Reorder.Group>,
    );
}

const marker = () => document.querySelector('.chrome-tab-book-marker');
const tabTitle = () => document.querySelector('.chrome-tab-title')?.textContent;
const tooltip = () => document.querySelector('.chrome-tab')?.getAttribute('title');

beforeEach(() => {
    (window as unknown as { api: unknown }).api = {
        books: {
            getChapters: vi.fn(async () => CHURCH_AGES_CHAPTERS),
            getBooks: vi.fn(async () => [CHURCH_AGES_FR]),
        },
    };
});

afterEach(() => {
    cleanup();
    useTtsStore.setState({ documentKey: null, status: 'idle' });
});

describe('book tab', () => {
    it('leads with the chapter number marker, then the chapter title alone', async () => {
        renderTab(bookTab());
        await waitFor(() => expect(marker()?.textContent).toBe('3'));
        expect(tabTitle()).toBe('L’Âge De L’Église D’Éphèse');
        expect(document.querySelector('.chrome-tab-favicon')).toBeNull();
    });

    it('marks the active tab with the stronger neutral marker, an inactive one without', async () => {
        const view = renderTab(bookTab());
        await waitFor(() => expect(marker()?.textContent).toBe('3'));
        expect(marker()?.classList.contains('book-chapter-marker')).toBe(true);
        expect(marker()?.classList.contains('book-chapter-marker--active')).toBe(true);

        view.unmount();
        renderTab(bookTab({ active: false }));
        await waitFor(() => expect(marker()?.textContent).toBe('3'));
        expect(marker()?.classList.contains('book-chapter-marker--active')).toBe(false);
    });

    it('marks the Introduction with the picker bullet', async () => {
        renderTab(bookTab({ bookChapter: 0, documentId: '1:0', title: 'Introduction' }));
        await waitFor(() => expect(marker()?.textContent).toBe('•'));
        expect(tabTitle()).toBe('Introduction');
    });

    it('names the chapter and the book in the tooltip', async () => {
        renderTab(bookTab());
        await waitFor(() =>
            expect(tooltip()).toBe(
                'Chapitre 3 · L’Âge De L’Église D’Éphèse — Exposé Des Sept Âges De L’Église',
            ),
        );
    });

    it('moves the marker and the title with the next chapter', async () => {
        const view = renderTab(bookTab());
        await waitFor(() => expect(marker()?.textContent).toBe('3'));
        const next = bookTab({ bookChapter: 10, documentId: '1:10', title: 'Résumé Des Âges' });
        view.rerender(
            <Reorder.Group axis="x" values={[next]} onReorder={() => undefined} as="div">
                <TabItem
                    tab={next}
                    isActive
                    onActivate={() => undefined}
                    onRemove={() => undefined}
                    contextMenuItems={[]}
                />
            </Reorder.Group>,
        );
        expect(marker()?.textContent).toBe('10');
        expect(tabTitle()).toBe('Résumé Des Âges');
        expect(tooltip()).toBe('Chapitre 10 · Résumé Des Âges — Exposé Des Sept Âges De L’Église');
    });

    it('shows the book icon until the chapter list has loaded, or when it fails', async () => {
        (window as unknown as { api: { books: { getChapters: unknown } } }).api.books.getChapters =
            vi.fn(async () => {
                throw new Error('no catalogue');
            });
        renderTab(bookTab({ bookId: 99, documentId: '99:3' }));
        await new Promise((resolve) => setTimeout(resolve, 20));
        expect(marker()).toBeNull();
        expect(document.querySelector('.chrome-tab-favicon .anticon-read')).not.toBeNull();
        expect(tooltip()).toBe('L’Âge De L’Église D’Éphèse');
    });

    it('gives the marker place to the speaker while the chapter is read aloud', async () => {
        useTtsStore.setState({ documentKey: 'book:fr:1:3', status: 'playing' });
        renderTab(bookTab());
        await waitFor(() => expect(tooltip()).toContain('Chapitre 3'));
        expect(marker()).toBeNull();
        expect(document.querySelector('.chrome-tab-favicon .anticon-sound')).not.toBeNull();
    });
});
