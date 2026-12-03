// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { trackScrollbarWidth } from '@renderer/utils/scrollbar-width';

let scrollbar = 10;
const offsetWidth = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetWidth');
const clientWidth = Object.getOwnPropertyDescriptor(Element.prototype, 'clientWidth');

function giveProbesAScrollbar() {
    Object.defineProperty(HTMLElement.prototype, 'offsetWidth', {
        configurable: true,
        get() {
            return this.classList.contains('scrollbar-probe') ? 100 : 0;
        },
    });
    Object.defineProperty(Element.prototype, 'clientWidth', {
        configurable: true,
        get() {
            return this.classList.contains('scrollbar-probe') ? 100 - scrollbar : 0;
        },
    });
}

const published = () => document.documentElement.style.getPropertyValue('--scrollbar-width');

afterEach(() => {
    if (offsetWidth) Object.defineProperty(HTMLElement.prototype, 'offsetWidth', offsetWidth);
    if (clientWidth) Object.defineProperty(Element.prototype, 'clientWidth', clientWidth);
    document.documentElement.style.removeProperty('--scrollbar-width');
});

describe('trackScrollbarWidth', () => {
    it('publishes the width a scrollbar takes, and 0 for overlay scrollbars', () => {
        giveProbesAScrollbar();
        scrollbar = 0;
        const stop = trackScrollbarWidth();
        expect(published()).toBe('0px');
        stop();
    });

    it('measures again when the window is resized or zoomed', () => {
        giveProbesAScrollbar();
        scrollbar = 10;
        const stop = trackScrollbarWidth();
        expect(published()).toBe('10px');
        scrollbar = 15;
        window.dispatchEvent(new Event('resize'));
        expect(published()).toBe('15px');
        stop();
    });

    it('stops measuring and removes its probe once stopped', () => {
        giveProbesAScrollbar();
        scrollbar = 10;
        const stop = trackScrollbarWidth();
        stop();
        scrollbar = 17;
        window.dispatchEvent(new Event('resize'));
        expect(published()).toBe('10px');
        expect(document.querySelector('.scrollbar-probe')).toBeNull();
    });
});
