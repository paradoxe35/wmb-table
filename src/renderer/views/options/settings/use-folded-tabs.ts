import { useEffect, useState, type RefObject } from 'react';

const EDGE_TOLERANCE_PX = 0.5;

/** antd keeps folded tabs in the tab bar but scrolled out of its visible strip. */
export function findFoldedTabKeys(wrap: Element): string[] {
    const strip = wrap.getBoundingClientRect();
    return [...wrap.querySelectorAll<HTMLElement>('.ant-tabs-tab')]
        .filter((tab) => {
            const box = tab.getBoundingClientRect();
            return (
                box.left < strip.left - EDGE_TOLERANCE_PX ||
                box.right > strip.right + EDGE_TOLERANCE_PX
            );
        })
        .map((tab) => tab.dataset.nodeKey ?? '');
}

function sameKeys(a: string[], b: string[]): boolean {
    return a.length === b.length && a.every((key, index) => key === b[index]);
}

/** The keys of the tabs the first tab bar inside `containerRef` folds into its « … » menu. */
export function useFoldedTabKeys(
    containerRef: RefObject<HTMLElement | null>,
    activeKey: string,
): string[] {
    const [folded, setFolded] = useState<string[]>([]);

    useEffect(() => {
        const wrap = containerRef.current?.querySelector('.ant-tabs-nav-wrap');
        if (!wrap) return;
        const update = () => {
            const next = findFoldedTabKeys(wrap);
            setFolded((previous) => (sameKeys(previous, next) ? previous : next));
        };
        const frame = requestAnimationFrame(update);
        const observer = new ResizeObserver(update);
        observer.observe(wrap);
        const list = wrap.querySelector('.ant-tabs-nav-list');
        if (list) observer.observe(list);
        wrap.addEventListener('transitionend', update);
        return () => {
            cancelAnimationFrame(frame);
            observer.disconnect();
            wrap.removeEventListener('transitionend', update);
        };
    }, [containerRef, activeKey]);

    return folded;
}
