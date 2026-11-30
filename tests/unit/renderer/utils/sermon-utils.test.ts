import { describe, expect, it } from 'vitest';
import { formatSermonDate, namedTranslations } from '@renderer/utils/sermon-utils';
import type { AvailableTranslation } from '@shared/types';

const MARCH_4_1963 = Date.UTC(1963, 2, 4);

describe('formatSermonDate', () => {
    it.each([
        ['en', 'Monday, March 4, 1963'],
        ['fr', 'Lundi 4 mars 1963'],
        ['es', 'Lunes, 4 de marzo de 1963'],
        ['pt', 'Segunda-feira, 4 de março de 1963'],
    ])('follows the %s way of writing months', (language, expected) => {
        expect(formatSermonDate(MARCH_4_1963, language)).toBe(expected);
    });

    it('keeps the capital letters of Swahili month names', () => {
        expect(formatSermonDate(MARCH_4_1963, 'sw')).toMatch(/^[A-Z].*Machi/);
    });
});

function translation(translationId: number, translationName: string | null): AvailableTranslation {
    return { translationId, translationName, languageCode: 'fr', title: 't', hasAudio: false };
}

describe('namedTranslations', () => {
    it('drops the English original, which has no translator', () => {
        expect(namedTranslations([translation(0, null)])).toEqual([]);
    });

    it('keeps every translator of a translated sermon', () => {
        const translations = [translation(3, 'Shp'), translation(7, 'VGR')];
        expect(namedTranslations(translations)).toEqual(translations);
    });
});
