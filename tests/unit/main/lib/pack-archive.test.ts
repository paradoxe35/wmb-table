import { describe, expect, it, vi } from 'vitest';

vi.mock('electron-log', () => ({ default: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

const { getDirectorySize, matchesFileSizeLabel, parseFileSizeLabel } =
    await import('@main/lib/pack-archive');

describe('parseFileSizeLabel', () => {
    it.each([
        ['6.90 MB', Math.round(6.9 * 1024 * 1024)],
        ['0.87 MB', Math.round(0.87 * 1024 * 1024)],
        ['512 KB', 512 * 1024],
        ['1.5 GB', Math.round(1.5 * 1024 ** 3)],
        ['42 B', 42],
        ['0.00 MB', 0],
        ['', 0],
        [null, 0],
        ['unknown', 0],
    ])('parses %s', (label, expected) => {
        expect(parseFileSizeLabel(label)).toBe(expected);
    });
});

describe('matchesFileSizeLabel', () => {
    it.each<[number, string | null, boolean]>([
        [191909715, '183.02 MB', true],
        [176511072, '183.02 MB', false],
        [176511072, '168.33 MB', true],
        [Math.round(183.026 * 1024 ** 2), '183.02 MB', false],
        [Math.round(183.016 * 1024 ** 2), '183.02 MB', true],
        [512 * 1024, '512 KB', true],
        [513 * 1024, '512 KB', false],
        [191909715, '', false],
        [191909715, null, false],
        [191909715, 'unknown', false],
    ])('%d bytes against "%s" is %s', (bytes, label, expected) => {
        expect(matchesFileSizeLabel(bytes, label)).toBe(expected);
    });
});

describe('getDirectorySize', () => {
    it('is 0 for a missing directory', () => {
        expect(getDirectorySize('/definitely/not/here')).toBe(0);
    });
});
