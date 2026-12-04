export type EscapeAction = 'none' | 'close-search' | 'leave-reading-mode';

const OPEN_OVERLAY_SELECTOR = [
    '.ant-dropdown:not(.ant-dropdown-hidden)',
    '.ant-modal-wrap:not([style*="display: none"])',
].join(', ');

/** Ant Design closes its own menus and dialogs on Escape; the key must not also do more. */
export function isOverlayOpen(): boolean {
    return document.querySelector(OPEN_OVERLAY_SELECTOR) != null;
}

/** Escape closes the innermost thing first: a menu or dialog, then the search bar, then reading mode. */
export function escapeAction({
    overlayOpen,
    searchBarOpen,
    readingMode,
}: {
    overlayOpen: boolean;
    searchBarOpen: boolean;
    readingMode: boolean;
}): EscapeAction {
    if (overlayOpen) return 'none';
    if (searchBarOpen) return 'close-search';
    return readingMode ? 'leave-reading-mode' : 'none';
}
