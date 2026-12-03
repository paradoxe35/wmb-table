import { afterEach, describe, expect, it, vi } from 'vitest';

const { existsMock, warnMock, errorMock } = vi.hoisted(() => ({
    existsMock: vi.fn(() => true),
    warnMock: vi.fn(),
    errorMock: vi.fn(),
}));

vi.mock('electron', () => ({ app: { isPackaged: false } }));
vi.mock('electron-log', () => ({ default: { warn: warnMock, error: errorMock, info: vi.fn() } }));
vi.mock('node:fs', async (importOriginal) => ({
    ...(await importOriginal<typeof import('node:fs')>()),
    existsSync: existsMock,
}));

const booksDb = await import('@main/database/books-db');

afterEach(() => {
    booksDb.closeBooksDb();
    vi.clearAllMocks();
    existsMock.mockReturnValue(true);
});

describe('books-db', () => {
    it('logs and stays empty when the file cannot be opened', () => {
        // Outside a build the dev path does not resolve, so opening fails like a corrupt file would.
        booksDb.initializeBooksDb();
        expect(booksDb.getBooksDb()).toBeNull();
        expect(errorMock).toHaveBeenCalled();
    });

    it('logs and stays empty when the file is missing', () => {
        existsMock.mockReturnValue(false);
        booksDb.initializeBooksDb();
        expect(booksDb.getBooksDb()).toBeNull();
        expect(warnMock).toHaveBeenCalledWith(expect.stringContaining('books.sqlite'));
    });
});
