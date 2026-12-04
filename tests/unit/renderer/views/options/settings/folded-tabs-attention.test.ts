// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { tabNeedsAttention } from '@renderer/hooks/use-settings-attention';
import { SETTINGS_TAB_KEYS } from '@renderer/stores/app.store';
import { findFoldedTabKeys } from '@renderer/views/options/settings/use-folded-tabs';

function box(left: number, width: number): DOMRect {
    return { left, right: left + width, width, top: 0, bottom: 20, height: 20 } as DOMRect;
}

/** A tab strip whose tabs sit at the given left edges, 100 px each. */
function tabStrip(tabs: Record<string, number>, width = 300): HTMLElement {
    const wrap = document.createElement('div');
    wrap.getBoundingClientRect = () => box(0, width);
    for (const [key, left] of Object.entries(tabs)) {
        const tab = document.createElement('div');
        tab.className = 'ant-tabs-tab';
        tab.dataset.nodeKey = key;
        tab.getBoundingClientRect = () => box(left, 100);
        wrap.append(tab);
    }
    return wrap;
}

const keysOf = (tabs: string[], left: number) =>
    Object.fromEntries(tabs.map((key, index) => [key, left + index * 100]));

const ALL_TABS = Object.values(SETTINGS_TAB_KEYS);
const none = { libraryUpdate: false, appUpdate: false };

describe('folded settings tabs', () => {
    it('folds nothing when every tab fits', () => {
        expect(findFoldedTabKeys(tabStrip(keysOf(ALL_TABS.slice(0, 3), 0)))).toEqual([]);
    });

    it('lists the tabs past the right edge, the Library tab included on a narrow bar', () => {
        const folded = findFoldedTabKeys(tabStrip(keysOf(ALL_TABS, 0)));
        expect(folded).toEqual(['tts', 'ai', 'backup', 'update']);

        const narrow = findFoldedTabKeys(tabStrip(keysOf(ALL_TABS, 0), 200));
        expect(narrow).toEqual(['languages', 'tts', 'ai', 'backup', 'update']);

        const scrolled = findFoldedTabKeys(tabStrip(keysOf(ALL_TABS, -100)));
        expect(scrolled).toEqual(['general', 'ai', 'backup', 'update']);
    });

    it('ignores a tab that only touches the edge by a sub-pixel', () => {
        expect(findFoldedTabKeys(tabStrip({ general: 0, update: 200.4 }))).toEqual([]);
    });
});

describe('tab attention', () => {
    it.each([
        [SETTINGS_TAB_KEYS.languages, { ...none, libraryUpdate: true }, true],
        [SETTINGS_TAB_KEYS.languages, { ...none, appUpdate: true }, false],
        [SETTINGS_TAB_KEYS.update, { ...none, appUpdate: true }, true],
        [SETTINGS_TAB_KEYS.update, { ...none, libraryUpdate: true }, false],
        [SETTINGS_TAB_KEYS.general, { libraryUpdate: true, appUpdate: true }, false],
    ])('%s with %o needs attention: %s', (tab, attention, expected) => {
        expect(tabNeedsAttention(tab, attention)).toBe(expected);
    });

    it('marks « … » when any folded tab needs attention, the Library tab included', () => {
        const attention = { ...none, libraryUpdate: true };
        const foldedWithLibrary = ['languages', 'tts', 'ai', 'backup', 'update'];
        const foldedWithoutLibrary = ['tts', 'ai', 'backup', 'update'];
        expect(foldedWithLibrary.some((tab) => tabNeedsAttention(tab, attention))).toBe(true);
        expect(foldedWithoutLibrary.some((tab) => tabNeedsAttention(tab, attention))).toBe(false);
    });
});
