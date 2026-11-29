// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { App as AntApp } from 'antd';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '@renderer/i18n';
import { useAppStore, useDocumentTabsStore } from '@renderer/stores';
import History from '@renderer/views/options/history';
import Highlights from '@renderer/views/options/highlights';
import Subject from '@renderer/views/options/subject';
import {
    buildBookDocumentIdentity,
    buildParagraphReference,
    type HighlightItem,
    type HistoryDataItem,
    type SubjectDocumentItem,
} from '@shared/types';

const { openDocumentRequestMock } = vi.hoisted(() => ({ openDocumentRequestMock: vi.fn() }));

vi.mock('@renderer/hooks', async (importOriginal) => ({
    ...(await importOriginal<typeof import('@renderer/hooks')>()),
    useOpenDocumentRequest: () => openDocumentRequestMock,
}));

const BOOK = buildBookDocumentIdentity(1, 2, 'fr');
const TITLE = 'La Vision De Patmos';
const OPEN_REQUEST = { title: TITLE, ...BOOK };
const now = new Date(2026, 10, 29, 10);

function historyItem(): HistoryDataItem {
    return {
        id: 'i1',
        historyId: 'h1',
        date: 'dimanche 29 novembre 2026',
        time: '10:00',
        documentTitle: TITLE,
        documentIdentity: BOOK,
        createdAt: now,
        updatedAt: now,
    };
}

function highlightItem(): HighlightItem {
    return {
        id: 'hl1',
        groupId: 'g1',
        documentTitle: TITLE,
        documentIdentity: BOOK,
        paragraphIndex: 4,
        bookCitation: { style: 'page', languageCode: 'fr', firstPage: '42', footnotes: [] },
        startOffset: 3,
        endOffset: 15,
        textSnippet: 'Saint-Esprit',
        color: '#ffeb3b',
        languageCode: 'fr',
        createdAt: now,
        updatedAt: now,
    };
}

function subjectItem(): SubjectDocumentItem {
    return {
        id: 'si1',
        subjectId: 's1',
        sortOrder: 0,
        documentTitle: TITLE,
        documentReference: buildParagraphReference(BOOK, 4, 'fr', "l'Église"),
        textContent: "Le Saint-Esprit parle à l'Église.",
        bookCitation: {
            style: 'stone',
            languageCode: 'fr',
            displayNumber: '62',
            footnotes: [4],
        },
        createdAt: now,
        updatedAt: now,
    };
}

beforeAll(async () => {
    await i18n.changeLanguage('fr');
});

beforeEach(() => {
    openDocumentRequestMock.mockReset();
    useAppStore.setState({ contentLanguage: 'fr' });
    useDocumentTabsStore.setState({ pendingNavigation: null });
    vi.stubGlobal('api', {
        app: {
            getHistory: vi.fn(async () => [
                { id: 'h1', date: 'dimanche 29 novembre 2026', milliseconds: 1, createdAt: now },
            ]),
            getHistoryItems: vi.fn(async () => [historyItem()]),
        },
        highlights: {
            search: vi.fn(async () => ({
                items: [highlightItem()],
                total: 1,
                page: 0,
                pageSize: 20,
                hasMore: false,
            })),
        },
        subjects: {
            getAll: vi.fn(async () => [
                { id: 's1', name: 'Le Saint-Esprit', date: '', documents: [], active: true },
            ]),
            getItems: vi.fn(async () => [subjectItem()]),
        },
    });
});

afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
});

describe('book entries in History', () => {
    it('shows a book entry with the book tag and icon', async () => {
        render(<History />);

        expect(await screen.findByText(TITLE)).toBeTruthy();
        expect(screen.getByText('Livre')).toBeTruthy();
        expect(screen.getByRole('img', { name: 'read' })).toBeTruthy();
    });

    it('opens the book chapter', async () => {
        render(<History />);
        fireEvent.click(await screen.findByText(TITLE));

        expect(openDocumentRequestMock).toHaveBeenCalledWith(OPEN_REQUEST);
    });

    it('labels the entry in English', async () => {
        await i18n.changeLanguage('en');
        try {
            render(<History />);
            expect(await screen.findByText('Book')).toBeTruthy();
        } finally {
            await i18n.changeLanguage('fr');
        }
    });
});

describe('book entries in Highlights', () => {
    it('shows the book tag and the highlighted line', async () => {
        render(<Highlights />);

        expect(await screen.findByText(TITLE)).toBeTruthy();
        expect(screen.getByText('Livre')).toBeTruthy();
        expect(screen.getByText('p. 42 — ...Saint-Esprit')).toBeTruthy();
        expect(screen.queryByText(/^4\./)).toBeNull();
    });

    it('keeps book highlights when filtering by the library language', async () => {
        render(<Highlights />);
        await screen.findByText(TITLE);

        expect(window.api.highlights.search).toHaveBeenCalledWith('', 0, 20, 'fr');
    });

    it('opens the chapter at the highlighted line', async () => {
        render(<Highlights />);
        fireEvent.click(await screen.findByText(TITLE));

        expect(openDocumentRequestMock).toHaveBeenCalledWith(OPEN_REQUEST);
        expect(useDocumentTabsStore.getState().pendingNavigation).toEqual({
            target: BOOK,
            documentReference: buildParagraphReference(BOOK, 4, 'fr', 'Saint-Esprit'),
        });
    });
});

describe('book references in a Subject', () => {
    function renderSubject() {
        return render(
            <AntApp>
                <Subject />
            </AntApp>,
        );
    }

    it('shows the book reference with its line and text', async () => {
        renderSubject();

        expect(await screen.findByText(TITLE)).toBeTruthy();
        expect(
            screen.getByText("Le Saint-Esprit parle à l'Église.", { exact: false }),
        ).toBeTruthy();
        expect(screen.getByText('n° 62 · [4] —')).toBeTruthy();
        expect(screen.queryByText('4.')).toBeNull();
        expect(screen.getByRole('img', { name: 'read' })).toBeTruthy();
    });

    it('opens the chapter at the referenced line', async () => {
        renderSubject();
        fireEvent.click(await screen.findByText(TITLE));

        expect(openDocumentRequestMock).toHaveBeenCalledWith(OPEN_REQUEST);
        expect(useDocumentTabsStore.getState().pendingNavigation).toEqual({
            target: BOOK,
            documentReference: subjectItem().documentReference,
        });
    });
});
