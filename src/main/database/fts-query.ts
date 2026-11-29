import type { SearchMode } from '@shared/types';

function toPlainWords(raw: string): string[] {
    return raw
        .replace(/[\p{Cc}"(){}*:^~]/gu, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .split(' ')
        .filter(Boolean);
}

function quotedWords(raw: string): string[] {
    return toPlainWords(raw)
        .filter((w) => w.length >= 2)
        .map((w) => `"${w}"`);
}

/**
 * Turns free text into an FTS5 MATCH expression that cannot be a syntax error: every word
 * becomes a quoted phrase, so hyphens, apostrophes, colons and AND/OR/NOT/NEAR are plain text.
 * Returns an empty string when nothing searchable is left; FTS5 rejects an empty MATCH.
 */
export function sanitizeFtsQuery(raw: string): string {
    return quotedWords(raw).join(' ');
}

/** Like `sanitizeFtsQuery`, with the words joined as the search mode asks. */
export function buildFtsMatchQuery(raw: string, mode: SearchMode): string {
    if (mode === 'any') return quotedWords(raw).join(' OR ');
    if (mode === 'all') return sanitizeFtsQuery(raw);
    const phrase = toPlainWords(raw).join(' ');
    return /[\p{L}\p{N}]/u.test(phrase) ? `"${phrase}"` : '';
}
