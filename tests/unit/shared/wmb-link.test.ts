import { describe, expect, it } from 'vitest';
import {
    buildBibleWmbLink,
    buildBookWmbLink,
    buildDocWmbLink,
    buildSermonWmbLink,
    parseWmbLink,
    type BookWmbRef,
} from '@shared/wmb-link';

describe('book wmb links', () => {
    it.each<[BookWmbRef, string]>([
        [
            { type: 'book', bookId: 1, languageCode: 'fr', chapter: 2, line: 4 },
            'wmb://book/1/fr/2/4',
        ],
        [{ type: 'book', bookId: 2, languageCode: 'en', chapter: 0 }, 'wmb://book/2/en/0'],
        [
            { type: 'book', bookId: 1, languageCode: 'en', chapter: 0, line: 1 },
            'wmb://book/1/en/0/1',
        ],
    ])('builds and parses %j', (ref, link) => {
        expect(buildBookWmbLink(ref)).toBe(link);
        expect(parseWmbLink(link)).toEqual(ref);
    });

    it('treats an empty line segment as no line', () => {
        expect(parseWmbLink('wmb://book/2/pt/12/')).toEqual({
            type: 'book',
            bookId: 2,
            languageCode: 'pt',
            chapter: 12,
        });
    });

    it.each([
        'wmb://book',
        'wmb://book/1',
        'wmb://book/1/fr',
        'wmb://book/x/fr/2/4',
        'wmb://book/1/fr/x/4',
        'wmb://book/1//2/4',
    ])('rejects %s', (link) => {
        expect(parseWmbLink(link)).toBeNull();
    });

    it('leaves the other link types unchanged', () => {
        const sermon = buildSermonWmbLink({
            type: 'sermon',
            sermonId: '56-0805',
            languageCode: 'fr',
            translationId: 3,
            paragraphIndex: 45,
        });
        const bible = buildBibleWmbLink({
            type: 'bible',
            bookCode: '06O',
            chapter: '1',
            verse: '9',
            bibleVersionAbbreviation: 'lsg',
            bookName: 'Josué',
        });
        const doc = buildDocWmbLink({ type: 'doc', documentId: 'd1', title: "L'amour" });

        expect(sermon).toBe('wmb://sermon/56-0805/fr/3/45');
        expect(parseWmbLink(sermon)?.type).toBe('sermon');
        expect(parseWmbLink(bible)).toMatchObject({ type: 'bible', bookName: 'Josué' });
        expect(parseWmbLink(doc)).toEqual({ type: 'doc', documentId: 'd1', title: "L'amour" });
    });
});
