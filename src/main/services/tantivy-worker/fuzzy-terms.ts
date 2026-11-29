import { tokenizeQuery } from '@shared/searchable';
import type { HighlightRange, SearchMode } from '@shared/types';

const MIN_WORD_LENGTH_ONE_TYPO = 5;
const MIN_WORD_LENGTH_TWO_TYPOS = 9;
const INDEX_TOKEN = /[\p{Alphabetic}\p{N}]+/gu;

export function getAllowedTypoDistance(word: string): number {
    if (word.length >= MIN_WORD_LENGTH_TWO_TYPOS) return 2;
    if (word.length >= MIN_WORD_LENGTH_ONE_TYPO) return 1;
    return 0;
}

/**
 * Edit distance, a transposition counting as one edit, between `term` and the closest
 * prefix of `token`: what Tantivy's prefix fuzzy term query compares.
 */
function prefixEditDistance(term: string[], token: string[]): number {
    const rows = term.length + 1;
    const columns = token.length + 1;
    const distance: number[][] = Array.from({ length: rows }, (_, row) =>
        Array.from({ length: columns }, (_, column) =>
            row === 0 ? column : column === 0 ? row : 0,
        ),
    );
    for (let row = 1; row < rows; row++) {
        for (let column = 1; column < columns; column++) {
            const substitution = term[row - 1] === token[column - 1] ? 0 : 1;
            let best = Math.min(
                distance[row - 1][column] + 1,
                distance[row][column - 1] + 1,
                distance[row - 1][column - 1] + substitution,
            );
            const transposed =
                row > 1 &&
                column > 1 &&
                term[row - 1] === token[column - 2] &&
                term[row - 2] === token[column - 1];
            if (transposed) best = Math.min(best, distance[row - 2][column - 2] + 1);
            distance[row][column] = best;
        }
    }
    return Math.min(...distance[term.length]);
}

interface FuzzyTerm {
    letters: string[];
    maxDistance: number;
}

function toFuzzyTerms(query: string, mode: SearchMode): FuzzyTerm[] {
    const words = tokenizeQuery(query, mode);
    if (mode === 'exact' && words.length > 1) return [];
    return words
        .map((word) => word.toLowerCase())
        .map((word) => ({ letters: Array.from(word), maxDistance: getAllowedTypoDistance(word) }))
        .filter((term) => term.maxDistance > 0);
}

/**
 * The words of `text` that the typo-tolerant part of `buildModeQuery` matches. Tantivy's
 * snippet generator only marks exact terms, so a line found through a typo match
 * ("nicolaïsme" finding "Nicolaïtes") would otherwise show no highlight at all.
 */
export function findFuzzyTermRanges(
    text: string,
    query: string,
    mode: SearchMode,
): HighlightRange[] {
    const terms = toFuzzyTerms(query, mode);
    if (terms.length === 0) return [];

    const ranges: HighlightRange[] = [];
    for (const match of text.matchAll(INDEX_TOKEN)) {
        const token = Array.from(match[0].toLowerCase());
        const matched = terms.some(
            (term) => prefixEditDistance(term.letters, token) <= term.maxDistance,
        );
        if (matched) ranges.push({ start: match.index, end: match.index + match[0].length });
    }
    return ranges;
}
