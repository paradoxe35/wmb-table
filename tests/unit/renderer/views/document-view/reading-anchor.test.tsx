// @vitest-environment jsdom
import { act, cleanup, render } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '@renderer/i18n';
import type { DocumentIdentity } from '@shared/types';
import { useAppStore } from '@renderer/stores/app.store';
import { useDocumentViewStore } from '@renderer/stores/document-view.store';
import { glideScrollBy } from '@renderer/utils/scroll-glide';
import DocumentBody from '@renderer/views/document-view/document-body';
import {
    captureReadingAnchor,
    hasReadingAnchorDrifted,
    placeAtReadingAnchor,
    readingAnchorTop,
} from '@renderer/views/document-view/reading-anchor';

const PARAGRAPH_TEXTS = Array.from(
    { length: 30 },
    (_, i) => `${i + 1} ${'Au commencement était la Parole. '.repeat(2 + (i % 5))}`,
);

interface LayoutShape {
    scrollerTop: number;
    width: number;
}

const NORMAL: LayoutShape = { scrollerTop: 150, width: 600 };
const READING: LayoutShape = { scrollerTop: 40, width: 400 };

/**
 * A text layout jsdom cannot draw itself: fixed-width characters that wrap at the column width,
 * so a narrower column makes every paragraph taller, as in the app.
 */
class FakeTextLayout {
    readonly lineHeight = 20;
    readonly charWidth = 10;
    readonly gap = 12;
    readonly height = 400;
    scrollTop = 0;
    /** A header inside the view, above the paragraphs. */
    contentAbove = 0;

    constructor(
        readonly scroller: HTMLElement,
        public shape: () => LayoutShape,
    ) {}

    paragraphs(): HTMLElement[] {
        return [...this.scroller.querySelectorAll<HTMLElement>('[data-paragraph-index]')];
    }

    charsPerLine(): number {
        return Math.floor(this.shape().width / this.charWidth);
    }

    paragraphHeight(paragraph: HTMLElement): number {
        const length = paragraph.textContent?.length ?? 0;
        return Math.max(1, Math.ceil(length / this.charsPerLine())) * this.lineHeight;
    }

    paragraphTopInContent(paragraph: HTMLElement): number {
        let top = this.contentAbove;
        for (const other of this.paragraphs()) {
            if (other === paragraph) return top;
            top += this.paragraphHeight(other) + this.gap;
        }
        return top;
    }

    contentHeight(): number {
        return this.paragraphs().reduce(
            (sum, p) => sum + this.paragraphHeight(p) + this.gap,
            this.contentAbove,
        );
    }

    maxScroll(): number {
        return Math.max(0, this.contentHeight() - this.height);
    }

    toViewport(contentTop: number): number {
        return this.shape().scrollerTop + contentTop - this.scrollTop;
    }

    characterRect(paragraph: HTMLElement, offset: number): DOMRect {
        const perLine = this.charsPerLine();
        const top = this.toViewport(
            this.paragraphTopInContent(paragraph) + Math.floor(offset / perLine) * this.lineHeight,
        );
        return new DOMRect(
            (offset % perLine) * this.charWidth,
            top,
            this.charWidth,
            this.lineHeight,
        );
    }

    install(): void {
        Object.defineProperty(this.scroller, 'scrollTop', {
            configurable: true,
            get: () => this.scrollTop,
            set: (value: number) => {
                const before = this.scrollTop;
                this.scrollTop = Math.min(this.maxScroll(), Math.max(0, value));
                if (this.scrollTop !== before) {
                    setTimeout(() => this.scroller.dispatchEvent(new Event('scroll')), 0);
                }
            },
        });
        Object.defineProperty(this.scroller, 'clientHeight', {
            configurable: true,
            get: () => this.height,
        });
        Object.defineProperty(this.scroller, 'scrollHeight', {
            configurable: true,
            get: () => this.contentHeight(),
        });
        this.scroller.getBoundingClientRect = () =>
            new DOMRect(0, this.shape().scrollerTop, this.shape().width, this.height);
        for (const paragraph of this.paragraphs()) {
            paragraph.getBoundingClientRect = () =>
                new DOMRect(
                    0,
                    this.toViewport(this.paragraphTopInContent(paragraph)),
                    this.shape().width,
                    this.paragraphHeight(paragraph),
                );
        }
        const rectOfRange = (range: Range): DOMRect | null => {
            const paragraph =
                range.startContainer.parentElement?.closest<HTMLElement>('[data-paragraph-index]');
            if (!paragraph) return null;
            const walker = document.createTreeWalker(paragraph, NodeFilter.SHOW_TEXT);
            let offset = range.startOffset;
            while (walker.nextNode() && walker.currentNode !== range.startContainer) {
                offset += (walker.currentNode as Text).length;
            }
            return this.characterRect(paragraph, offset);
        };
        Range.prototype.getClientRects = function (this: Range) {
            const rect = rectOfRange(this);
            return (rect ? [rect] : []) as unknown as DOMRectList;
        };
        Range.prototype.getBoundingClientRect = function (this: Range) {
            return rectOfRange(this) ?? new DOMRect();
        };
    }
}

function renderParagraphs(texts: string[], spokenParagraph?: number): HTMLElement {
    const scroller = document.createElement('div');
    for (const [index, text] of texts.entries()) {
        const paragraph = document.createElement('p');
        paragraph.dataset.paragraphIndex = String(index);
        const number = document.createElement('span');
        number.textContent = `${index + 1}`;
        paragraph.append(number);
        if (index === spokenParagraph) {
            const half = Math.floor(text.length / 2);
            const spoken = document.createElement('mark');
            spoken.className = 'tts-active-sentence';
            spoken.textContent = text.slice(half, half + 30);
            paragraph.append(text.slice(0, half), spoken, text.slice(half + 30));
        } else {
            paragraph.append(text);
        }
        scroller.append(paragraph);
    }
    document.body.append(scroller);
    return scroller;
}

const originalRangeRects = Range.prototype.getClientRects;
const originalRangeBox = Range.prototype.getBoundingClientRect;

afterEach(() => {
    cleanup();
    document.body.innerHTML = '';
    Range.prototype.getClientRects = originalRangeRects;
    Range.prototype.getBoundingClientRect = originalRangeBox;
});

describe('reading anchor', () => {
    let shape: LayoutShape;
    let layout: FakeTextLayout;
    let scroller: HTMLElement;

    const setUp = (spokenParagraph?: number) => {
        shape = NORMAL;
        scroller = renderParagraphs(PARAGRAPH_TEXTS, spokenParagraph);
        layout = new FakeTextLayout(scroller, () => shape);
        layout.install();
    };

    it('marks the first whole line in view, not the top of its paragraph', () => {
        setUp();
        scroller.scrollTop = layout.paragraphTopInContent(layout.paragraphs()[10]) + 10;
        const anchor = captureReadingAnchor(scroller, null);

        expect(anchor).not.toBeNull();
        const top = readingAnchorTop(scroller, anchor!)!;
        expect(top).toBeGreaterThanOrEqual(NORMAL.scrollerTop);
        expect(top).toBeLessThan(NORMAL.scrollerTop + layout.lineHeight);
        expect(anchor!.charOffset).toBeGreaterThan(0);
    });

    it('keeps that line at the same height on screen when the column narrows and the view moves up', () => {
        setUp();
        scroller.scrollTop = 1000;
        const anchor = captureReadingAnchor(scroller, null)!;
        const before = readingAnchorTop(scroller, anchor);

        shape = READING;
        placeAtReadingAnchor(scroller, anchor);

        expect(readingAnchorTop(scroller, anchor)).toBe(before);
    });

    it('puts the top line at the top of the view, not under the bars, when they come back', () => {
        setUp();
        shape = READING;
        scroller.scrollTop = 2000;
        const anchor = captureReadingAnchor(scroller, null)!;

        shape = NORMAL;
        placeAtReadingAnchor(scroller, anchor);

        expect(readingAnchorTop(scroller, anchor)).toBe(NORMAL.scrollerTop);
    });

    it('keeps a line lower in the view at its height on the way back', () => {
        setUp();
        shape = READING;
        scroller.scrollTop = 2000;
        const anchor = captureReadingAnchor(scroller, null)!;
        const lower = { ...anchor, top: anchor.top + 200 };
        scroller.scrollTop -= 200;

        shape = NORMAL;
        placeAtReadingAnchor(scroller, lower);

        expect(readingAnchorTop(scroller, lower)).toBe(lower.top);
    });

    it('keeps a line pushed down by a bar where the reader then sees it, not where it was', () => {
        setUp();
        scroller.scrollTop = 1000;
        const anchor = captureReadingAnchor(scroller, null)!;

        shape = { ...NORMAL, scrollerTop: NORMAL.scrollerTop + 40 };
        const pushed = placeAtReadingAnchor(scroller, anchor).anchor;
        shape = READING;
        placeAtReadingAnchor(scroller, pushed);

        expect(readingAnchorTop(scroller, pushed)).toBe(NORMAL.scrollerTop + 40);
    });

    it('tells when the text moved under a still view', () => {
        setUp();
        scroller.scrollTop = 1000;
        const anchor = captureReadingAnchor(scroller, null)!;
        expect(hasReadingAnchorDrifted(scroller, anchor)).toBe(false);

        layout.contentAbove = 120;

        expect(hasReadingAnchorDrifted(scroller, anchor)).toBe(true);
    });

    it('leaves a moved or resized view to the resize handling, not to the drift check', () => {
        setUp();
        scroller.scrollTop = 1000;
        const anchor = captureReadingAnchor(scroller, null)!;

        shape = { ...NORMAL, scrollerTop: NORMAL.scrollerTop + 120 };

        expect(hasReadingAnchorDrifted(scroller, anchor)).toBe(false);
    });

    it('holds the spoken sentence in place while the voice reads', () => {
        setUp(12);
        const spoken = scroller.querySelector('.tts-active-sentence')!;
        scroller.scrollTop =
            layout.paragraphTopInContent(scroller.children[12] as HTMLElement) - 100;
        const before = Range.prototype.getClientRects.call(rangeAtStartOf(spoken))[0].top;

        const anchor = captureReadingAnchor(scroller, null)!;
        shape = READING;
        placeAtReadingAnchor(scroller, anchor);

        expect(anchor.paragraphIndex).toBe('12');
        expect(Range.prototype.getClientRects.call(rangeAtStartOf(spoken))[0].top).toBe(before);
    });

    it('keeps to the top line when the spoken sentence is out of view', () => {
        setUp(25);
        scroller.scrollTop = 300;
        const anchor = captureReadingAnchor(scroller, null)!;

        expect(Number(anchor.paragraphIndex)).toBeLessThan(25);
    });

    it('anchors a paragraph the reader is being taken to at its start', () => {
        setUp();
        scroller.scrollTop = 500;
        const anchor = captureReadingAnchor(scroller, 20)!;

        expect(anchor).toMatchObject({ paragraphIndex: '20', charOffset: 0 });
    });

    it('cannot scroll above the start: the view stays at the top', () => {
        setUp();
        const anchor = captureReadingAnchor(scroller, null)!;

        shape = READING;
        placeAtReadingAnchor(scroller, anchor);

        expect(scroller.scrollTop).toBe(0);
    });

    it('has nothing to mark while the view is hidden', () => {
        setUp();
        Object.defineProperty(scroller, 'clientHeight', { configurable: true, value: 0 });

        expect(captureReadingAnchor(scroller, null)).toBeNull();
    });
});

function rangeAtStartOf(element: Element): Range {
    const range = document.createRange();
    range.setStart(element.firstChild!, 0);
    range.setEnd(element.firstChild!, 1);
    return range;
}

const FUTURE_DOCUMENT: DocumentIdentity = {
    documentType: 'custom',
    customDocumentId: 'future-type',
};

/** A document type that does not exist yet: it only renders paragraphs through the shared body. */
function NewDocumentTypeView({ loading }: { loading: boolean }) {
    const containerRef = useRef<HTMLDivElement>(null);
    const contextTargetRef = useRef<Element | null>(null);
    const zoom = useDocumentViewStore((s) => s.zoom);
    return (
        <DocumentBody
            loading={loading}
            ready
            containerRef={containerRef}
            contextTargetRef={contextTargetRef}
            documentIdentity={FUTURE_DOCUMENT}
            zoom={zoom}
            contextMenuItems={[]}
            header={<div />}
        >
            {PARAGRAPH_TEXTS.map((text, index) => (
                <p key={index} data-paragraph-index={index}>
                    {text}
                </p>
            ))}
        </DocumentBody>
    );
}

describe.each([
    { when: 'its text is there at once', textArrivesLater: false },
    { when: 'its text arrives after it mounts, as the Bible does', textArrivesLater: true },
])('the shared document body keeps the reading place when $when', ({ textArrivesLater }) => {
    let layout: FakeTextLayout;
    let scroller: HTMLElement;
    let resizeCallbacks: (() => void)[] = [];

    const shapeFromDom = (): LayoutShape => {
        const inReadingMode = !!scroller.closest('.reading-mode-content');
        const zoomed = scroller.style.fontSize !== '1.2em';
        const base = inReadingMode ? READING : NORMAL;
        return { ...base, width: zoomed ? base.width - 120 : base.width };
    };

    const nextFrames = () =>
        act(async () => {
            for (let i = 0; i < 6; i++) await new Promise((resolve) => setTimeout(resolve, 20));
        });

    const anchorTop = () => {
        const anchor = (window as unknown as { __anchor: ReturnType<typeof captureReadingAnchor> })
            .__anchor!;
        return readingAnchorTop(scroller, anchor);
    };

    beforeEach(() => {
        vi.stubGlobal('api', { documents: {} });
        useAppStore.setState({ readingMode: false });
        useDocumentViewStore.setState({ zoom: 100 });
        useAppStore.setState({ sidebarHidden: false });
        resizeCallbacks = [];
        vi.stubGlobal(
            'ResizeObserver',
            class {
                constructor(callback: () => void) {
                    resizeCallbacks.push(callback);
                }
                observe() {}
                unobserve() {}
                disconnect() {}
            },
        );
        const { rerender } = render(<NewDocumentTypeView loading={textArrivesLater} />);
        rerender(<NewDocumentTypeView loading={false} />);
        scroller = document.getElementById('page-container')!;
        layout = new FakeTextLayout(scroller, shapeFromDom);
        layout.install();
    });

    afterEach(() => {
        act(() => useAppStore.setState({ readingMode: false }));
        vi.unstubAllGlobals();
    });

    const markAnchor = () => {
        (window as unknown as { __anchor: unknown }).__anchor = captureReadingAnchor(
            scroller,
            null,
        );
    };

    /** A header inside the view grows, as the Bible's title does once its book name loads. */
    const growContentAbove = (pixels: number) => {
        layout.contentAbove += pixels;
        scroller.prepend(document.createElement('div'));
    };

    const scrollTo = (scrollTop: number) => {
        scroller.scrollTop = scrollTop;
        scroller.dispatchEvent(new Event('scroll'));
        (window as unknown as { __anchor: unknown }).__anchor = captureReadingAnchor(
            scroller,
            null,
        );
    };

    it('keeps the line being read in place when reading mode opens and closes', async () => {
        scrollTo(1200);
        const before = anchorTop();

        act(() => useAppStore.getState().toggleReadingMode());
        await nextFrames();
        expect(scroller.closest('.reading-mode-content')).not.toBeNull();
        expect(anchorTop()).toBe(before);

        act(() => useAppStore.getState().toggleReadingMode());
        await nextFrames();
        expect(anchorTop()).toBe(before);
    });

    it('keeps it through several quick toggles', async () => {
        scrollTo(1500);
        const before = anchorTop();

        for (let i = 0; i < 5; i++) act(() => useAppStore.getState().toggleReadingMode());
        await nextFrames();

        expect(anchorTop()).toBe(before);
    });

    it('keeps it when the text size changes', async () => {
        scrollTo(900);
        const before = anchorTop();

        act(() => useDocumentViewStore.getState().setZoom(150));
        await nextFrames();

        expect(anchorTop()).toBe(before);
    });

    it('keeps the line where it is now when the text moved since the last scroll', async () => {
        scrollTo(1200);
        await nextFrames();
        growContentAbove(60);
        await nextFrames();
        markAnchor();
        const before = anchorTop();

        act(() => useAppStore.getState().toggleReadingMode());
        await nextFrames();

        expect(anchorTop()).toBe(before);
    });

    it('keeps where the text is now when the window resizes after content moved it', async () => {
        scrollTo(1200);
        await nextFrames();
        growContentAbove(60);
        await nextFrames();
        markAnchor();
        const before = anchorTop();

        layout.shape = () => ({ ...NORMAL, width: 450 });
        resizeCallbacks.forEach((callback) => callback());
        await nextFrames();

        expect(anchorTop()).toBe(before);
    });

    it('lets the voice follow its sentence right after a toggle', async () => {
        scrollTo(1200);
        await nextFrames();
        act(() => useAppStore.getState().toggleReadingMode());
        const from = scroller.scrollTop;

        glideScrollBy(scroller, 300);
        await act(async () => {
            await new Promise((resolve) => setTimeout(resolve, 900));
        });

        expect(scroller.scrollTop).toBe(from + 300);
    });

    it('lets a saved position restored after a late sidebar toggle win', async () => {
        scrollTo(1200);
        await nextFrames();
        act(() => useAppStore.getState().toggleSidebar());

        for (let i = 0; i < 4; i++) {
            await new Promise((resolve) =>
                requestAnimationFrame(() => {
                    scroller.scrollTop = 500;
                    resolve(null);
                }),
            );
        }
        await nextFrames();

        expect(scroller.scrollTop).toBe(500);
    });

    it('lets the reader scroll right after the toggle', async () => {
        scrollTo(1200);
        act(() => useAppStore.getState().toggleReadingMode());
        await nextFrames();

        scrollTo(400);
        await nextFrames();

        expect(scroller.scrollTop).toBe(400);
    });
});
