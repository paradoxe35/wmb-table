import { describe, expect, it } from 'vitest';
import { toPlainDocumentText } from '@shared/document-markup';

describe('toPlainDocumentText', () => {
    it('reads the markup of sermon and book text', () => {
        expect(toPlainDocumentText('sermon', '^Now faith^ ~[Amen.]~')).toBe('Now faith [Amen.]');
        expect(toPlainDocumentText('book', 'C´est *la foi* ^Héb. 11^')).toBe(
            'C’est la foi Héb. 11',
        );
    });

    it('leaves Bible verses and custom documents as they are', () => {
        expect(toPlainDocumentText('bible', 'a *b* ^c^')).toBe('a *b* ^c^');
        expect(toPlainDocumentText('custom', '~[note]~')).toBe('~[note]~');
    });

    it('leaves text already plain as it is', () => {
        expect(toPlainDocumentText('sermon', 'Now faith [Amen.]')).toBe('Now faith [Amen.]');
        expect(toPlainDocumentText('sermon', '')).toBe('');
    });
});
