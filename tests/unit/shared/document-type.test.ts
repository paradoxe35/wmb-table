import { describe, expect, it } from 'vitest';
import { hasKnownDocumentType, isKnownDocumentType } from '@shared/document-type';
import { getDocumentIdentityKey, type DocumentIdentity } from '@shared/types';

const futureIdentity = (id: string) =>
    ({ documentType: 'magazine', magazineId: id }) as unknown as DocumentIdentity;

describe('isKnownDocumentType', () => {
    it.each(['sermon', 'custom', 'bible', 'book'])('knows %s', (type) => {
        expect(isKnownDocumentType(type)).toBe(true);
    });

    it.each([
        'magazine',
        '',
        'Sermon',
        ' book',
        'toString',
        'constructor',
        '__proto__',
        'hasOwnProperty',
        null,
        undefined,
        1,
        {},
        ['book'],
    ])('does not know %j', (type) => {
        expect(isKnownDocumentType(type)).toBe(false);
    });
});

describe('hasKnownDocumentType', () => {
    it('checks the type of an identity and refuses a missing one', () => {
        expect(hasKnownDocumentType({ documentType: 'bible' })).toBe(true);
        expect(hasKnownDocumentType({ documentType: 'magazine' })).toBe(false);
        expect(hasKnownDocumentType({})).toBe(false);
        expect(hasKnownDocumentType(null)).toBe(false);
        expect(hasKnownDocumentType(undefined)).toBe(false);
    });
});

describe('getDocumentIdentityKey for a type from a newer version', () => {
    it('gives each unknown document its own stable key', () => {
        const first = getDocumentIdentityKey(futureIdentity('m1'));
        expect(first).toBe(getDocumentIdentityKey(futureIdentity('m1')));
        expect(first).not.toBe(getDocumentIdentityKey(futureIdentity('m2')));
        expect(first.startsWith('unknown:')).toBe(true);
    });
});
