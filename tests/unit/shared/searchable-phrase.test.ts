import { describe, expect, it } from 'vitest';
import { findExactPhraseRanges, getHighlightRanges, type WordFolding } from '@shared/searchable';
import type { SearchMode } from '@shared/types';

function phrases(
    text: string,
    query: string,
    folding?: WordFolding,
    mode: SearchMode = 'exact',
): string[] {
    return findExactPhraseRanges(text, query, mode, folding).map((range) =>
        text.slice(range.start, range.end),
    );
}

function highlighted(text: string, query: string, mode: SearchMode = 'exact'): string[] {
    return getHighlightRanges(text, query, mode).map((range) => text.slice(range.start, range.end));
}

describe('findExactPhraseRanges', () => {
    it('marks each place the words follow one another, in any case', () => {
        expect(
            phrases(
                'Voici l’Agneau de Dieu, qui ôte le péché du monde. L’AGNEAU DE DIEU!',
                'agneau de dieu',
            ),
        ).toEqual(['Agneau de Dieu', 'AGNEAU DE DIEU']);
        expect(phrases('Behold the Lamb of God. The lamb of God.', 'Lamb of God')).toEqual([
            'Lamb of God',
            'lamb of God',
        ]);
    });

    it('marks nothing when the words are all there but not next to each other', () => {
        expect(
            phrases('La grâce et la paix de la part de Dieu notre Père.', 'grâce de dieu'),
        ).toEqual([]);
        expect(phrases('God sent His Lamb, the Son of man.', 'lamb of god')).toEqual([]);
    });

    it('needs the words in the order of the query', () => {
        expect(phrases('Dieu de grâce', 'grâce de dieu')).toEqual([]);
    });

    it('reads straight and curly apostrophes alike, on either side', () => {
        const text = "J’aime l’église. Il aime l'église.";
        expect(phrases(text, "l'église")).toEqual(['l’église', "l'église"]);
        expect(phrases(text, 'l’église')).toEqual(['l’église', "l'église"]);
    });

    it('keeps a phrase whole across a hyphen, a dash or punctuation between its words', () => {
        expect(phrases('Le Saint-Esprit est venu.', 'saint esprit')).toEqual(['Saint-Esprit']);
        expect(phrases('Le Saint—Esprit est venu.', 'Saint-Esprit')).toEqual(['Saint—Esprit']);
        expect(phrases('He is the Lamb, of God the Son.', 'lamb of god')).toEqual(['Lamb, of God']);
        expect(
            phrases('ce sont les sept âges de l’église. Église primitive', 'église église'),
        ).toEqual(['église. Église']);
    });

    it('does not take part of a longer word for a phrase word', () => {
        expect(phrases('Les saintes Esprit', 'saint esprit')).toEqual([]);
        expect(phrases('the lambs of gods', 'lamb of god')).toEqual([]);
    });

    it('counts accents unless the folding drops them', () => {
        expect(phrases('l’Eglise primitive', 'église primitive', 'lowercase')).toEqual([]);
        expect(phrases('l’Eglise primitive', 'église primitive', 'accents-and-case')).toEqual([
            'Eglise primitive',
        ]);
        expect(phrases('l’Église primitive', 'église primitive', 'lowercase')).toEqual([
            'Église primitive',
        ]);
    });

    it('does not double count overlapping repeats', () => {
        expect(phrases('Saint saint saint est le Seigneur', 'saint saint')).toEqual([
            'Saint saint',
        ]);
    });

    it('only applies to an exact query of more than one word', () => {
        expect(phrases('Le Saint-Esprit', 'saint esprit', 'lowercase', 'all')).toEqual([]);
        expect(phrases('Le Saint-Esprit', 'esprit')).toEqual([]);
        expect(phrases('Le Saint-Esprit', '')).toEqual([]);
        expect(phrases('', 'saint esprit')).toEqual([]);
    });
});

describe('getHighlightRanges in exact mode', () => {
    it('marks only the adjacent occurrence when the words also occur apart', () => {
        expect(
            highlighted(
                'Le Saint, l’Esprit de vérité, est venu. Puis le Saint-Esprit est descendu.',
                'saint esprit',
            ),
        ).toEqual(['Saint-Esprit']);
    });

    it('folds accents, as the Bible full-text index does', () => {
        expect(highlighted('Voici l’agneau de Dieu', 'Agneau de dieu')).toEqual(['agneau de Dieu']);
        expect(highlighted('La Saintete de Dieu', 'sainteté de dieu')).toEqual([
            'Saintete de Dieu',
        ]);
    });

    it('still marks the words in order when they are only near each other', () => {
        expect(highlighted('la grâce et la paix de la part de Dieu', 'grâce de dieu')).toEqual([
            'grâce et la paix de la part de Dieu',
        ]);
    });

    it('still marks the separate words when they are far apart or out of order', () => {
        expect(highlighted('Dieu est amour, et la grâce vient de Lui', 'grâce de dieu')).toEqual([
            'Dieu',
            'grâce',
            'de',
        ]);
    });
});
