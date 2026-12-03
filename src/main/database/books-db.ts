import { app } from 'electron';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import log from 'electron-log';

let booksSqlite: Database.Database | null = null;

function getBooksDbPath(): string {
    if (app.isPackaged) {
        return join(process.resourcesPath, 'database', 'books.sqlite');
    }
    return join(__dirname, '../../resources/database/books.sqlite');
}

/** A missing or unreadable books catalogue disables the Books feature instead of the app. */
export function initializeBooksDb(): void {
    const dbPath = getBooksDbPath();
    if (!existsSync(dbPath)) {
        log.warn(`[books-db] Books catalogue not found at ${dbPath}; books are disabled`);
        return;
    }

    try {
        booksSqlite = new Database(dbPath, { readonly: true, fileMustExist: true });
    } catch (error) {
        log.error('[books-db] Failed to open the books catalogue:', error);
        booksSqlite = null;
    }
}

export function getBooksDb(): Database.Database | null {
    return booksSqlite;
}

export function closeBooksDb(): void {
    if (booksSqlite) {
        booksSqlite.close();
        booksSqlite = null;
    }
}

export function _setBooksDbForTesting(sqlite: Database.Database | null): void {
    booksSqlite = sqlite;
}
