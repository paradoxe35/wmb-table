import { describe, expect, it, vi } from 'vitest';
import type { HighlightItem } from '@shared/types';

const { getSermonParagraphsMock } = vi.hoisted(() => ({ getSermonParagraphsMock: vi.fn() }));

vi.mock('@main/services/reference-data.service', () => ({
    getCatalogSermonMeta: () => ({ title: 'La foi est une ferme assurance', dateMs: 0 }),
}));
vi.mock('@main/services/tantivy.service', () => ({ getSermonParagraphs: getSermonParagraphsMock }));
vi.mock('@main/database/repositories/bible.repository', () => ({ getBooks: vi.fn() }));
vi.mock('@main/database/repositories/custom-documents.repository', () => ({
    getCustomDocumentContent: vi.fn(),
}));
vi.mock('@main/services/books/books.service', () => ({ getChapterContent: vi.fn() }));
vi.mock('@main/lib/i18n', () => ({ default: { t: (key: string) => key, language: 'fr' } }));

const { buildHighlightsExportHtml } = await import('@main/lib/highlights-export');

const PARAGRAPH =
    'Hébreux 11 :\n^Or la foi est une ferme assurance des choses qu’on espère.^ ~[L’assemblée dit : “Amen.”—N.D.É.]~';

function sermonHighlight(textSnippet: string): HighlightItem {
    return {
        id: 'h1',
        groupId: 'g1',
        documentTitle: 'La foi est une ferme assurance',
        documentIdentity: {
            documentType: 'sermon',
            sermonId: '47-0412',
            translationId: 2,
            languageCode: 'fr',
        },
        paragraphIndex: 32,
        startOffset: PARAGRAPH.indexOf('ferme'),
        endOffset: PARAGRAPH.indexOf('espère') + 'espère'.length,
        textSnippet,
        color: '#ffeb3b',
        languageCode: 'fr',
        createdAt: new Date(0),
        updatedAt: new Date(0),
    };
}

describe('buildHighlightsExportHtml for sermons', () => {
    it('shows the sermon paragraph without its markup', async () => {
        getSermonParagraphsMock.mockResolvedValue([{ paragraphIndex: 32, content: PARAGRAPH }]);

        const html = await buildHighlightsExportHtml([
            sermonHighlight('ferme assurance des choses qu’on espère'),
        ]);

        expect(html).toContain('[L’assemblée dit : “Amen.”—N.D.É.]');
        expect(html).not.toContain('^');
        expect(html).not.toContain('~[');
        expect(html).toContain('ferme assurance des choses qu’on espère</mark>');
    });

    it('still marks a highlight whose snippet an older version saved with the markers', async () => {
        getSermonParagraphsMock.mockResolvedValue([{ paragraphIndex: 32, content: PARAGRAPH }]);

        const html = await buildHighlightsExportHtml([
            sermonHighlight('^Or la foi est une ferme assurance'),
        ]);

        expect(html).toContain('Or la foi est une ferme assurance</mark>');
    });

    it('shows the snippet without its markers when the sermon is not installed', async () => {
        getSermonParagraphsMock.mockRejectedValue(new Error('No Tantivy index loaded'));

        const html = await buildHighlightsExportHtml([sermonHighlight('^Or la foi^ ~[Amen]~')]);

        expect(html).toContain('Or la foi [Amen]</mark>');
    });
});
