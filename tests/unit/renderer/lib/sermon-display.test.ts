import { describe, expect, it } from 'vitest';
import {
    toSavedSermonRanges,
    toSermonDocumentParagraphs,
    toShownSermonHighlights,
} from '@renderer/lib/sermon-display';
import { buildSermonDocumentIdentity, type HighlightItem } from '@shared/types';

// Paragraph 32 of the English 47-0412 pack, and a song with a note from 57-0101.
const HEBREWS =
    '^Now faith is the substance of things hoped for, the evidence of things not seen.^';
const SONG =
    'And let’s all stand now and sing, ^Only Believe^ while you line up. All right come. ~[Congregation sings ^Only Believe^—Ed.]~';
const PLAIN_PARAGRAPH = 'Good evening, friends.';

const paragraphs = toSermonDocumentParagraphs([
    { paragraphIndex: 32, translationId: 0, sermonId: 0, content: HEBREWS },
    { paragraphIndex: 176, translationId: 0, sermonId: 0, content: SONG },
    { paragraphIndex: 1, translationId: 0, sermonId: 0, content: PLAIN_PARAGRAPH },
]);
const byIndex = new Map(paragraphs.map((paragraph) => [paragraph.paragraphIndex, paragraph]));

/** A highlight the way the app saved it before markup was read: on the raw paragraph it showed. */
function savedHighlight(paragraphIndex: number, raw: string, words: string): HighlightItem {
    const start = raw.indexOf(words);
    return {
        id: `${paragraphIndex}:${words}`,
        groupId: `${paragraphIndex}:${words}`,
        documentTitle: 'Faith Is The Substance',
        documentIdentity: buildSermonDocumentIdentity('47-0412', 0, 'en'),
        paragraphIndex,
        startOffset: start,
        endOffset: start + words.length,
        textSnippet: words,
        color: '#ffeb3b',
        languageCode: 'en',
        createdAt: new Date(0),
        updatedAt: new Date(0),
    };
}

function shownWords(map: Map<number, HighlightItem[]>, paragraphIndex: number): string[] {
    const content = byIndex.get(paragraphIndex)!.content;
    return (map.get(paragraphIndex) ?? []).map((highlight) =>
        content.slice(highlight.startOffset, highlight.endOffset),
    );
}

describe('toSermonDocumentParagraphs', () => {
    it('shows the text without markup and keeps the stored paragraph', () => {
        expect(byIndex.get(32)).toMatchObject({
            content:
                'Now faith is the substance of things hoped for, the evidence of things not seen.',
            segments: [{ type: 'scripture', emphasis: false }],
            markup: HEBREWS,
        });
        expect(byIndex.get(176)!.content).toBe(
            'And let’s all stand now and sing, Only Believe while you line up. All right come. [Congregation sings Only Believe—Ed.]',
        );
        expect(byIndex.get(1)).toMatchObject({
            content: PLAIN_PARAGRAPH,
            markup: PLAIN_PARAGRAPH,
        });
    });

    it('returns nothing for a sermon without paragraphs', () => {
        expect(toSermonDocumentParagraphs([])).toEqual([]);
    });
});

describe('toShownSermonHighlights', () => {
    it('shows highlights saved on marked-up paragraphs on the same words', () => {
        const saved = new Map([
            [
                32,
                [
                    savedHighlight(32, HEBREWS, '^Now faith'),
                    savedHighlight(32, HEBREWS, 'things not seen.^'),
                ],
            ],
            [
                176,
                [
                    savedHighlight(176, SONG, 'Only Believe^ while'),
                    savedHighlight(176, SONG, '~[Congregation sings'),
                ],
            ],
            [1, [savedHighlight(1, PLAIN_PARAGRAPH, 'friends')]],
        ]);

        const shown = toShownSermonHighlights(paragraphs, saved);

        expect(shownWords(shown, 32)).toEqual(['Now faith', 'things not seen.']);
        expect(shownWords(shown, 176)).toEqual(['Only Believe while', '[Congregation sings']);
        expect(shownWords(shown, 1)).toEqual(['friends']);
    });

    it('keeps the rest of each highlight as it was', () => {
        const highlight = { ...savedHighlight(32, HEBREWS, 'faith'), comment: 'Hébreux 11' };
        const [shown] = toShownSermonHighlights(paragraphs, new Map([[32, [highlight]]])).get(32)!;
        expect(shown).toMatchObject({ id: highlight.id, color: '#ffeb3b', comment: 'Hébreux 11' });
    });

    it('leaves out a highlight on markers only and one on a paragraph not shown', () => {
        const markerOnly = { ...savedHighlight(32, HEBREWS, '^'), endOffset: 1 };
        const shown = toShownSermonHighlights(
            paragraphs,
            new Map([
                [32, [markerOnly]],
                [999, [savedHighlight(999, 'Other', 'Other')]],
            ]),
        );
        expect(shown.size).toBe(0);
    });
});

describe('toSavedSermonRanges', () => {
    it('saves a selection of the shown words on the stored paragraph', () => {
        const shownSong = byIndex.get(176)!.content;
        const start = shownSong.indexOf('Only Believe while');
        const [saved] = toSavedSermonRanges(paragraphs, [
            { paragraphIndex: 176, startOffset: start, endOffset: start + 18 },
        ]);
        expect(SONG.slice(saved.startOffset, saved.endOffset)).toBe('Only Believe^ while');
    });

    it('shows a highlight it saved on the words that were selected', () => {
        const content = byIndex.get(32)!.content;
        const selected = { paragraphIndex: 32, startOffset: 4, endOffset: 26 };
        const saved = toSavedSermonRanges(paragraphs, [selected]);
        const highlight = { ...savedHighlight(32, HEBREWS, 'x'), ...saved[0] };

        const shown = toShownSermonHighlights(paragraphs, new Map([[32, [highlight]]]));

        expect(shownWords(shown, 32)).toEqual([content.slice(4, 26)]);
        expect(content.slice(4, 26)).toBe('faith is the substance');
    });

    it('saves every paragraph of a selection that spans several', () => {
        const hebrews = byIndex.get(32)!.content;
        const saved = toSavedSermonRanges(paragraphs, [
            {
                paragraphIndex: 32,
                startOffset: hebrews.indexOf('not seen.'),
                endOffset: hebrews.length,
            },
            { paragraphIndex: 176, startOffset: 0, endOffset: 3 },
        ]);
        expect(HEBREWS.slice(saved[0].startOffset, saved[0].endOffset)).toBe('not seen.');
        expect(SONG.slice(saved[1].startOffset, saved[1].endOffset)).toBe('And');
    });

    it('leaves a range of a paragraph it does not know as it is', () => {
        const range = { paragraphIndex: 999, startOffset: 2, endOffset: 5 };
        expect(toSavedSermonRanges(paragraphs, [range])).toEqual([range]);
    });
});
