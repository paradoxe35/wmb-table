// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { BookTab, DocumentTab } from '@shared/types';
import { getTabKey } from '@shared/types';
import { useAppStore } from '@renderer/stores/app.store';
import { selectActiveBookTab, useDocumentTabsStore } from '@renderer/stores/document-tabs.store';
import {
    SIDEBAR_PANEL_TABS,
    useSidebarDocumentsStore,
} from '@renderer/stores/sidebar-documents.store';
import { useOpenDocumentRequest } from '@renderer/hooks';
import {
    readingPositionKeyForDocumentKey,
    readingPositionKeyForTab,
} from '@renderer/views/document-view/hooks/finished-reading';
import { resolveBookScrollPersistence } from '@renderer/views/document-view/hooks';

const chapterThree: BookTab = {
    type: 'book',
    title: 'Exposé — Chapitre 3',
    documentId: '1:3',
    bookId: 1,
    bookChapter: 3,
    bookLanguageCode: 'fr',
    active: true,
};

const tabs = () => useDocumentTabsStore.getState().tabs;

beforeEach(() => {
    useDocumentTabsStore.setState({ tabs: [], hydrated: true });
    useAppStore.setState({ mainView: 'options', maxTabs: 10, rememberReadingPosition: true });
});

afterEach(() => {
    localStorage.clear();
});

describe('useOpenDocumentRequest for a book', () => {
    it('opens a book tab and shows the document view', async () => {
        const { result } = renderHook(() => useOpenDocumentRequest());
        await act(() =>
            result.current({
                title: 'Exposé — Chapitre 3',
                documentType: 'book',
                bookId: 1,
                bookChapter: 3,
                bookLanguageCode: 'fr',
            }),
        );

        expect(tabs()).toEqual([{ ...chapterThree, active: true }]);
        expect(selectActiveBookTab(useDocumentTabsStore.getState())).toMatchObject({
            bookChapter: 3,
        });
        expect(useAppStore.getState().mainView).toBe('document');
    });

    it('reuses the open tab for the same chapter, but not for another language', async () => {
        const { result } = renderHook(() => useOpenDocumentRequest());
        const open = (bookLanguageCode: string) =>
            act(() =>
                result.current({
                    title: 'T',
                    documentType: 'book',
                    bookId: 1,
                    bookChapter: 3,
                    bookLanguageCode,
                }),
            );
        await open('fr');
        await open('fr');
        expect(tabs()).toHaveLength(1);
        await open('en');
        expect(tabs().map((tab) => getTabKey(tab))).toEqual(['book:1:3:fr', 'book:1:3:en']);
    });
});

describe('updateBookTab', () => {
    it('moves the tab to another chapter in place and drops its scroll', () => {
        useDocumentTabsStore.setState({ tabs: [{ ...chapterThree, scrollY: 0.5 }] });
        useDocumentTabsStore
            .getState()
            .updateBookTab(getTabKey(chapterThree), { title: 'Chapitre 4', bookChapter: 4 });

        expect(tabs()).toEqual([
            {
                ...chapterThree,
                title: 'Chapitre 4',
                documentId: '1:4',
                bookChapter: 4,
                scrollY: undefined,
                scrollX: undefined,
            },
        ]);
    });

    it('activates the target when that chapter is already open elsewhere', () => {
        const chapterFour: DocumentTab = {
            ...chapterThree,
            documentId: '1:4',
            bookChapter: 4,
            active: false,
        };
        useDocumentTabsStore.setState({ tabs: [chapterThree, chapterFour] });
        useDocumentTabsStore
            .getState()
            .updateBookTab(getTabKey(chapterThree), { title: 'Chapitre 4', bookChapter: 4 });

        expect(tabs()).toEqual([{ ...chapterFour, active: true }]);
    });

    it('ignores a key that is not a book tab', () => {
        useDocumentTabsStore.setState({ tabs: [chapterThree] });
        useDocumentTabsStore.getState().updateBookTab('sermon:x', { title: 'X', bookChapter: 9 });
        expect(tabs()).toEqual([chapterThree]);
    });
});

describe('book reading positions', () => {
    it('saves under the book identity key, for the tab and for the read-aloud key', () => {
        expect(readingPositionKeyForTab(chapterThree)).toBe('book:fr:1:3');
        expect(readingPositionKeyForDocumentKey('book:fr:1:3')).toBe('book:fr:1:3');
        expect(resolveBookScrollPersistence(chapterThree, null).readingPositionKey).toBe(
            'book:fr:1:3',
        );
    });

    it('restores only once the chapter that was asked for has loaded', () => {
        expect(resolveBookScrollPersistence(chapterThree, 'fr:1:2').restoreIdentity).toBeNull();
        expect(resolveBookScrollPersistence(chapterThree, 'fr:1:3').restoreIdentity).toBe('fr:1:3');
        expect(resolveBookScrollPersistence(null, null).readingPositionKey).toBeNull();
    });
});

describe('the "Mes documents" sidebar setting', () => {
    it('is off by default and is saved with the other renderer settings', () => {
        expect(useSidebarDocumentsStore.getState().showMyDocumentsTab).toBe(false);
        useSidebarDocumentsStore.getState().setShowMyDocumentsTab(true);
        expect(JSON.parse(localStorage.getItem('wmb-sidebar-documents') ?? '{}')).toEqual({
            state: { showMyDocumentsTab: true },
            version: 0,
        });
    });

    it('goes back to the sermons tab when the shown tab is hidden', () => {
        useSidebarDocumentsStore.getState().setShowMyDocumentsTab(true);
        useSidebarDocumentsStore.getState().setPanelTab(SIDEBAR_PANEL_TABS.myDocuments);
        useSidebarDocumentsStore.getState().setShowMyDocumentsTab(false);
        expect(useSidebarDocumentsStore.getState().panelTab).toBe(SIDEBAR_PANEL_TABS.sermons);

        useSidebarDocumentsStore.getState().setPanelTab(SIDEBAR_PANEL_TABS.books);
        useSidebarDocumentsStore.getState().setShowMyDocumentsTab(false);
        expect(useSidebarDocumentsStore.getState().panelTab).toBe(SIDEBAR_PANEL_TABS.books);
    });
});
