import { describe, expect, it, vi } from 'vitest';
import type { HighlightItem } from '@shared/types';

const { getChapterContentMock } = vi.hoisted(() => ({ getChapterContentMock: vi.fn() }));

vi.mock('@main/services/reference-data.service', () => ({ getSermonMeta: vi.fn() }));
vi.mock('@main/services/tantivy.service', () => ({ getSermonParagraphs: vi.fn() }));
vi.mock('@main/database/repositories/bible.repository', () => ({ getBooks: vi.fn() }));
vi.mock('@main/database/repositories/custom-documents.repository', () => ({
    getCustomDocumentContent: vi.fn(),
}));
vi.mock('@main/services/books/books.service', () => ({ getChapterContent: getChapterContentMock }));
vi.mock('@main/lib/i18n', () => ({ default: { t: (key: string) => key, language: 'fr' } }));

const { buildHighlightsExportHtml } = await import('@main/lib/highlights-export');

function bookHighlight(): HighlightItem {
    return {
        id: 'h1',
        groupId: 'g1',
        documentTitle: 'La Vision De Patmos',
        documentIdentity: {
            documentType: 'book',
            bookId: 1,
            bookChapter: 2,
            bookLanguageCode: 'fr',
        },
        paragraphIndex: 4,
        startOffset: 3,
        endOffset: 14,
        textSnippet: 'Saint-Esprit',
        color: '#ffeb3b',
        languageCode: 'fr',
        createdAt: new Date(0),
        updatedAt: new Date(0),
    };
}

describe('buildHighlightsExportHtml for books', () => {
    it('shows the book paragraph as plain text around the highlight', async () => {
        getChapterContentMock.mockResolvedValue({
            paragraphs: [
                { lineIndex: 4, kind: 'text', content: 'Le *Saint-Esprit* révèle ^Jean 3^.' },
            ],
        });

        const html = await buildHighlightsExportHtml([bookHighlight()]);

        expect(getChapterContentMock).toHaveBeenCalledWith(1, 'fr', 2);
        expect(html).toContain('La Vision De Patmos');
        expect(html).toContain('révèle Jean 3.');
        expect(html).not.toContain('*Saint');
    });

    it('still exports when the pack is not installed', async () => {
        getChapterContentMock.mockRejectedValue(new Error('Book pack "fr" is not installed'));
        const html = await buildHighlightsExportHtml([bookHighlight()]);
        expect(html).toContain('Saint-Esprit');
    });
});
