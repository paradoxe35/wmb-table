import { describe, expect, it, vi } from 'vitest';

vi.mock('electron-log', () => ({ default: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

const { getDirectorySize, parseFileSizeLabel } = await import('@main/lib/pack-archive');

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

describe('getDirectorySize', () => {
    it('is 0 for a missing directory', () => {
        expect(getDirectorySize('/definitely/not/here')).toBe(0);
    });
});
