import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BooksChannels, PushChannels } from '@shared/ipc.types';

const { registerHandlerMock, sendToRendererMock, booksService, bookPacks, searchBooksMock } =
    vi.hoisted(() => ({
        registerHandlerMock: vi.fn(),
        sendToRendererMock: vi.fn(),
        booksService: {
            getBooks: vi.fn(),
            getChapters: vi.fn(),
            getChapterContent: vi.fn(),
        },
        bookPacks: {
            installBookPack: vi.fn(),
            deleteBookPack: vi.fn(),
            getInstalledBookPacks: vi.fn(),
        },
        searchBooksMock: vi.fn(),
    }));

vi.mock('@main/ipc/ipc-bridge', () => ({
    registerHandler: registerHandlerMock,
    sendToRenderer: sendToRendererMock,
}));
vi.mock('@main/services/books/books.service', () => booksService);
vi.mock('@main/services/books/book-pack.service', () => bookPacks);
vi.mock('@main/services/books/book-search.service', () => ({ searchBooks: searchBooksMock }));
vi.mock('electron', () => ({ BrowserWindow: { fromWebContents: vi.fn() } }));

const { BrowserWindow } = await import('electron');
const { registerBooksHandlers } = await import('@main/ipc/books.ipc');

function handlerFor(channel: string) {
    const handler = registerHandlerMock.mock.calls.find(([name]) => name === channel)?.[1];
    expect(handler).toBeTypeOf('function');
    return handler as (...args: unknown[]) => Promise<unknown>;
}

describe('registerBooksHandlers', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        registerBooksHandlers();
    });

    it('registers every BooksChannels method', () => {
        const registered = registerHandlerMock.mock.calls.map(([channel]) => channel).sort();
        expect(registered).toEqual(Object.values(BooksChannels).sort());
    });

    it('forwards the read calls to the books service', async () => {
        booksService.getBooks.mockReturnValue(['books']);
        booksService.getChapters.mockReturnValue(['chapters']);
        booksService.getChapterContent.mockResolvedValue(null);
        bookPacks.getInstalledBookPacks.mockReturnValue([{ languageCode: 'fr', sizeOnDisk: 1 }]);

        expect(await handlerFor(BooksChannels.getBooks)({}, null)).toEqual(['books']);
        expect(booksService.getBooks).toHaveBeenCalledWith(null);
        expect(await handlerFor(BooksChannels.getChapters)({}, 2, 'fr')).toEqual(['chapters']);
        expect(booksService.getChapters).toHaveBeenCalledWith(2, 'fr');
        expect(await handlerFor(BooksChannels.getChapterContent)({}, 1, 'en', 99)).toBeNull();
        expect(booksService.getChapterContent).toHaveBeenCalledWith(1, 'en', 99);
        expect(await handlerFor(BooksChannels.getInstalledPacks)({})).toEqual([
            { languageCode: 'fr', sizeOnDisk: 1 },
        ]);
    });

    it('searches with the default mode when none is given', async () => {
        searchBooksMock.mockResolvedValue({ hits: [] });
        await handlerFor(BooksChannels.search)({}, 'fr', 'l’Église', 2);
        expect(searchBooksMock).toHaveBeenCalledWith({
            libraryLang: 'fr',
            query: 'l’Église',
            page: 2,
            mode: 'exact',
        });
        await handlerFor(BooksChannels.search)({}, null, 'grace', 1, 'any');
        expect(searchBooksMock).toHaveBeenLastCalledWith({
            libraryLang: null,
            query: 'grace',
            page: 1,
            mode: 'any',
        });
    });

    it('pushes progress then installed for a successful install', async () => {
        const win = { isDestroyed: () => false };
        vi.mocked(BrowserWindow.fromWebContents).mockReturnValue(win as never);
        bookPacks.installBookPack.mockImplementation(
            async (_lang: string, onProgress: (percentage: number) => void) => onProgress(40),
        );

        await handlerFor(BooksChannels.installPack)({ sender: {} }, 'fr');

        expect(sendToRendererMock.mock.calls).toEqual([
            [win, PushChannels.bookPackDownloadProgress, { languageCode: 'fr', percentage: 40 }],
            [win, PushChannels.bookPackInstalled, { languageCode: 'fr' }],
        ]);
    });

    it('pushes the failure and rethrows it', async () => {
        const win = { isDestroyed: () => false };
        vi.mocked(BrowserWindow.fromWebContents).mockReturnValue(win as never);
        bookPacks.installBookPack.mockRejectedValue(new Error('corrupt zip'));

        await expect(handlerFor(BooksChannels.installPack)({ sender: {} }, 'fr')).rejects.toThrow(
            'corrupt zip',
        );
        expect(sendToRendererMock).toHaveBeenCalledWith(win, PushChannels.bookPackInstallFailed, {
            languageCode: 'fr',
            error: 'corrupt zip',
        });
    });

    it('installs without pushing when the window is gone', async () => {
        vi.mocked(BrowserWindow.fromWebContents).mockReturnValue(null);
        bookPacks.installBookPack.mockImplementation(
            async (_lang: string, onProgress: (percentage: number) => void) => onProgress(10),
        );
        await handlerFor(BooksChannels.installPack)({ sender: {} }, 'en');
        expect(sendToRendererMock).not.toHaveBeenCalled();
    });

    it('deletes a pack', async () => {
        await handlerFor(BooksChannels.deletePack)({}, 'fr');
        expect(bookPacks.deleteBookPack).toHaveBeenCalledWith('fr');
    });
});
