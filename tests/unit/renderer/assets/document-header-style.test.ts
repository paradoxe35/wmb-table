import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const ASSETS = resolve(__dirname, '../../../../src/renderer/assets');
const read = (file: string) => readFileSync(resolve(ASSETS, file), 'utf8');

function ruleBody(css: string, selector: string, from = 0): string {
    const start = css.indexOf(`${selector} {`, from);
    expect(start, `${selector} rule`).toBeGreaterThanOrEqual(0);
    return css.slice(start, css.indexOf('}', start));
}

describe('document header on a narrow view', () => {
    it('measures every document view, so all four headers answer to the same width', () => {
        expect(ruleBody(read('app.scss'), '.mock-browser-content')).toContain(
            'container: document-view / inline-size',
        );
    });

    it('lets the controls wrap below the chapter or translations instead of being cut', () => {
        const css = read('sermon-view.scss');
        const query = css.indexOf('@container document-view (max-width: 40em)');
        expect(query).toBeGreaterThanOrEqual(0);
        const header = ruleBody(css, '.sermon-header', query);
        expect(header).toContain('display: flex');
        expect(header).toContain('flex-wrap: wrap');
        expect(ruleBody(css, '&--right', query)).toContain('flex-wrap: wrap');
    });

    it('keeps the book page number on one line, whatever the view width', () => {
        const books = read('books.scss');
        expect(ruleBody(books, '.sermon-header .book-page-button')).toContain(
            'white-space: nowrap',
        );
        expect(books).not.toContain('.book-page-button__label');
        expect(books).not.toContain(':has(.book-page-button)');
    });
});
