#!/usr/bin/env node
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const SOURCES = {
    sermons: {
        database: 'data.sqlite',
        query: 'SELECT code, file_name AS fileName, url FROM language ORDER BY code',
    },
    books: {
        database: 'books.sqlite',
        query: `SELECT l.code, p.file AS fileName, p.url, p.file_size AS fileSize
            FROM book_package p JOIN book_language l ON l.isar_id = p.language_isar_id
            WHERE p.type = '["text"]'
            ORDER BY l.code`,
    },
};

const source = SOURCES[process.argv.includes('--books') ? 'books' : 'sermons'];
const __dirname = dirname(fileURLToPath(import.meta.url));
const dbPath = resolve(__dirname, '..', 'resources', 'database', source.database);
const db = new DatabaseSync(dbPath, { open: true, readOnly: true });

const result = db
    .prepare(source.query)
    .all()
    .map((row) => ({ ...row }));

process.stdout.write(JSON.stringify(result, null, 2) + '\n');
db.close();
