/**
 * The place the reader is at: one character and the height on screen where it is drawn.
 * A character rather than a paragraph top, because a paragraph changes height when its column
 * changes width, so its top says little about the line being read.
 */
export interface ReadingAnchor {
    paragraphIndex: string;
    charOffset: number;
    top: number;
    /** As last seen, to tell whether something else moved the view or the text since. */
    drawnTop: number;
    scrollTop: number;
    viewTop: number;
    viewHeight: number;
}

export interface PlacedReadingAnchor {
    anchor: ReadingAnchor;
    moved: number;
}

const PARAGRAPH_SELECTOR = '[data-paragraph-index]';
const SPOKEN_SENTENCE_SELECTOR = '.tts-active-sentence';
const LINE_TOLERANCE_PX = 1;

interface VisibleArea {
    top: number;
    bottom: number;
}

function visibleArea(scroller: HTMLElement): VisibleArea | null {
    if (!scroller.isConnected || scroller.clientHeight <= 0) return null;
    const top = scroller.getBoundingClientRect().top;
    return { top, bottom: top + scroller.clientHeight };
}

/** A paragraph's text nodes with where each starts, to reach any character by halving. */
class ParagraphText {
    readonly nodes: Text[] = [];
    readonly starts: number[] = [];
    readonly length: number;

    constructor(paragraph: Element) {
        const walker = document.createTreeWalker(paragraph, NodeFilter.SHOW_TEXT);
        let length = 0;
        while (walker.nextNode()) {
            const node = walker.currentNode as Text;
            this.nodes.push(node);
            this.starts.push(length);
            length += node.length;
        }
        this.length = length;
    }

    offsetOf(node: Node): number | null {
        const index = this.nodes.indexOf(node as Text);
        return index === -1 ? null : this.starts[index];
    }

    characterTop(offset: number): number | null {
        if (offset < 0 || offset >= this.length) return null;
        let low = 0;
        let high = this.nodes.length - 1;
        while (low < high) {
            const middle = Math.ceil((low + high) / 2);
            if (this.starts[middle] <= offset) low = middle;
            else high = middle - 1;
        }
        const node = this.nodes[low];
        const at = offset - this.starts[low];
        const range = document.createRange();
        range.setStart(node, at);
        range.setEnd(node, at + 1);
        const rect = Array.from(range.getClientRects()).find((box) => box.height > 0);
        return rect ? rect.top : null;
    }

    /** Collapsed spaces have no box, so this looks on to the next character that is drawn. */
    drawnCharacterFrom(offset: number, end: number): { offset: number; top: number } | null {
        for (let at = offset; at < end; at++) {
            const top = this.characterTop(at);
            if (top != null) return { offset: at, top };
        }
        return null;
    }

    /** Lines only go down as the text goes on, so the first line below `y` is found by halving. */
    firstCharacterBelow(y: number): number | null {
        let low = 0;
        let high = this.length;
        while (low < high) {
            const middle = Math.floor((low + high) / 2);
            const drawn = this.drawnCharacterFrom(middle, high);
            if (!drawn || drawn.top >= y - LINE_TOLERANCE_PX) high = middle;
            else low = drawn.offset + 1;
        }
        return this.drawnCharacterFrom(low, this.length)?.offset ?? null;
    }
}

function paragraphsOf(scroller: HTMLElement): HTMLElement[] {
    return Array.from(scroller.querySelectorAll<HTMLElement>(PARAGRAPH_SELECTOR));
}

function firstParagraphReaching(paragraphs: HTMLElement[], y: number): number {
    let low = 0;
    let high = paragraphs.length;
    while (low < high) {
        const middle = Math.floor((low + high) / 2);
        if (paragraphs[middle].getBoundingClientRect().bottom > y) high = middle;
        else low = middle + 1;
    }
    return low;
}

function findParagraph(scroller: HTMLElement, paragraphIndex: string): HTMLElement | null {
    return scroller.querySelector<HTMLElement>(`[data-paragraph-index="${paragraphIndex}"]`);
}

function spokenSentenceInView(
    scroller: HTMLElement,
    area: VisibleArea,
): { paragraph: HTMLElement; charOffset: number } | null {
    const spoken = scroller.querySelector(SPOKEN_SENTENCE_SELECTOR);
    const paragraph = spoken?.closest<HTMLElement>(PARAGRAPH_SELECTOR);
    const firstText = spoken && new ParagraphText(spoken).nodes[0];
    if (!paragraph || !firstText) return null;
    const text = new ParagraphText(paragraph);
    const charOffset = text.offsetOf(firstText);
    const top = charOffset == null ? null : text.characterTop(charOffset);
    if (charOffset == null || top == null || top < area.top || top >= area.bottom) return null;
    return { paragraph, charOffset };
}

function anchorAt(
    scroller: HTMLElement,
    area: VisibleArea,
    paragraph: HTMLElement,
    charOffset: number,
): ReadingAnchor | null {
    const top = new ParagraphText(paragraph).characterTop(charOffset);
    const paragraphIndex = paragraph.dataset.paragraphIndex;
    if (top == null || paragraphIndex == null) return null;
    return {
        paragraphIndex,
        charOffset,
        top,
        drawnTop: top,
        scrollTop: scroller.scrollTop,
        viewTop: area.top,
        viewHeight: area.bottom - area.top,
    };
}

/**
 * Takes the place to keep: a paragraph the reader is being taken to, else the sentence the voice
 * is reading when it is in view, else the first whole line at the top of the view.
 */
export function captureReadingAnchor(
    scroller: HTMLElement,
    targetParagraphIndex: number | null,
): ReadingAnchor | null {
    const area = visibleArea(scroller);
    if (!area) return null;

    const target =
        targetParagraphIndex != null ? findParagraph(scroller, String(targetParagraphIndex)) : null;
    if (target) return anchorAt(scroller, area, target, 0);

    const spoken = spokenSentenceInView(scroller, area);
    if (spoken) return anchorAt(scroller, area, spoken.paragraph, spoken.charOffset);

    const paragraphs = paragraphsOf(scroller);
    const index = firstParagraphReaching(paragraphs, area.top);
    const paragraph = paragraphs[index];
    if (!paragraph) return null;
    const charOffset = new ParagraphText(paragraph).firstCharacterBelow(area.top);
    if (charOffset != null) return anchorAt(scroller, area, paragraph, charOffset);
    // Only the paragraph's last line is cut at the top: the reader is on the next paragraph
    return anchorAt(scroller, area, paragraphs[index + 1] ?? paragraph, 0);
}

export function isVoiceReadingInView(scroller: HTMLElement): boolean {
    const area = visibleArea(scroller);
    return !!area && !!spokenSentenceInView(scroller, area);
}

export function readingAnchorTop(scroller: HTMLElement, anchor: ReadingAnchor): number | null {
    const paragraph = findParagraph(scroller, anchor.paragraphIndex);
    return paragraph ? new ParagraphText(paragraph).characterTop(anchor.charOffset) : null;
}

/**
 * The text under the anchor moved while the view stayed the same size and place: content above
 * it grew or shrank. A view that moved or resized is left to the resize handling.
 */
export function hasReadingAnchorDrifted(scroller: HTMLElement, anchor: ReadingAnchor): boolean {
    const area = visibleArea(scroller);
    if (!area) return false;
    const viewChanged =
        Math.abs(area.top - anchor.viewTop) > LINE_TOLERANCE_PX ||
        Math.abs(area.bottom - area.top - anchor.viewHeight) > LINE_TOLERANCE_PX;
    if (viewChanged) return false;
    const top = readingAnchorTop(scroller, anchor);
    return top == null || Math.abs(top - anchor.drawnTop) > LINE_TOLERANCE_PX;
}

/**
 * Scrolls so the anchored character is drawn where it was, or at the nearest edge of the view
 * when that height is now under a bar; the line then stays where the reader sees it.
 */
export function placeAtReadingAnchor(
    scroller: HTMLElement,
    anchor: ReadingAnchor,
): PlacedReadingAnchor {
    const area = visibleArea(scroller);
    const top = area && readingAnchorTop(scroller, anchor);
    if (!area || top == null) return { anchor, moved: 0 };
    const target = Math.min(Math.max(anchor.top, area.top), area.bottom - 1);
    const before = scroller.scrollTop;
    if (Math.abs(top - target) >= 0.5) scroller.scrollTop = before + top - target;
    return {
        anchor: {
            ...anchor,
            top: target,
            drawnTop: readingAnchorTop(scroller, anchor) ?? top,
            scrollTop: scroller.scrollTop,
            viewTop: area.top,
            viewHeight: area.bottom - area.top,
        },
        moved: scroller.scrollTop - before,
    };
}
