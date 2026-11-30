import { describe, expect, it } from 'vitest';
import { formatSermonDate } from '@renderer/utils/sermon-utils';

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
