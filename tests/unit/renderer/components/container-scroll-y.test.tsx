// @vitest-environment jsdom
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import ContainerScrollY from '@renderer/components/container-scroll-y';

afterEach(cleanup);

const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));

describe('ContainerScrollY', () => {
    it('leaves its height to the layout, so content added above it later never pushes it past the window', async () => {
        const { container } = render(
            <ContainerScrollY>
                <p>row</p>
            </ContainerScrollY>,
        );
        await act(nextFrame);
        act(() => {
            window.dispatchEvent(new Event('resize'));
        });

        const scroller = container.firstElementChild as HTMLElement;
        expect(scroller.style.height).toBe('');
        expect(scroller.className).toContain('container-y--fill');
    });
});
