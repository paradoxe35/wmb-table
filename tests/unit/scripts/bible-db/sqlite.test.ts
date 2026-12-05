import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

let dir: string;

beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'wmb-bible-file-'));
});

afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
});

async function writeBible(
    adjust: (chaptersByBook: number[]) => number[] = (chapters) => chapters,
    extraBooks: string[] = [],
): Promise<string> {
    const { CANONICAL_BOOK_CHAPTERS } = await import('../../../../scripts/bible-db/config.mjs');
    const path = join(dir, 'bible.sqlite');
    const db = new DatabaseSync(path);
    db.exec(
        'CREATE TABLE bible_verses (id TEXT PRIMARY KEY, book_name TEXT, book TEXT, testament TEXT, chapter TEXT, verse TEXT, content TEXT)',
    );
    const insert = db.prepare(
        "INSERT INTO bible_verses VALUES (?, 'Book', ?, 'O', ?, '1', 'In the beginning')",
    );
    adjust([...CANONICAL_BOOK_CHAPTERS]).forEach((chapters, index) => {
        const book = `${String(index + 1).padStart(2, '0')}${index < 39 ? 'O' : 'N'}`;
        for (let chapter = 1; chapter <= chapters; chapter++) {
            insert.run(`${book}-${chapter}`, book, String(chapter));
        }
    });
    for (const book of extraBooks) insert.run(`${book}-1`, book, '1');
    db.close();
    return path;
}

describe('scripts/bible-db/sqlite findBibleFileProblems', () => {
    it('accepts a complete Bible', async () => {
        const { findBibleFileProblems } = await import('../../../../scripts/bible-db/sqlite.mjs');

        expect(findBibleFileProblems(await writeBible())).toEqual([]);
    });

    it('accepts extra books and the Hebrew numbering of Malachi', async () => {
        const { findBibleFileProblems } = await import('../../../../scripts/bible-db/sqlite.mjs');
        const path = await writeBible(
            (chapters) => chapters.map((count, index) => (index === 38 ? count - 1 : count)),
            ['69N', '80N'],
        );

        expect(findBibleFileProblems(path)).toEqual([]);
    });

    it('rejects a book missing chapters', async () => {
        const { findBibleFileProblems } = await import('../../../../scripts/bible-db/sqlite.mjs');
        const path = await writeBible((chapters) =>
            chapters.map((count, index) => (index === 18 ? 140 : count)),
        );

        expect(findBibleFileProblems(path)).toEqual(['book 19 has 140 of 150 chapters']);
    });

    it('rejects a missing book', async () => {
        const { findBibleFileProblems } = await import('../../../../scripts/bible-db/sqlite.mjs');
        const path = await writeBible((chapters) =>
            chapters.map((count, index) => (index === 65 ? 0 : count)),
        );

        expect(findBibleFileProblems(path)).toEqual(['book 66 has 0 of 22 chapters']);
    });

    it('rejects a damaged file', async () => {
        const { findBibleFileProblems } = await import('../../../../scripts/bible-db/sqlite.mjs');
        const path = join(dir, 'broken.sqlite');
        writeFileSync(path, 'not a database');

        expect(findBibleFileProblems(path)).toEqual([
            expect.stringContaining('not a readable Bible database'),
        ]);
    });
});
