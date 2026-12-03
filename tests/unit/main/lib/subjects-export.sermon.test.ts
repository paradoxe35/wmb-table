import { describe, expect, it, vi } from 'vitest';
import {
    buildParagraphReference,
    buildSermonDocumentIdentity,
    type SubjectDocumentItem,
} from '@shared/types';

vi.mock('@main/services/reference-data.service', () => ({ getCatalogSermonMeta: () => null }));
vi.mock('@main/services/books/books.service', () => ({ getBookInfo: vi.fn() }));
vi.mock('@main/lib/i18n', () => ({ default: { t: (key: string) => key, language: 'fr' } }));

const { buildSubjectExportHtml } = await import('@main/lib/subjects-export');

function sermonItem(textContent: string): SubjectDocumentItem {
    return {
        id: 'si1',
        subjectId: 's1',
        sortOrder: 0,
        documentTitle: 'La foi est une ferme assurance',
        documentReference: buildParagraphReference(
            buildSermonDocumentIdentity('47-0412', 2, 'fr'),
            32,
        ),
        textContent,
        createdAt: new Date(0),
        updatedAt: new Date(0),
    };
}

describe('buildSubjectExportHtml for sermons', () => {
    it('exports a sermon paragraph saved with its markup as it reads', () => {
        const html = buildSubjectExportHtml('La foi', [
            sermonItem('^Or la foi est une ferme assurance.^ ~[L’assemblée dit : “Amen.”—N.D.É.]~'),
        ]);

        expect(html).toContain(
            'Or la foi est une ferme assurance. [L’assemblée dit : “Amen.”—N.D.É.]',
        );
        expect(html).not.toContain('^');
    });

    it('exports a plain sermon paragraph unchanged', () => {
        const html = buildSubjectExportHtml('La foi', [sermonItem('Or la foi [Amen.]')]);

        expect(html).toContain('Or la foi [Amen.]');
    });
});
