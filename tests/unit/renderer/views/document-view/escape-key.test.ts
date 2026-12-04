import { describe, expect, it } from 'vitest';
import { escapeAction } from '@renderer/views/document-view/escape-key';

describe('escapeAction', () => {
    it('leaves reading mode when nothing else is open', () => {
        expect(escapeAction({ overlayOpen: false, searchBarOpen: false, readingMode: true })).toBe(
            'leave-reading-mode',
        );
    });

    it('only closes a menu or dialog that is open, even in reading mode', () => {
        expect(escapeAction({ overlayOpen: true, searchBarOpen: true, readingMode: true })).toBe(
            'none',
        );
    });

    it('closes the search bar before leaving reading mode', () => {
        expect(escapeAction({ overlayOpen: false, searchBarOpen: true, readingMode: true })).toBe(
            'close-search',
        );
    });

    it('does nothing when there is nothing to close', () => {
        expect(escapeAction({ overlayOpen: false, searchBarOpen: false, readingMode: false })).toBe(
            'none',
        );
    });
});
