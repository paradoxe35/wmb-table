import { noteUserJump } from './user-scroll';

const BLINK_CLASS = 'paragraph-highlight-blink';
const BLINK_FALLBACK_MS = 2500;

let activeBlinkCleanup: (() => void) | null = null;

/**
 * Scroll to a paragraph element within a container and trigger a blink animation.
 * Returns true if the element was found and scrolled to.
 */
export function scrollToParagraph(container: HTMLElement | null, paragraphIndex: number): boolean {
    if (!container) return false;
    const el = container.querySelector<HTMLElement>(`[data-paragraph-index="${paragraphIndex}"]`);
    if (!el) return false;

    const containerRect = container.getBoundingClientRect();
    const paragraphRect = el.getBoundingClientRect();
    const currentScrollTop = container.scrollTop;
    const rawTargetTop =
        currentScrollTop +
        (paragraphRect.top - containerRect.top) -
        container.clientHeight / 2 +
        paragraphRect.height / 2;
    const maxScrollTop = Math.max(0, container.scrollHeight - container.clientHeight);
    const targetTop = Math.min(Math.max(rawTargetTop, 0), maxScrollTop);

    container.scrollTop = targetTop;
    noteUserJump(container);
    flashElement(el);
    return true;
}

/** Scrolls a document to its start, drawing the eye nowhere. Returns false until it has paragraphs. */
export function scrollToDocumentStart(container: HTMLElement | null): boolean {
    if (!container?.querySelector('[data-paragraph-index]')) return false;
    container.scrollTop = 0;
    noteUserJump(container);
    return true;
}

/** Briefly draws the eye to an element; only one element flashes at a time. */
export function flashElement(el: HTMLElement, className = BLINK_CLASS): void {
    activeBlinkCleanup?.();

    // Restart the animation even if the class is already present (same element re-navigated).
    el.classList.remove(className);
    void el.offsetWidth;
    el.classList.add(className);

    let timeoutId: ReturnType<typeof setTimeout> | null = null;
    const cleanup = () => {
        el.classList.remove(className);
        el.removeEventListener('animationend', cleanup);
        if (timeoutId !== null) {
            clearTimeout(timeoutId);
            timeoutId = null;
        }
        if (activeBlinkCleanup === cleanup) {
            activeBlinkCleanup = null;
        }
    };

    el.addEventListener('animationend', cleanup);
    timeoutId = setTimeout(cleanup, BLINK_FALLBACK_MS);
    activeBlinkCleanup = cleanup;
}
