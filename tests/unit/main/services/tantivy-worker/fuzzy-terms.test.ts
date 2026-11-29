import { describe, expect, it } from 'vitest';
import {
    findFuzzyTermRanges,
    getAllowedTypoDistance,
} from '@main/services/tantivy-worker/fuzzy-terms';
import type { SearchMode } from '@shared/types';

function marked(text: string, query: string, mode: SearchMode = 'all'): string[] {
    return findFuzzyTermRanges(text, query, mode).map((range) =>
        text.slice(range.start, range.end),
    );
}

describe('getAllowedTypoDistance', () => {
    it('allows no typo under 5 letters, one from 5 and two from 9', () => {
        expect(getAllowedTypoDistance('foi')).toBe(0);
        expect(getAllowedTypoDistance('grâce')).toBe(1);
        expect(getAllowedTypoDistance('nicolaïsme')).toBe(2);
    });
});

describe('findFuzzyTermRanges', () => {
    it('marks the word a typo-tolerant query found', () => {
        expect(marked('Que sont ces Nicolaïtes? Ce mot vient du grec.', 'nicolaïsme')).toEqual([
            'Nicolaïtes',
        ]);
    });

    it('marks the whole word when only its start is close, as a prefix query matches', () => {
        expect(marked('les églises de Dieu', 'église')).toEqual(['églises']);
    });

    it('counts a swap of two letters as one typo', () => {
        expect(marked('la sainte église', 'égilse')).toEqual(['église']);
    });

    it('does not mark words further away than the allowed distance', () => {
        expect(marked('la sainte église', 'égarée')).toEqual([]);
        expect(marked('la foi et la loi', 'foi')).toEqual([]);
    });

    it('keeps accents significant, as the index does', () => {
        expect(marked('Il a prié', 'pries')).toEqual([]);
        expect(marked('Il a prié longtemps', 'priée')).toEqual(['prié']);
    });

    it('checks every query word in "any" and "all" modes', () => {
        expect(marked('Les Nicolaïtes à Pergame', 'pergam nicolaïsme', 'any')).toEqual([
            'Nicolaïtes',
            'Pergame',
        ]);
    });

    it('marks nothing for a multi-word exact phrase, which is not typo tolerant', () => {
        expect(marked('Les Nicolaïtes à Pergame', 'nicolaïsme pergame', 'exact')).toEqual([]);
        expect(marked('Les Nicolaïtes à Pergame', 'nicolaïsme', 'exact')).toEqual(['Nicolaïtes']);
    });

    it('works on other scripts and on empty input', () => {
        expect(marked('Николаиты в Пергаме', 'николаитов')).toEqual(['Николаиты']);
        expect(marked('', 'nicolaïsme')).toEqual([]);
        expect(marked('Les Nicolaïtes', '   ')).toEqual([]);
    });
});
