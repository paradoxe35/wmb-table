import { createRequire } from 'node:module';
import type * as ReactDOMClient from 'react-dom/client';
import { afterAll } from 'vitest';

/** jsdom lacks the layout APIs Ant Design reads; node tests have no window and skip this. */
if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    class ResizeObserverStub {
        observe(): void {}
        unobserve(): void {}
        disconnect(): void {}
    }

    globalThis.ResizeObserver ??= ResizeObserverStub;
    Range.prototype.getClientRects ??= () => [] as unknown as DOMRectList;
    Range.prototype.getBoundingClientRect ??= () => new DOMRect();
    window.matchMedia ??= (query: string) =>
        ({
            matches: false,
            media: query,
            onchange: null,
            addListener: () => {},
            removeListener: () => {},
            addEventListener: () => {},
            removeEventListener: () => {},
            dispatchEvent: () => false,
        }) as MediaQueryList;

    unmountLeftoverRootsBeforeTeardown();
}

/**
 * React work queued outside `act` runs on `setImmediate`; if it is still queued when the file ends,
 * it runs after vitest removes `window` and fails the run with "window is not defined".
 * Testing Library only unmounts the roots it rendered, but antd's static `message` and
 * `notification` render into their own root and keep updating it every frame until the notice
 * closes. So every root left mounted is unmounted, then React's queued tasks (a commit outside
 * `act` always queues one for its effects) get one turn to run while `window` still exists.
 */
function unmountLeftoverRootsBeforeTeardown(): void {
    const reactDomClient = createRequire(import.meta.url)(
        'react-dom/client',
    ) as typeof ReactDOMClient;
    const createRoot = reactDomClient.createRoot;
    const mountedRoots = new Set<ReactDOMClient.Root>();

    reactDomClient.createRoot = (container, options) => {
        const root = createRoot(container, options);
        const unmount = root.unmount.bind(root);
        root.unmount = () => {
            mountedRoots.delete(root);
            unmount();
        };
        mountedRoots.add(root);
        return root;
    };

    const realSetImmediate = globalThis.setImmediate;
    afterAll(async () => {
        if (mountedRoots.size > 0) {
            const { act } = await import('@testing-library/react/pure');
            act(() => mountedRoots.forEach((root) => root.unmount()));
        }
        await new Promise((resolve) => realSetImmediate(resolve));
    });
}
