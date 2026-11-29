import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HighlightChannels, SubjectChannels } from '@shared/ipc.types';
import {
    buildBookDocumentIdentity,
    buildParagraphReference,
    buildSermonDocumentIdentity,
    type HighlightItem,
    type SubjectDocumentItem,
} from '@shared/types';
import type { BookLineLocation } from '@main/services/books/book-line-citations';

const mocks = vi.hoisted(() => ({
    registerHandler: vi.fn(),
    highlightsSearch: vi.fn(),
    getItems: vi.fn(),
    getById: vi.fn(),
    buildHighlightsExportHtml: vi.fn(async () => '<html></html>'),
    buildSubjectExportHtml: vi.fn(() => '<html></html>'),
    exportHtmlToPdf: vi.fn(async () => ({ status: 'saved' })),
}));

const CITATION = { style: 'page' as const, languageCode: 'en', firstPage: '135', footnotes: [] };

vi.mock('@main/ipc/ipc-bridge', () => ({ registerHandler: mocks.registerHandler }));
vi.mock('@main/services/books/book-line-citations', () => ({
    withBookCitations: async <T>(items: T[], locate: (item: T) => BookLineLocation | null) =>
        items.map((item) => {
            const location = locate(item);
            return location ? { ...item, bookCitation: CITATION, location } : item;
        }),
}));
vi.mock('@main/database/repositories/highlights.repository', () => ({
    search: mocks.highlightsSearch,
}));
vi.mock('@main/database/repositories/subjects.repository', () => ({
    getItems: mocks.getItems,
    getById: mocks.getById,
}));
vi.mock('@main/lib/highlights-export', () => ({
    buildHighlightsExportHtml: mocks.buildHighlightsExportHtml,
}));
vi.mock('@main/lib/subjects-export', () => ({
    buildSubjectExportHtml: mocks.buildSubjectExportHtml,
}));
vi.mock('@main/lib/pdf-export', () => ({ exportHtmlToPdf: mocks.exportHtmlToPdf }));

const { registerHighlightsHandlers } = await import('@main/ipc/highlights.ipc');
const { registerSubjectsHandlers } = await import('@main/ipc/subjects.ipc');

const BOOK = buildBookDocumentIdentity(1, 3, 'en');
const SERMON = buildSermonDocumentIdentity('63-0901E', 1, 'en');
const now = new Date(0);

function highlight(id: string, identity: HighlightItem['documentIdentity']): HighlightItem {
    return {
        id,
        groupId: id,
        documentTitle: 'Title',
        documentIdentity: identity,
        paragraphIndex: 19,
        startOffset: 4,
        endOffset: 12,
        textSnippet: 'Text',
        color: '#ffeb3b',
        languageCode: 'en',
        createdAt: now,
        updatedAt: now,
    };
}

function subjectItem(): SubjectDocumentItem {
    return {
        id: 'item',
        subjectId: 's1',
        sortOrder: 0,
        documentTitle: 'Title',
        documentReference: buildParagraphReference(BOOK, 19, 'en'),
        textContent: 'Text',
        createdAt: now,
        updatedAt: now,
    };
}

function handlerFor(channel: string) {
    const handler = mocks.registerHandler.mock.calls.find(([name]) => name === channel)?.[1];
    expect(handler).toBeTypeOf('function');
    return handler as (...args: unknown[]) => Promise<unknown>;
}

beforeEach(() => {
    vi.clearAllMocks();
    registerHighlightsHandlers();
    registerSubjectsHandlers();
});

describe('book citations over IPC', () => {
    it('cites the highlighted part of a book line and leaves sermon highlights alone', async () => {
        mocks.highlightsSearch.mockReturnValue({
            items: [highlight('book', BOOK), highlight('sermon', SERMON)],
            total: 2,
        });

        const result = (await handlerFor(HighlightChannels.search)({}, '', 0, 20, 'en')) as {
            items: Array<HighlightItem & { location?: BookLineLocation }>;
            total: number;
        };

        expect(result.total).toBe(2);
        expect(result.items[0]).toMatchObject({
            bookCitation: CITATION,
            location: { identity: BOOK, lineIndex: 19, range: { start: 4, end: 12 } },
        });
        expect(result.items[1].bookCitation).toBeUndefined();
    });

    it('cites the highlights it exports', async () => {
        mocks.highlightsSearch.mockReturnValue({ items: [highlight('book', BOOK)] });
        await handlerFor(HighlightChannels.exportPdf)({}, 'en');
        expect(mocks.buildHighlightsExportHtml).toHaveBeenCalledWith([
            expect.objectContaining({ bookCitation: CITATION }),
        ]);
    });

    it('cites subject book references, in the list and the export', async () => {
        mocks.getItems.mockReturnValue([subjectItem()]);
        const items = (await handlerFor(SubjectChannels.getItems)(
            {},
            's1',
        )) as SubjectDocumentItem[];
        expect(items[0]).toMatchObject({
            bookCitation: CITATION,
            location: { identity: BOOK, lineIndex: 19 },
        });

        mocks.getById.mockReturnValue({ id: 's1', name: 'Sujet', documents: [subjectItem()] });
        await handlerFor(SubjectChannels.exportPdf)({}, 's1');
        expect(mocks.buildSubjectExportHtml).toHaveBeenCalledWith('Sujet', [
            expect.objectContaining({ bookCitation: CITATION }),
        ]);
    });
});
