import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const ASSETS = resolve(__dirname, '../../../../src/renderer/assets');
const read = (file: string) => readFileSync(resolve(ASSETS, file), 'utf8');

function ruleBody(css: string, selector: string): string {
    const start = css.indexOf(`${selector} {`);
    expect(start, `${selector} rule`).toBeGreaterThanOrEqual(0);
    return css.slice(start, css.indexOf('}', start));
}

const blue = /primary|#1990ff|#e6f4ff|#fff\b/;

describe('book chapter marker style', () => {
    it('is a neutral, medium-weight badge drawn from the theme tokens', () => {
        const marker = ruleBody(read('books.scss'), '.book-chapter-marker');
        expect(marker).toContain('var(--ant-color-fill-secondary');
        expect(marker).toContain('var(--ant-color-text-secondary');
        expect(marker).toContain('font-weight: 500');
        expect(marker).not.toMatch(blue);
    });

    it('is a slightly stronger neutral when active, never a blue fill', () => {
        const active = ruleBody(read('books.scss'), '.book-chapter-marker--active');
        expect(active).toContain('var(--ant-color-fill,');
        expect(active).toContain('var(--ant-color-text,');
        expect(active).not.toMatch(blue);
    });

    it('leaves the colour of the picker rows and the tabs to the shared marker', () => {
        const books = read('books.scss');
        const tabs = read('chrome-tabs.scss');
        expect(books).not.toMatch(/&--active &__marker/);
        expect(tabs).not.toMatch(/data-active='true'\] \.chrome-tab-book-marker/);
        expect(ruleBody(tabs, '.chrome-tabs .chrome-tab .chrome-tab-book-marker')).not.toMatch(
            /background|color:/,
        );
    });
});
