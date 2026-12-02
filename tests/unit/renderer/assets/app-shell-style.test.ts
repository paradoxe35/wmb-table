import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const RENDERER = resolve(__dirname, '../../../../src/renderer');
const read = (file: string) => readFileSync(resolve(RENDERER, file), 'utf8');

function ruleBody(css: string, selector: string, from = 0): string {
    const start = css.indexOf(`${selector} {`, from);
    expect(start, `${selector} rule`).toBeGreaterThanOrEqual(0);
    return css.slice(start, css.indexOf('}', start));
}

describe('app shell layout', () => {
    it('holds the whole app to the window, so a tall panel can never push the page past it', () => {
        const shell = ruleBody(read('assets/app.scss'), '.app-shell');
        expect(shell).toContain('height: 100%');
        expect(shell).toContain('overflow: hidden');
        expect(read('App.tsx')).toContain('<AntApp className="app-shell">');
    });

    it('lets the sidebar scroll areas fill what is left of their column instead of a measured height', () => {
        const css = read('assets/app.scss');
        const fill = ruleBody(css, '.container-y--fill');
        expect(fill).toContain('flex: 1 1 0');
        expect(fill).toContain('min-height: 0');
        expect(ruleBody(css, '.document-list')).toContain('min-height: 0');
    });

    it('scrolls the main navigation items and never the footer that holds Settings', () => {
        const css = read('assets/app.scss');
        const menu = css.indexOf('.sidebar-menu {');
        const main = ruleBody(css, '&__main', menu);
        expect(main).toContain('min-height: 0');
        expect(main).toContain('overflow-y: auto');
        expect(ruleBody(css, '&__footer', menu)).toContain('flex: 0 0 auto');
    });

    it('gives the book text notices the same margin on both sides', () => {
        const css = read('assets/books.scss');
        const notices = ruleBody(css, '&__notices', css.indexOf('.sidebar-books {'));
        expect(notices).toMatch(/margin: \d+px \d+px \d+px;/);
    });
});
