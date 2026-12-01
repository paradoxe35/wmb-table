import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const css = readFileSync(
    resolve(__dirname, '../../../../src/renderer/assets/sermon-view.scss'),
    'utf8',
);

function ruleBody(selector: string): string {
    const start = css.indexOf(`${selector} {`);
    expect(start, `${selector} rule`).toBeGreaterThanOrEqual(0);
    return css.slice(start, css.indexOf('}', start));
}

const horizontalBoxSpace = /padding[\w-]*\s*:\s*(?!0;)\S|margin/;

describe('highlight marks in a document paragraph', () => {
    it('take no room of their own, so the text never moves when they appear and no gap opens between pieces', () => {
        expect(ruleBody('\n    mark')).not.toMatch(horizontalBoxSpace);
        expect(ruleBody('\n.tts-active-sentence')).not.toMatch(horizontalBoxSpace);
    });

    it('round only the outer ends of a highlight cut into pieces, on every line it wraps to', () => {
        expect(css).toMatch(/box-decoration-break: clone/);
        expect(ruleBody('&.mark--joins-previous')).toMatch(/border-top-left-radius: 0/);
        expect(ruleBody('&.mark--joins-previous')).toMatch(/border-bottom-left-radius: 0/);
        expect(ruleBody('&.mark--joins-next')).toMatch(/border-top-right-radius: 0/);
        expect(ruleBody('&.mark--joins-next')).toMatch(/border-bottom-right-radius: 0/);
    });
});
