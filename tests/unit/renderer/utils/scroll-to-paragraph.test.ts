// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { scrollToDocumentStart, scrollToParagraph } from '@renderer/utils/scroll-to-paragraph';

function documentWith(count: number): HTMLElement {
    const container = document.createElement('div');
    for (let index = 1; index <= count; index++) {
        const paragraph = document.createElement('p');
        paragraph.dataset.paragraphIndex = String(index);
        container.append(paragraph);
    }
    document.body.append(container);
    container.scrollTop = 400;
    return container;
}

describe('scrollToDocumentStart', () => {
    it('goes to the top and flashes no paragraph', () => {
        const container = documentWith(3);
        expect(scrollToDocumentStart(container)).toBe(true);
        expect(container.scrollTop).toBe(0);
        expect(container.querySelector('.paragraph-highlight-blink')).toBeNull();
    });

    it('waits until the document has paragraphs', () => {
        expect(scrollToDocumentStart(documentWith(0))).toBe(false);
        expect(scrollToDocumentStart(null)).toBe(false);
    });

    it('differs from landing on a paragraph, which flashes it', () => {
        const container = documentWith(3);
        expect(scrollToParagraph(container, 1)).toBe(true);
        expect(container.querySelector('.paragraph-highlight-blink')).not.toBeNull();
    });
});
