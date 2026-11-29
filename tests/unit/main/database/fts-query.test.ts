import { describe, expect, it } from 'vitest';
import Database from 'better-sqlite3';
import { buildFtsMatchQuery, sanitizeFtsQuery } from '@main/database/fts-query';

const NASTY_QUERIES = [
    'Saint-Esprit',
    "l'amour de Dieu",
    'l’amour de Dieu',
    'Jean 3:16',
    'book_name:Jean',
    '"tant aimé"',
    'a"b"c',
    '« Qui t’a dit »',
    'foi (grande)',
    'amour?',
    'cieux*',
    '^début ~fin',
    '{content}: dieu',
    'NOT dieu',
    'dieu AND',
    'OR',
    'NEAR(dieu amour, 5)',
    'and or not near',
    '-',
    '- -',
    '+dieu -amour',
    '...',
    "'''",
    '""',
    '',
    '   ',
    'é è ê ç',
    '\u0000dieu',
    'x'.repeat(10_000),
];

describe('sanitizeFtsQuery', () => {
    const db = new Database(':memory:');
    db.exec("CREATE VIRTUAL TABLE t USING fts5(content, book_name, tokenize='unicode61')");

    it.each(NASTY_QUERIES)('never produces an FTS5 syntax error for %j', (query) => {
        const match = sanitizeFtsQuery(query);
        if (!match) return;
        expect(() => db.prepare('SELECT count(*) FROM t WHERE t MATCH ?').get(match)).not.toThrow();
    });

    it('quotes each word so operators and column names are plain text', () => {
        expect(sanitizeFtsQuery('NOT book_name:Jean')).toBe('"NOT" "book_name" "Jean"');
    });

    it('returns an empty string when nothing searchable is left', () => {
        expect(sanitizeFtsQuery(' " : * a ')).toBe('');
    });
});

describe('buildFtsMatchQuery', () => {
    const db = new Database(':memory:');
    db.exec("CREATE VIRTUAL TABLE t USING fts5(content, tokenize='unicode61')");
    const verses = [
        'Le Saint-Esprit descendit sur eux.',
        "Christ a aimé l'Église.",
        'Esprit de vérité, il vous conduira.',
        'Il est saint.',
    ];
    for (const content of verses) db.prepare('INSERT INTO t (content) VALUES (?)').run(content);
    const count = (match: string) =>
        (db.prepare('SELECT count(*) AS n FROM t WHERE t MATCH ?').get(match) as { n: number }).n;

    it.each(['any', 'all', 'exact'] as const)(
        'never produces an FTS5 syntax error in %s mode',
        (mode) => {
            for (const query of NASTY_QUERIES) {
                const match = buildFtsMatchQuery(query, mode);
                if (!match) continue;
                expect(() => count(match), `${mode}: ${query}`).not.toThrow();
            }
        },
    );

    it('keeps every word required in all mode, like sanitizeFtsQuery', () => {
        expect(buildFtsMatchQuery('Saint Esprit', 'all')).toBe(sanitizeFtsQuery('Saint Esprit'));
        expect(count(buildFtsMatchQuery('saint esprit', 'all'))).toBe(1);
    });

    it('matches any word in any mode', () => {
        expect(buildFtsMatchQuery('saint esprit', 'any')).toBe('"saint" OR "esprit"');
        expect(count(buildFtsMatchQuery('saint esprit', 'any'))).toBe(3);
    });

    it('matches the words side by side in exact mode', () => {
        expect(count(buildFtsMatchQuery('Saint-Esprit', 'exact'))).toBe(1);
        expect(count(buildFtsMatchQuery('esprit saint', 'exact'))).toBe(0);
        expect(count(buildFtsMatchQuery("l'Église", 'exact'))).toBe(1);
    });

    it('keeps short words inside an exact phrase', () => {
        expect(buildFtsMatchQuery("l'Église", 'exact')).toBe(`"l'Église"`);
    });

    it('returns an empty string when nothing searchable is left', () => {
        for (const mode of ['any', 'all', 'exact'] as const) {
            expect(buildFtsMatchQuery('   ', mode)).toBe('');
            expect(buildFtsMatchQuery('" * :', mode)).toBe('');
        }
    });
});
