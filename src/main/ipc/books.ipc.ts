import { BrowserWindow } from 'electron';
import { BooksChannels, PushChannels } from '@shared/ipc.types';
import { DEFAULT_SEARCH_MODE } from '@shared/constants';
import { registerHandler, sendToRenderer } from './ipc-bridge';
import * as booksService from '@main/services/books/books.service';
import * as bookPackService from '@main/services/books/book-pack.service';
import { searchBooks } from '@main/services/books/book-search.service';

export function registerBooksHandlers(): void {
    registerHandler(BooksChannels.getBooks, (_event, libraryLang) =>
        booksService.getBooks(libraryLang),
    );

    registerHandler(BooksChannels.getChapters, (_event, bookId, langCode) =>
        booksService.getChapters(bookId, langCode),
    );

    registerHandler(BooksChannels.getChapterContent, (_event, bookId, langCode, chapter) =>
        booksService.getChapterContent(bookId, langCode, chapter),
    );

    registerHandler(BooksChannels.search, (_event, libraryLang, query, page, mode) =>
        searchBooks({ libraryLang, query, page, mode: mode ?? DEFAULT_SEARCH_MODE }),
    );

    registerHandler(BooksChannels.installPack, async (event, languageCode) => {
        const win = BrowserWindow.fromWebContents(event.sender);
        try {
            await bookPackService.installBookPack(languageCode, (percentage) => {
                if (win) {
                    sendToRenderer(win, PushChannels.bookPackDownloadProgress, {
                        languageCode,
                        percentage,
                    });
                }
            });
            if (win) sendToRenderer(win, PushChannels.bookPackInstalled, { languageCode });
        } catch (error) {
            if (win) {
                sendToRenderer(win, PushChannels.bookPackInstallFailed, {
                    languageCode,
                    error: error instanceof Error ? error.message : String(error),
                });
            }
            throw error;
        }
    });

    registerHandler(BooksChannels.deletePack, (_event, languageCode) =>
        bookPackService.deleteBookPack(languageCode),
    );

    registerHandler(BooksChannels.getInstalledPacks, () => bookPackService.getInstalledBookPacks());
}
