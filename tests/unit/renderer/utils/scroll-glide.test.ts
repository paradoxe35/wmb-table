// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { glideScrollBy, stopGlide } from '@renderer/utils/scroll-glide';
import { noteUserJump, noteUserScroll } from '@renderer/utils/user-scroll';

let scroller: HTMLElement;
let frames: FrameRequestCallback[];
let now: number;

function runFrame(advanceMs = 16) {
    now += advanceMs;
    const pending = frames;
    frames = [];
    for (const callback of pending) callback(now);
}

function runFrames(count: number, advanceMs = 16) {
    for (let i = 0; i < count; i += 1) runFrame(advanceMs);
}

beforeEach(() => {
    frames = [];
    now = 1_000;
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
        frames.push(callback);
        return frames.length;
    });
    vi.stubGlobal('cancelAnimationFrame', () => {
        frames = [];
    });
    scroller = document.createElement('div');
    scroller.scrollTop = 1_000;
});

afterEach(() => {
    vi.unstubAllGlobals();
});

describe('glideScrollBy', () => {
    it('moves the view frame by frame, slowing down, and lands on the target', () => {
        glideScrollBy(scroller, 300);
        runFrame();
        expect(scroller.scrollTop).toBe(1_000);

        runFrame(100);
        const early = scroller.scrollTop - 1_000;
        runFrame(100);
        const second = scroller.scrollTop - 1_000 - early;
        expect(early).toBeGreaterThan(0);
        expect(second).toBeLessThan(early);

        runFrames(10, 100);
        expect(scroller.scrollTop).toBe(1_300);
        expect(frames).toHaveLength(0);
    });

    it('glides up as well as down', () => {
        glideScrollBy(scroller, -250);
        runFrames(20, 50);
        expect(scroller.scrollTop).toBe(750);
    });

    it('stops where the reader scrolled, so their wheel is not undone', () => {
        glideScrollBy(scroller, 300);
        runFrames(3, 50);
        noteUserScroll(scroller);
        scroller.scrollTop = 600;
        runFrames(20, 50);
        expect(scroller.scrollTop).toBe(600);
    });

    it("stops on the reader's scroll input, before the view has moved", () => {
        glideScrollBy(scroller, 300);
        runFrames(3, 50);
        const stoppedAt = scroller.scrollTop;
        noteUserScroll(scroller);
        runFrames(20, 50);
        expect(scroller.scrollTop).toBe(stoppedAt);
    });

    it("stops on the reader's jump, before the view has moved", () => {
        glideScrollBy(scroller, 300);
        runFrames(3, 50);
        const stoppedAt = scroller.scrollTop;
        noteUserJump(scroller);
        runFrames(20, 50);
        expect(scroller.scrollTop).toBe(stoppedAt);
    });

    it('stops when the reader jumps elsewhere', () => {
        glideScrollBy(scroller, 300);
        runFrames(3, 50);
        noteUserJump(scroller);
        scroller.scrollTop = 0;
        runFrames(20, 50);
        expect(scroller.scrollTop).toBe(0);
    });

    it('stops when anything else moves the view under it', () => {
        glideScrollBy(scroller, 300);
        runFrames(3, 50);
        scroller.scrollTop = 400;
        runFrames(20, 50);
        expect(scroller.scrollTop).toBe(400);
    });

    it('a new glide starts from where the view is and replaces the old one', () => {
        glideScrollBy(scroller, 300);
        runFrames(3, 50);
        const midway = scroller.scrollTop;
        glideScrollBy(scroller, 100);
        runFrames(20, 50);
        expect(scroller.scrollTop).toBe(midway + 100);
    });

    it('can be stopped', () => {
        glideScrollBy(scroller, 300);
        runFrames(3, 50);
        const stoppedAt = scroller.scrollTop;
        stopGlide(scroller);
        runFrames(20, 50);
        expect(scroller.scrollTop).toBe(stoppedAt);
    });
});
