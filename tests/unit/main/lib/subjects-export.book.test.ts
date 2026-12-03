import { describe, expect, it, vi } from 'vitest';
import {
    buildBookDocumentIdentity,
    buildParagraphReference,
    type SubjectDocumentItem,
} from '@shared/types';

const { getBookInfoMock } = vi.hoisted(() => ({ getBookInfoMock: vi.fn() }));

vi.mock('@main/services/reference-data.service', () => ({ getCatalogSermonMeta: vi.fn() }));
vi.mock('@main/services/books/books.service', () => ({ getBookInfo: getBookInfoMock }));
vi.mock('@main/lib/i18n', () => ({ default: { t: (key: string) => key, language: 'fr' } }));

const { buildSubjectExportHtml } = await import('@main/lib/subjects-export');

function bookItem(
    textContent = 'Le *Saint-Esprit* parle à ^Jean 3^.',
    bookCitation: SubjectDocumentItem['bookCitation'] | null = {
        style: 'page' as const,
        languageCode: 'fr',
        firstPage: '135',
        lastPage: '136',
        footnotes: [],
    },
): SubjectDocumentItem {
    return {
        bookCitation: bookCitation ?? undefined,
        id: 'si1',
        subjectId: 's1',
        sortOrder: 0,
        documentTitle: 'La Vision De Patmos',
        documentReference: buildParagraphReference(buildBookDocumentIdentity(1, 2, 'fr'), 4, 'fr'),
        textContent,
        createdAt: new Date(0),
        updatedAt: new Date(0),
    };
}

describe('buildSubjectExportHtml for books', () => {
    it('labels a book reference as a book and names the book', () => {
        getBookInfoMock.mockReturnValue({ bookId: 1, title: 'Exposé Des Sept Âges De L’Église' });

        const html = buildSubjectExportHtml("l'Église", [bookItem()]);

        expect(getBookInfoMock).toHaveBeenCalledWith(1, 'fr');
        expect(html).toContain('<span class="ref-kind">Livre</span>');
        expect(html).toContain('La Vision De Patmos');
        expect(html).toContain('<div class="ref-meta">Exposé Des Sept Âges De L’Église</div>');
        expect(html).not.toContain('Référence');
    });

    it('exports the printed pages, not the line key, and the text without book markup', () => {
        getBookInfoMock.mockReturnValue(null);

        const html = buildSubjectExportHtml('Sujet', [bookItem()]);

        expect(html).toContain('<strong>pp. 135–136 —</strong> Le Saint-Esprit parle à Jean 3.');
        expect(html).not.toContain('<strong>4.</strong>');
        expect(html).not.toContain('<div class="ref-meta">');
    });

    it('exports a Building Stone reference by its number and footnote', () => {
        getBookInfoMock.mockReturnValue(null);
        const stone = bookItem('Texte', {
            style: 'stone',
            languageCode: 'fr',
            displayNumber: '62',
            footnotes: [4],
        });

        expect(buildSubjectExportHtml('Sujet', [stone])).toContain(
            '<strong>n° 62 · [4] —</strong> Texte',
        );
    });

    it('exports no number when the edition gives nothing to cite', () => {
        getBookInfoMock.mockReturnValue(null);

        const html = buildSubjectExportHtml('Sujet', [bookItem('Texte', null)]);

        expect(html).toContain('<div class="ref-body">Texte</div>');
    });

    it('escapes the text of a book reference', () => {
        getBookInfoMock.mockReturnValue(null);
        const html = buildSubjectExportHtml('Sujet', [bookItem('<b>Esprit</b>')]);
        expect(html).toContain('&lt;b&gt;Esprit&lt;/b&gt;');
    });
});
