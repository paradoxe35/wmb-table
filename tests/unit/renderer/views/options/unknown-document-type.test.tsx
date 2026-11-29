// @vitest-environment jsdom
import {
    act,
    cleanup,
    fireEvent,
    render,
    renderHook,
    screen,
    waitFor,
} from '@testing-library/react';
import { App as AntApp, message } from 'antd';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '@renderer/i18n';
import { useAppStore, useDocumentTabsStore } from '@renderer/stores';
import type { NewDocumentTab } from '@renderer/stores/document-tabs.store';
import { useOpenDocumentRequest, type OpenDocumentRequest } from '@renderer/hooks';
import { useWmbReferenceModal, WmbReferenceModal } from '@renderer/components/wmb-reference';
import History from '@renderer/views/options/history';
import Highlights from '@renderer/views/options/highlights';
import Subject from '@renderer/views/options/subject';
import {
    buildParagraphReference,
    type DocumentIdentity,
    type HighlightItem,
    type HistoryDataItem,
    type NoteItemReference,
    type SubjectDocumentItem,
} from '@shared/types';

const FUTURE = { documentType: 'magazine', magazineId: 'm-7' } as unknown as DocumentIdentity;
const TITLE = 'Un magazine de demain';
const MESSAGE_FR = 'Ce document nécessite une version plus récente de Wmb Table.';
const now = new Date(2026, 10, 29, 10);

const historyItem: HistoryDataItem = {
    id: 'i1',
    historyId: 'h1',
    date: 'dimanche 29 novembre 2026',
    time: '10:00',
    documentTitle: TITLE,
    documentIdentity: FUTURE,
    createdAt: now,
    updatedAt: now,
};

const highlightItem: HighlightItem = {
    id: 'hl1',
    groupId: 'g1',
    documentTitle: TITLE,
    documentIdentity: FUTURE,
    paragraphIndex: 4,
    startOffset: 0,
    endOffset: 5,
    textSnippet: 'Grâce',
    color: '#ffeb3b',
    languageCode: 'fr',
    createdAt: now,
    updatedAt: now,
};

const subjectItem: SubjectDocumentItem = {
    id: 'si1',
    subjectId: 's1',
    sortOrder: 0,
    documentTitle: TITLE,
    documentReference: buildParagraphReference(FUTURE, 4, 'fr', 'Grâce'),
    textContent: 'Grâce et paix.',
    createdAt: now,
    updatedAt: now,
};

const noteReference: NoteItemReference = {
    id: 'r1',
    label: 'ref',
    noteId: 'n1',
    documentTitle: TITLE,
    documentReference: buildParagraphReference(FUTURE, 4, 'fr', 'Grâce'),
    textContent: 'Grâce et paix.',
    createdAt: now,
    updatedAt: now,
};

let warning: ReturnType<typeof vi.spyOn>;

beforeAll(async () => {
    await i18n.changeLanguage('fr');
});

beforeEach(() => {
    warning = vi.spyOn(message, 'warning').mockImplementation(() => Promise.resolve(true) as never);
    useAppStore.setState({ contentLanguage: 'fr', mainView: 'options', maxTabs: 10 });
    useDocumentTabsStore.setState({ tabs: [], hydrated: true, pendingNavigation: null });
    vi.stubGlobal('api', {
        app: {
            getHistory: vi.fn(async () => [
                { id: 'h1', date: 'dimanche 29 novembre 2026', milliseconds: 1, createdAt: now },
            ]),
            getHistoryItems: vi.fn(async () => [historyItem]),
        },
        highlights: {
            search: vi.fn(async () => ({
                items: [highlightItem],
                total: 1,
                page: 0,
                pageSize: 20,
                hasMore: false,
            })),
        },
        subjects: {
            getAll: vi.fn(async () => [
                { id: 's1', name: 'Grâce', date: '', documents: [], active: true },
            ]),
            getItems: vi.fn(async () => [subjectItem]),
        },
        notes: { getReference: vi.fn(async () => noteReference) },
    });
});

afterEach(() => {
    cleanup();
    warning.mockRestore();
    vi.unstubAllGlobals();
});

function expectRefusedToOpen(): void {
    expect(warning).toHaveBeenCalledWith(expect.objectContaining({ content: MESSAGE_FR }));
    expect(useDocumentTabsStore.getState().tabs).toEqual([]);
    expect(useDocumentTabsStore.getState().pendingNavigation).toBeNull();
    expect(useAppStore.getState().mainView).toBe('options');
}

describe('opening a document of an unknown type', () => {
    it('says a newer version is needed and opens no tab', async () => {
        const { result } = renderHook(() => useOpenDocumentRequest());
        await act(() => result.current({ title: TITLE, ...FUTURE } as OpenDocumentRequest));
        expectRefusedToOpen();
    });

    it('says it in the UI language', async () => {
        await i18n.changeLanguage('en');
        try {
            const { result } = renderHook(() => useOpenDocumentRequest());
            await act(() => result.current({ title: TITLE, ...FUTURE } as OpenDocumentRequest));
            expect(warning).toHaveBeenCalledWith(
                expect.objectContaining({
                    content: 'This document needs a newer version of Wmb Table.',
                }),
            );
        } finally {
            await i18n.changeLanguage('fr');
        }
    });

    it('is refused by the tabs store too, so no broken tab is ever created', () => {
        const tab = { title: TITLE, documentId: 'm-7', type: 'magazine' };
        useDocumentTabsStore.getState().addTab(tab as unknown as NewDocumentTab, 10);
        expect(useDocumentTabsStore.getState().tabs).toEqual([]);
    });
});

describe('unknown types in the lists', () => {
    it('History shows a neutral icon and tag, and refuses to open the item', async () => {
        render(<History />);
        fireEvent.click(await screen.findByText(TITLE));

        expect(screen.getByRole('img', { name: 'file-unknown' })).toBeTruthy();
        expect(screen.getByText('Document')).toBeTruthy();
        expect(screen.queryByText('Prédication')).toBeNull();
        expectRefusedToOpen();
    });

    it('Highlights shows a neutral tag and refuses to open the item', async () => {
        render(<Highlights />);
        fireEvent.click(await screen.findByText(TITLE));

        expect(screen.getByText('Document')).toBeTruthy();
        expect(screen.queryByText('Prédication')).toBeNull();
        expectRefusedToOpen();
    });

    it('a Subject shows a neutral icon and refuses to open the reference', async () => {
        render(
            <AntApp>
                <Subject />
            </AntApp>,
        );
        fireEvent.click(await screen.findByText(TITLE));

        expect(screen.getByRole('img', { name: 'file-unknown' })).toBeTruthy();
        expectRefusedToOpen();
    });
});

describe('a note reference to an unknown type', () => {
    it('previews the message and offers nothing to open', async () => {
        const { result } = renderHook(() => useWmbReferenceModal());
        act(() => result.current.showFromNoteReference('r1'));

        await waitFor(() => expect(result.current.loading).toBe(false));
        expect(result.current.content).toEqual({ type: 'unsupported', title: TITLE });
        expect(result.current.onOpen).toBeNull();

        render(<WmbReferenceModal {...result.current} />);
        expect(await screen.findByText(MESSAGE_FR)).toBeTruthy();
        expect(screen.getByText(TITLE)).toBeTruthy();
        expect(
            screen.getByRole('button', { name: 'Ouvrir le document' }).hasAttribute('disabled'),
        ).toBe(true);
    });
});
