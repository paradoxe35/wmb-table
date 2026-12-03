import type { BookPageStop } from '@shared/books.types';
import { flashElement } from '@renderer/utils/scroll-to-paragraph';
import { noteUserJump } from '@renderer/utils/user-scroll';

const PAGE_TURN_FLASH_CLASS = 'book-page-break--flash';
/** Room above the landing spot, so the end of the page before stays in view. */
const LANDING_MARGIN_PX = 48;
/** A page counts as the current one once its start reaches the landing spot. */
const CURRENT_PAGE_LINE_PX = LANDING_MARGIN_PX + 16;

function findStopElement(container: HTMLElement, stop: BookPageStop): HTMLElement | null {
    const line = container.querySelector<HTMLElement>(`[data-paragraph-index="${stop.lineIndex}"]`);
    if (!line || stop.offset == null) return line;
    return line.querySelector<HTMLElement>(
        `.book-page-break[data-page=${JSON.stringify(stop.page)}]`,
    );
}

function offsetInView(container: HTMLElement, element: HTMLElement): number {
    return element.getBoundingClientRect().top - container.getBoundingClientRect().top;
}

/** Puts the start of the page near the top and flashes it: the line, or the page-turn mark. */
export function scrollToBookPage(container: HTMLElement | null, stop: BookPageStop): boolean {
    if (!container) return false;
    const target = findStopElement(container, stop);
    if (!target) return false;

    const maxScrollTop = Math.max(0, container.scrollHeight - container.clientHeight);
    const wanted = container.scrollTop + offsetInView(container, target) - LANDING_MARGIN_PX;
    container.scrollTop = Math.min(Math.max(wanted, 0), maxScrollTop);
    noteUserJump(container);
    flashElement(target, stop.offset == null ? undefined : PAGE_TURN_FLASH_CLASS);
    return true;
}

/** The printed page being read at the top of the view; `stops` are in reading order. */
export function readCurrentBookPage(container: HTMLElement, stops: BookPageStop[]): string | null {
    let current = stops[0]?.page ?? null;
    for (const stop of stops) {
        const element = findStopElement(container, stop);
        if (!element) continue;
        if (offsetInView(container, element) > CURRENT_PAGE_LINE_PX) break;
        current = stop.page;
    }
    return current;
}
