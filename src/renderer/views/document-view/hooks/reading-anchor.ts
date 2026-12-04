/**
 * The place the reader is at: one character and the height on screen where it is drawn.
 * A character rather than a paragraph top, because a paragraph changes height when its column
 * changes width, so its top says little about the line being read.
 */
export interface ReadingAnchor {
    paragraphIndex: string;
    charOffset: number;
    /** Viewport y the character's line is kept at. */
    top: number;
    /**
     * Where the character was last drawn and where the view was then, to tell whether something
     * else moved the view or the text since.
     */
    drawnTop: number;
    scrollTop: number;
}

export interface PlacedReadingAnchor {
    anchor: ReadingAnchor;
    /** How far the view moved, 0 when the text was already in place or cannot be placed. */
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

function textNodesOf(element: Element): Text[] {
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    const nodes: Text[] = [];
    while (walker.nextNode()) nodes.push(walker.currentNode as Text);
    return nodes;
}

function characterTop(nodes: Text[], offset: number): number | null {
    let left = offset;
    for (const node of nodes) {
        if (left < node.length) {
            const range = document.createRange();
            range.setStart(node, left);
            range.setEnd(node, left + 1);
            const rect = Array.from(range.getClientRects()).find((box) => box.height > 0);
            return rect ? rect.top : null;
        }
        left -= node.length;
    }
    return null;
}

/** The first character at or after `offset` that is drawn (collapsed spaces have no box). */
function drawnCharacterFrom(
    nodes: Text[],
    offset: number,
    length: number,
): { offset: number; top: number } | null {
    for (let at = offset; at < length; at++) {
        const top = characterTop(nodes, at);
        if (top != null) return { offset: at, top };
    }
    return null;
}

/** Lines only go down as the text goes on, so the first line below `y` is found by halving. */
function firstCharacterBelow(paragraph: Element, y: number): number | null {
    const nodes = textNodesOf(paragraph);
    const length = nodes.reduce((sum, node) => sum + node.length, 0);
    let low = 0;
    let high = length;
    while (low < high) {
        const middle = Math.floor((low + high) / 2);
        const drawn = drawnCharacterFrom(nodes, middle, high);
        if (!drawn || drawn.top >= y - LINE_TOLERANCE_PX) high = middle;
        else low = drawn.offset + 1;
    }
    return drawnCharacterFrom(nodes, low, length)?.offset ?? null;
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

function offsetWithin(paragraph: Element, node: Node): number {
    let offset = 0;
    for (const text of textNodesOf(paragraph)) {
        if (text === node) return offset;
        offset += text.length;
    }
    return 0;
}

function spokenSentenceInView(
    scroller: HTMLElement,
    area: VisibleArea,
): { paragraph: HTMLElement; charOffset: number } | null {
    const spoken = scroller.querySelector(SPOKEN_SENTENCE_SELECTOR);
    const paragraph = spoken?.closest<HTMLElement>(PARAGRAPH_SELECTOR);
    const firstText = spoken && textNodesOf(spoken)[0];
    if (!paragraph || !firstText) return null;
    const charOffset = offsetWithin(paragraph, firstText);
    const top = characterTop(textNodesOf(paragraph), charOffset);
    if (top == null || top < area.top || top >= area.bottom) return null;
    return { paragraph, charOffset };
}

function findParagraph(scroller: HTMLElement, paragraphIndex: string): HTMLElement | null {
    return scroller.querySelector<HTMLElement>(`[data-paragraph-index="${paragraphIndex}"]`);
}

function anchorAt(
    scroller: HTMLElement,
    paragraph: HTMLElement,
    charOffset: number,
): ReadingAnchor | null {
    const top = characterTop(textNodesOf(paragraph), charOffset);
    const paragraphIndex = paragraph.dataset.paragraphIndex;
    if (top == null || paragraphIndex == null) return null;
    return { paragraphIndex, charOffset, top, drawnTop: top, scrollTop: scroller.scrollTop };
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
    if (target) return anchorAt(scroller, target, 0);

    const spoken = spokenSentenceInView(scroller, area);
    if (spoken) return anchorAt(scroller, spoken.paragraph, spoken.charOffset);

    const paragraphs = paragraphsOf(scroller);
    const index = firstParagraphReaching(paragraphs, area.top);
    const paragraph = paragraphs[index];
    if (!paragraph) return null;
    const charOffset = firstCharacterBelow(paragraph, area.top);
    if (charOffset != null) return anchorAt(scroller, paragraph, charOffset);
    // Only the paragraph's last line is cut at the top: the reader is on the next paragraph
    return anchorAt(scroller, paragraphs[index + 1] ?? paragraph, 0);
}

export function isVoiceReadingInView(scroller: HTMLElement): boolean {
    const area = visibleArea(scroller);
    return !!area && !!spokenSentenceInView(scroller, area);
}

export function readingAnchorTop(scroller: HTMLElement, anchor: ReadingAnchor): number | null {
    const paragraph = findParagraph(scroller, anchor.paragraphIndex);
    return paragraph ? characterTop(textNodesOf(paragraph), anchor.charOffset) : null;
}

/** The text under the anchor moved without the view moving: content above it grew or shrank. */
export function hasReadingAnchorDrifted(scroller: HTMLElement, anchor: ReadingAnchor): boolean {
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
        },
        moved: scroller.scrollTop - before,
    };
}
