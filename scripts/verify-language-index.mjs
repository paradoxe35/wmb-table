#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Index, Query } from '@pngwasi/node-tantivy-binding';

const REQUIRED_FIELDS = ['sermon_date', 'line_index', 'translation_id', 'unstemmed_content'];
const SAMPLE_DOCS = 200;
const CONTENT_FIELD = 'unstemmed_content';

function fail(reason) {
    process.stdout.write(JSON.stringify({ ok: false, reason }) + '\n');
    process.exit(1);
}

function mostFrequentWord(texts) {
    const counts = new Map();
    for (const text of texts) {
        for (const word of text.toLowerCase().split(/[^\p{Alphabetic}\p{N}]+/u)) {
            if ([...word].length < 3) continue;
            counts.set(word, (counts.get(word) ?? 0) + 1);
        }
    }
    let best = null;
    for (const [word, count] of counts) {
        if (!best || count > best.count) best = { word, count };
    }
    return best?.word ?? null;
}

const indexDir = process.argv[2];
if (!indexDir) fail('usage: verify-language-index.mjs <extracted index dir>');

let fieldNames;
try {
    const meta = JSON.parse(readFileSync(join(indexDir, 'meta.json'), 'utf-8'));
    fieldNames = meta.schema.map((field) => field.name);
} catch (error) {
    fail(`unreadable meta.json: ${error.message}`);
}

const missingFields = REQUIRED_FIELDS.filter((name) => !fieldNames.includes(name));
if (missingFields.length > 0) fail(`schema lacks ${missingFields.join(', ')}`);

let index;
try {
    index = Index.open(indexDir);
} catch (error) {
    fail(`index does not open: ${error.message}`);
}

const searcher = index.searcher();
const docs = searcher.numDocs;
if (docs === 0) fail('index has no documents');

const sample = searcher.search(Query.allQuery(), SAMPLE_DOCS, false);
const texts = sample.hits.map((hit) => {
    const dict = searcher.doc(hit.docAddress).toDict();
    return String(dict[CONTENT_FIELD]?.[0] ?? '');
});

const term = mostFrequentWord(texts);
if (!term) fail('no searchable word in the sampled documents');

const hits = searcher.search(Query.termQuery(index.schema, CONTENT_FIELD, term), 1, true).count;
if (!hits) fail(`search for "${term}" returned no hits`);

process.stdout.write(JSON.stringify({ ok: true, docs, term, hits }) + '\n');
