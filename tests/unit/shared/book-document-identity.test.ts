import { describe, expect, it } from 'vitest';
import {
    buildBookDocumentId,
    buildBookDocumentIdentity,
    buildParagraphReference,
    documentIdentityEquals,
    formatDocumentTitle,
    getDocumentIdentityFromTab,
    getDocumentIdentityKey,
    getTabKey,
    isBookTab,
    isSermonTab,
    tabMatches,
    type BookTab,
} from '@shared/types';

function bookTab(overrides: Partial<BookTab> = {}): BookTab {
    return {
        type: 'book',
        title: 'La Vision De Patmos',
        documentId: buildBookDocumentId(1, 2),
        bookId: 1,
        bookChapter: 2,
        bookLanguageCode: 'fr',
        active: true,
        ...overrides,
    };
}

describe('book document identity', () => {
    it('builds the document id, identity and keys of the contract', () => {
        expect(buildBookDocumentId(1, 2)).toBe('1:2');
        const identity = buildBookDocumentIdentity(1, 2, 'fr');
        expect(identity).toEqual({
            documentType: 'book',
            bookId: 1,
            bookChapter: 2,
            bookLanguageCode: 'fr',
        });
        expect(getDocumentIdentityKey(identity)).toBe('book:fr:1:2');
        expect(getTabKey(bookTab())).toBe('book:1:2:fr');
    });

    it('gets the identity back from a tab', () => {
        expect(getDocumentIdentityFromTab(bookTab())).toEqual(
            buildBookDocumentIdentity(1, 2, 'fr'),
        );
    });

    it('tells chapters and languages apart', () => {
        expect(tabMatches(bookTab(), bookTab())).toBe(true);
        expect(tabMatches(bookTab(), bookTab({ bookLanguageCode: 'en' }))).toBe(false);
        expect(tabMatches(bookTab(), bookTab({ documentId: '1:3', bookChapter: 3 }))).toBe(false);
        expect(
            documentIdentityEquals(
                buildBookDocumentIdentity(2, 0, 'en'),
                buildBookDocumentIdentity(2, 0, 'en'),
            ),
        ).toBe(true);
        expect(getDocumentIdentityKey(buildBookDocumentIdentity(1, 0, 'fr'))).not.toBe(
            getDocumentIdentityKey(buildBookDocumentIdentity(1, 0, 'en')),
        );
    });

    it('recognises book tabs', () => {
        expect(isBookTab(bookTab())).toBe(true);
        expect(isBookTab(null)).toBe(false);
        expect(isSermonTab(bookTab())).toBe(false);
    });

    it('keeps the title as it is and builds paragraph references by line index', () => {
        const identity = buildBookDocumentIdentity(1, 2, 'fr');
        expect(formatDocumentTitle('La Vision De Patmos', identity)).toBe('La Vision De Patmos');
        expect(buildParagraphReference(identity, 4, 'fr', 'l’Église')).toEqual({
            kind: 'paragraph',
            paragraphIndex: 4,
            languageCode: 'fr',
            textSnippet: 'l’Église',
            documentIdentity: identity,
        });
    });
});
