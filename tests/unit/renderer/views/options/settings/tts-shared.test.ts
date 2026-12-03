import { describe, expect, it } from 'vitest';
import i18n from '@renderer/i18n';
import { formatBytes, formatMegabytes } from '@renderer/views/options/settings/tts-shared';

const UNITS = [
    ['fr', 'Ko', 'Mo', 'Go'],
    ['en', 'KB', 'MB', 'GB'],
    ['es', 'KB', 'MB', 'GB'],
    ['pt', 'KB', 'MB', 'GB'],
    ['sw', 'KB', 'MB', 'GB'],
] as const;

describe.each(UNITS)('sizes in %s', (language, kilo, mega, giga) => {
    const t = i18n.getFixedT(language);

    it('writes megabytes below one thousand', () => {
        expect(formatMegabytes(500, t)).toBe(`500 ${mega}`);
    });

    it('writes gigabytes from one thousand megabytes', () => {
        expect(formatMegabytes(1000, t)).toBe(`1 ${giga}`);
        expect(formatMegabytes(2000, t)).toBe(`2 ${giga}`);
    });

    it('keeps megabytes when the size is not a whole number of gigabytes', () => {
        expect(formatMegabytes(1500, t)).toBe(`1500 ${mega}`);
    });

    it('writes bytes in the language unit', () => {
        expect(formatBytes(2048, t)).toBe(`2.0 ${kilo}`);
        expect(formatBytes(3 * 1024 * 1024, t)).toBe(`3.0 ${mega}`);
    });
});
