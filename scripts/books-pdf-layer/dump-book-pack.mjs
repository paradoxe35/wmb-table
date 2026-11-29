#!/usr/bin/env node
/**
 * Writes the lines of books 1 and 2 of a book pack (Tantivy index) as JSON, read with the
 * binding the app uses, so the layer is keyed on exactly the text the app shows.
 *
 * Usage: node scripts/books-pdf-layer/dump-book-pack.mjs <index dir> <out.json>
 */

import { writeFileSync } from 'node:fs';
import { Index, Query } from '@pngwasi/node-tantivy-binding';

const BOOK_IDS = [1, 2];

const first = (doc, field) => (doc[field] ? doc[field][0] : null);

function readBook(index, bookId) {
    const searcher = index.searcher();
    const query = Query.termQuery(index.schema, 'book_id', bookId);
    const count = searcher.search(query, 1, true).count ?? 0;
    if (count === 0) return [];
    return searcher.search(query, count, true).hits.map((hit) => {
        const doc = searcher.doc(hit.docAddress).toDict();
        return {
            book_id: Number(first(doc, 'book_id')),
            chapter_index: Number(first(doc, 'chapter_index')),
            line_index: Number(first(doc, 'line_index')),
            content_kind: Number(first(doc, 'content_kind')),
            text: first(doc, 'unstemmed_content') ?? '',
        };
    });
}

const [indexDir, outPath] = process.argv.slice(2);
if (!indexDir || !outPath) {
    console.error('Usage: node dump-book-pack.mjs <index dir> <out.json>');
    process.exit(2);
}
const index = Index.open(indexDir);
const rows = BOOK_IDS.flatMap((bookId) => readBook(index, bookId));
rows.sort(
    (a, b) =>
        a.book_id - b.book_id || a.chapter_index - b.chapter_index || a.line_index - b.line_index,
);
writeFileSync(outPath, JSON.stringify(rows));
