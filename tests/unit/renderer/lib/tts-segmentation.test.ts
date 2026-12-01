import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { segmentParagraphsBySentence } from '@renderer/lib/tts-segmentation';
import type { TtsSegment } from '@shared/tts.types';

const LONG_BEFORE = 'This is a rather long sentence that has more than forty characters.';
const LONG_AFTER = 'And this is another long sentence with more than forty characters.';

beforeAll(() => {
    const realFetch = globalThis.fetch;
    // sentencex-wasm fetches its .wasm next to its JS; Node's fetch cannot read file: URLs.
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = input instanceof URL ? input : new URL(String(input), 'file:///');
        if (url.protocol !== 'file:') return realFetch(input, init);
        return new Response(await readFile(fileURLToPath(url)), {
            headers: { 'content-type': 'application/wasm' },
        });
    });
});

async function segment(content: string, language = 'en'): Promise<TtsSegment[]> {
    return segmentParagraphsBySentence([{ paragraphIndex: 1, content }], language);
}

function spoken(segments: TtsSegment[]): string {
    return segments.map((s) => s.text).join(' | ');
}

function unhighlightedCharacters(content: string, segments: TtsSegment[]): string {
    return [...content]
        .filter((_, i) => !segments.some((s) => i >= s.startOffset && i < s.endOffset))
        .join('');
}

function expectEverySpokenRangeToMatchItsText(content: string, segments: TtsSegment[]): void {
    for (const s of segments) {
        expect(s.text.replace(/\s+/g, '')).toBe(
            content.slice(s.startOffset, s.endOffset).replace(/\s+/g, ''),
        );
    }
}

describe('segmentParagraphsBySentence', () => {
    it('speaks a number that sentencex cuts out as its own sentence inside a merged one', async () => {
        const content =
            'Remember this, that “Q”…What was that called for? 25. Q-25 to 35 first. Q-25 to 35. Look on your card.';
        const segments = await segment(content);

        expect(segments).toHaveLength(1);
        expect(segments[0].text.replace(/\s+/g, ' ')).toContain('called for? 25. Q-25');
        expectEverySpokenRangeToMatchItsText(content, segments);
    });

    it('speaks and highlights a number between two long sentences', async () => {
        const content = `${LONG_BEFORE} 60? ${LONG_AFTER}`;
        const segments = await segment(content);

        expect(spoken(segments)).toContain('60?');
        expect(unhighlightedCharacters(content, segments).trim()).toBe('');
        expectEverySpokenRangeToMatchItsText(content, segments);
    });

    it('speaks a number in French and Spanish', async () => {
        for (const [language, content] of [
            ['fr', 'Combien avions-nous fait passer hier soir ? 1 à 15 ? C’était à une place.'],
            ['es', `¿Cuál fue llamada? 25. Q-25 al 35 primero. Miren su tarjeta.`],
        ]) {
            const segments = await segment(content, language);
            expect(unhighlightedCharacters(content, segments).replace(/[\s?¿.]/g, '')).toBe('');
            expectEverySpokenRangeToMatchItsText(content, segments);
        }
    });

    it('still leaves out a piece of punctuation only between two long sentences', async () => {
        for (const piece of ['...', '…?']) {
            const segments = await segment(`${LONG_BEFORE} ${piece} ${LONG_AFTER}`);
            expect(segments.map((s) => s.text)).toEqual([LONG_BEFORE, LONG_AFTER]);
        }
    });

    it('still does not read a paragraph that is only numbers', async () => {
        expect(await segment('25.')).toEqual([]);
        expect(await segment('25. 30.')).toEqual([]);
    });

    it('keeps the segments of text without numbers as they were', async () => {
        const content = `${LONG_BEFORE} Short one. ${LONG_AFTER}`;
        const segments = await segment(content);

        expect(segments.map((s) => [s.startOffset, s.endOffset, s.text])).toEqual([
            [0, 79, `${LONG_BEFORE}  Short one.`],
            [79, 145, LONG_AFTER],
        ]);
    });
});
