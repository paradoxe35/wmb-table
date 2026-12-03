import { beforeEach, describe, expect, it, vi } from 'vitest';

const { getPreferredSystemLanguages, getLocale } = vi.hoisted(() => ({
    getPreferredSystemLanguages: vi.fn<() => string[]>(),
    getLocale: vi.fn<() => string>(),
}));

vi.mock('electron', () => ({ app: { getPreferredSystemLanguages, getLocale } }));

import { readSystemLanguages } from '@main/lib/system-languages';

describe('readSystemLanguages', () => {
    beforeEach(() => {
        getPreferredSystemLanguages.mockReset();
        getLocale.mockReset();
    });

    it('returns the computer languages in preference order', () => {
        getPreferredSystemLanguages.mockReturnValue(['es-MX', 'es']);
        getLocale.mockReturnValue('es-419');
        expect(readSystemLanguages()).toEqual(['es-MX', 'es']);
    });

    it('falls back to the app locale when the computer gives no list', () => {
        getPreferredSystemLanguages.mockReturnValue([]);
        getLocale.mockReturnValue('en-US');
        expect(readSystemLanguages()).toEqual(['en-US']);
    });

    it('returns an empty list when neither is known', () => {
        getPreferredSystemLanguages.mockReturnValue([]);
        getLocale.mockReturnValue('');
        expect(readSystemLanguages()).toEqual([]);
    });
});
