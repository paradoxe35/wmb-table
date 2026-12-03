import { describe, expect, it } from 'vitest';
import { formatDocumentSelectionForClipboard } from '@renderer/views/document-view/copy-format';

const context = {
    documentType: 'book' as const,
    documentTitle: 'Exposé Des Sept Âges De L’Église, Chapitre 3',
    languageCode: 'fr',
};

describe('formatDocumentSelectionForClipboard', () => {
    it('numbers a book line with the number readers see and a heading with none', () => {
        const text = formatDocumentSelectionForClipboard({
            context,
            paragraphs: [
                { paragraphIndex: 17, displayNumber: null, content: 'La Ville D’Éphèse' },
                { paragraphIndex: 19, displayNumber: 17, content: "L'Église d'Éphèse." },
            ],
            ranges: [
                { paragraphIndex: 17, startOffset: 0, endOffset: 17 },
                { paragraphIndex: 19, startOffset: 0, endOffset: 18 },
            ],
        });

        expect(text).toBe(
            "La Ville D’Éphèse\n17. L'Église d'Éphèse.\n\n— Exposé Des Sept Âges De L’Église, Chapitre 3",
        );
    });

    it('cites a book passage the way the edition does, without line numbers', () => {
        const text = formatDocumentSelectionForClipboard({
            context: {
                ...context,
                describeSource: (ranges) =>
                    `Exposé Des Sept Âges De L’Église, p. ${ranges.length === 1 ? '135' : '?'}`,
            },
            paragraphs: [{ paragraphIndex: 19, displayNumber: null, content: "L'Église." }],
            ranges: [{ paragraphIndex: 19, startOffset: 0, endOffset: 9 }],
        });

        expect(text).toBe("L'Église.\n\n— Exposé Des Sept Âges De L’Église, p. 135");
    });

    it('keeps the paragraph index as the number of a sermon paragraph', () => {
        const text = formatDocumentSelectionForClipboard({
            context: {
                documentType: 'sermon',
                documentTitle: 'Le Premier Sceau',
                languageCode: 'fr',
            },
            paragraphs: [{ paragraphIndex: 45, content: 'Le Saint-Esprit parle.' }],
            ranges: [{ paragraphIndex: 45, startOffset: 3, endOffset: 15 }],
        });

        expect(text).toBe('45. ... Saint-Esprit ...\n\n— Le Premier Sceau');
    });
});
