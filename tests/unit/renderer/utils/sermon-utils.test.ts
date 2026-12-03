import { describe, expect, it } from 'vitest';
import {
    formatCalendarDay,
    formatSermonDate,
    namedTranslations,
} from '@renderer/utils/sermon-utils';
import type { AvailableTranslation } from '@shared/types';

const MARCH_4_1963 = Date.UTC(1963, 2, 4);

describe('formatCalendarDay', () => {
    const DECEMBER_2_2026 = new Date(2026, 11, 2).getTime();
    const FEBRUARY_3_2027 = new Date(2027, 1, 3).getTime();
    const AUGUST_15_2026 = new Date(2026, 7, 15).getTime();

    it.each([
        ['fr', DECEMBER_2_2026, 'Mercredi 2 décembre 2026'],
        ['fr', FEBRUARY_3_2027, 'Mercredi 3 février 2027'],
        ['fr', AUGUST_15_2026, 'Samedi 15 août 2026'],
        ['en', DECEMBER_2_2026, 'Wednesday, December 2, 2026'],
        ['es', DECEMBER_2_2026, 'Miércoles, 2 de diciembre de 2026'],
        ['es', AUGUST_15_2026, 'Sábado, 15 de agosto de 2026'],
        ['pt', DECEMBER_2_2026, 'Quarta-feira, 2 de dezembro de 2026'],
        ['pt', FEBRUARY_3_2027, 'Quarta-feira, 3 de fevereiro de 2027'],
    ])('writes a %s day only with the capitals of that language', (language, dayMs, expected) => {
        expect(formatCalendarDay(dayMs, language)).toBe(expected);
    });

    it('keeps the capital letters of Swahili day and month names', () => {
        const label = formatCalendarDay(DECEMBER_2_2026, 'sw');
        expect(label).toMatch(/^Jumatano/);
        expect(label).toContain('Desemba');
        expect(label).toContain('2026');
    });

    it('names the local day east of Greenwich, where local midnight is still yesterday in UTC', () => {
        const previousTimeZone = process.env.TZ;
        process.env.TZ = 'Europe/Paris';
        try {
            const localMidnight = new Date(2026, 11, 2).getTime();
            expect(formatCalendarDay(localMidnight, 'en')).toBe('Wednesday, December 2, 2026');
        } finally {
            if (previousTimeZone === undefined) delete process.env.TZ;
            else process.env.TZ = previousTimeZone;
        }
    });

    it('falls back to French for a language the app has no date format for', () => {
        expect(formatCalendarDay(DECEMBER_2_2026, 'xx')).toBe('Mercredi 2 décembre 2026');
    });
});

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
