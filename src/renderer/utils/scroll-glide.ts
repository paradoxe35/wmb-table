/**
 * A smooth scroll that gives way to the reader. Chromium drops a wheel that comes while a smooth
 * `scrollBy` is under way, so the view kept gliding instead of going where the reader scrolled.
 * This glide moves the view frame by frame and stops as soon as anything else moves it.
 */

const MIN_GLIDE_MS = 200;
const MAX_GLIDE_MS = 450;
/** Browsers round scroll positions to device pixels. */
const POSITION_TOLERANCE_PX = 1;

const glides = new WeakMap<Element, () => void>();

function glideDuration(distance: number): number {
    return Math.min(MAX_GLIDE_MS, Math.max(MIN_GLIDE_MS, Math.abs(distance)));
}

const easeOutCubic = (progress: number) => 1 - (1 - progress) ** 3;

export function glideScrollBy(scroller: Element, delta: number): void {
    stopGlide(scroller);
    const from = scroller.scrollTop;
    const duration = glideDuration(delta);
    let startedAt: number | null = null;
    let placedAt = from;
    let frameId = 0;

    const stop = () => {
        cancelAnimationFrame(frameId);
        if (glides.get(scroller) === stop) glides.delete(scroller);
    };
    const step = (now: number) => {
        if (Math.abs(scroller.scrollTop - placedAt) > POSITION_TOLERANCE_PX) {
            stop();
            return;
        }
        startedAt ??= now;
        const progress = Math.min(1, (now - startedAt) / duration);
        scroller.scrollTop = from + delta * easeOutCubic(progress);
        placedAt = scroller.scrollTop;
        if (progress < 1) frameId = requestAnimationFrame(step);
        else stop();
    };

    glides.set(scroller, stop);
    frameId = requestAnimationFrame(step);
}

export function stopGlide(scroller: Element): void {
    glides.get(scroller)?.();
}

export function isGliding(scroller: Element): boolean {
    return glides.has(scroller);
}
