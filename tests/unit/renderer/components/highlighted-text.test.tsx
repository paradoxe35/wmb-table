// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { HighlightRange, SearchMode } from '@shared/types';
import HighlightedText from '@renderer/components/highlighted-text';

afterEach(cleanup);

function marks(
    text: string,
    query: string,
    mode: SearchMode,
    highlights?: HighlightRange[],
    maxChars?: number,
): string[] {
    const { container } = render(
        <HighlightedText
            text={text}
            query={query}
            mode={mode}
            highlights={highlights}
            maxChars={maxChars}
        />,
    );
    return Array.from(container.querySelectorAll('mark'), (mark) => mark.textContent ?? '');
}

const rangeOf = (text: string, word: string): HighlightRange => {
    const start = text.indexOf(word);
    return { start, end: start + word.length };
};

describe('HighlightedText', () => {
    it('marks what the search service found, typo matches included', () => {
        const text = 'la justification, la sanctification, le baptême du Saint-Esprit.';
        expect(
            marks(text, 'sanctifcation baptême', 'any', [
                rangeOf(text, 'sanctification'),
                rangeOf(text, 'baptême'),
            ]),
        ).toEqual(['sanctification', 'baptême']);
    });

    it('works the ranges out itself when the service gave none', () => {
        expect(marks('Voici l’Agneau de Dieu.', 'agneau', 'all')).toEqual(['Agneau']);
        expect(marks('Voici l’Agneau de Dieu.', 'agneau', 'all', [])).toEqual(['Agneau']);
    });
});
