// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BookPageStop } from '@shared/books.types';
import {
    readCurrentBookPage,
    scrollToBookPage,
} from '@renderer/views/document-view/book-page-jump';

const STOPS: BookPageStop[] = [
    { page: '66', lineIndex: 1, offset: null },
    { page: '67', lineIndex: 1, offset: 24 },
    { page: '68', lineIndex: 3, offset: null },
];

/** Document positions of the marks, as if laid out in a 600px-high view. */
const LAYOUT: Record<string, number> = { line1: 100, page67: 400, line3: 900 };
let container: HTMLDivElement;

function layoutKey(element: Element): string | null {
    if (element.matches('.book-page-break')) return `page${element.getAttribute('data-page')}`;
    const line = element.getAttribute('data-paragraph-index');
    return line ? `line${line}` : null;
}

beforeEach(() => {
    document.body.innerHTML = `
        <div id="page-container">
            <p data-paragraph-index="1">Une vraie Église et une <span class="book-page-break" data-page="67"></span>fausse.</p>
            <p data-paragraph-index="2">Suite.</p>
            <p data-paragraph-index="3">Page suivante.</p>
        </div>`;
    container = document.getElementById('page-container') as HTMLDivElement;
    Object.defineProperty(container, 'clientHeight', { value: 600, configurable: true });
    Object.defineProperty(container, 'scrollHeight', { value: 3000, configurable: true });
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
        this: HTMLElement,
    ) {
        const key = layoutKey(this);
        const top = key ? LAYOUT[key] - container.scrollTop : 0;
        return { top, bottom: top + 20, left: 0, right: 0, height: 20 } as DOMRect;
    });
});

afterEach(() => {
    vi.restoreAllMocks();
});

describe('scrollToBookPage', () => {
    it('puts a page turn near the top of the view and flashes only its mark', () => {
        expect(scrollToBookPage(container, STOPS[1])).toBe(true);
        expect(container.scrollTop).toBe(400 - 48);
        const mark = container.querySelector('.book-page-break');
        expect(mark?.classList.contains('book-page-break--flash')).toBe(true);
        expect(container.querySelector('.paragraph-highlight-blink')).toBeNull();
    });

    it('puts the line a page starts with near the top and flashes the line', () => {
        expect(scrollToBookPage(container, STOPS[2])).toBe(true);
        expect(container.scrollTop).toBe(900 - 48);
        expect(
            container
                .querySelector('[data-paragraph-index="3"]')
                ?.classList.contains('paragraph-highlight-blink'),
        ).toBe(true);
    });

    it('does not scroll above the start of the document', () => {
        expect(scrollToBookPage(container, { page: '1', lineIndex: 1, offset: null })).toBe(true);
        expect(container.scrollTop).toBe(52);
        LAYOUT.line1 = 10;
        container.scrollTop = 0;
        scrollToBookPage(container, STOPS[0]);
        expect(container.scrollTop).toBe(0);
        LAYOUT.line1 = 100;
    });

    it('reports a page it cannot find, for a later try', () => {
        expect(scrollToBookPage(container, { page: '99', lineIndex: 1, offset: 5 })).toBe(false);
        expect(scrollToBookPage(container, { page: '99', lineIndex: 42, offset: null })).toBe(
            false,
        );
        expect(scrollToBookPage(null, STOPS[0])).toBe(false);
    });
});

describe('readCurrentBookPage', () => {
    it('is the page whose start has reached the top of the view', () => {
        container.scrollTop = 0;
        expect(readCurrentBookPage(container, STOPS)).toBe('66');
        container.scrollTop = 300;
        expect(readCurrentBookPage(container, STOPS)).toBe('66');
        container.scrollTop = 340;
        expect(readCurrentBookPage(container, STOPS)).toBe('67');
        container.scrollTop = 840;
        expect(readCurrentBookPage(container, STOPS)).toBe('68');
    });

    it('is the page a jump landed on', () => {
        scrollToBookPage(container, STOPS[1]);
        expect(readCurrentBookPage(container, STOPS)).toBe('67');
        scrollToBookPage(container, STOPS[2]);
        expect(readCurrentBookPage(container, STOPS)).toBe('68');
    });

    it('is the first page above the first mark, and nothing without pages', () => {
        LAYOUT.line1 = 300;
        container.scrollTop = 0;
        expect(readCurrentBookPage(container, STOPS)).toBe('66');
        LAYOUT.line1 = 100;
        expect(readCurrentBookPage(container, [])).toBeNull();
    });
});
