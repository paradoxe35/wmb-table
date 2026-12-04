import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { AppProcess } from './driver/app-process';
import { setUpApp } from './driver/app-setup';
import type { CdpSession } from './driver/cdp';
import { MOCK_MODEL_ID } from './mock-llm/scenario';
import { startMockLlmServer } from './mock-llm/server';

/**
 * Live check that entering and leaving reading mode keeps the text the reader is on at the same
 * place on screen: for each document type, at the start, middle and end, in a small and a large
 * window, at two text sizes, with search and a selection, while the voice reads, and when toggled
 * quickly. Not part of `pnpm test:e2e`. Run after `pnpm build`:
 * node --import ./scripts/ts-aliases.mjs tests/e2e/reading-mode-run.ts [--only sermon,bible,book,custom,voice,window] [--out dir]
 */

const repoRoot = resolve(import.meta.dirname, '../..');
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const SCROLLER = `document.getElementById('page-container')`;
const TOLERANCE_PX = 3;
const DOCUMENT_KINDS = ['sermon', 'bible', 'book', 'custom'] as const;
const CUSTOM_TITLE = 'Mode lecture';
const WINDOWS = [
    { width: 1440, height: 900 },
    { width: 1024, height: 600 },
] as const;
const POSITIONS = { start: 0, middle: 0.5, end: 1 } as const;
const TOGGLE = `document.querySelector('.mock-browser-content [aria-label="Mode lecture"], .mock-browser-content [aria-label="Quitter le mode lecture"]')`;
const IS_READING_MODE = `Boolean(document.querySelector('.reading-mode'))`;

/**
 * Marks the first whole line at the top of the view (the spoken sentence while the voice reads), then follows
 * where that character is drawn frame by frame. A character, not a paragraph, because the text
 * reflows when the column width changes.
 */
const PROBE = `(() => {
    const scroller = () => document.getElementById('page-container');
    const textNodes = (root) => {
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        const nodes = [];
        while (walker.nextNode()) nodes.push(walker.currentNode);
        return nodes;
    };
    const charRect = (paragraph, charOffset) => {
        let left = charOffset;
        for (const node of textNodes(paragraph)) {
            if (left < node.length) {
                const range = document.createRange();
                range.setStart(node, left);
                range.setEnd(node, left + 1);
                return [...range.getClientRects()].find((r) => r.width > 0 || r.height > 0) ?? range.getBoundingClientRect();
            }
            left -= node.length;
        }
        return null;
    };
    const readingPoint = () => {
        const el = scroller();
        const view = el.getBoundingClientRect();
        const spoken = document.querySelector('.tts-active-sentence');
        if (spoken) {
            const rect = spoken.getClientRects()[0];
            return { x: rect.left + 2, y: rect.top + rect.height / 2, firstWholeLine: false };
        }
        const column = el.querySelector('.paragraph-content')?.getBoundingClientRect();
        const x = column ? column.left + 4 : view.left + view.width / 3;
        return { x, y: view.top + 1, firstWholeLine: true };
    };
    window.__readingAnchor = {
        anchor: window.__readingAnchor?.anchor,
        mark() {
            const point = readingPoint();
            let range = null;
            const lineTop = point.y - 1;
            for (let dy = 0; dy < 300 && !range; dy += 2) {
                const r = document.caretRangeFromPoint(point.x, point.y + dy);
                if (!r || r.startContainer.nodeType !== Node.TEXT_NODE || !r.startContainer.parentElement.closest('[data-paragraph-index]')) continue;
                const probe = document.createRange();
                probe.setStart(r.startContainer, r.startOffset);
                probe.setEnd(r.startContainer, Math.min(r.startContainer.length, r.startOffset + 1));
                const box = probe.getClientRects()[0];
                if (!point.firstWholeLine || (box && box.top >= lineTop - 1)) range = r;
            }
            if (!range) return null;
            const paragraph = range.startContainer.parentElement.closest('[data-paragraph-index]');
            let charOffset = range.startOffset;
            for (const node of textNodes(paragraph)) {
                if (node === range.startContainer) break;
                charOffset += node.length;
            }
            this.anchor = { index: paragraph.dataset.paragraphIndex, charOffset };
            const top = this.top();
            this.anchor.top = top;
            this.anchor.text = paragraph.textContent.slice(charOffset, charOffset + 20);
            return this.anchor;
        },
        top() {
            const paragraph = scroller()?.querySelector('[data-paragraph-index="' + this.anchor.index + '"]');
            const rect = paragraph && charRect(paragraph, this.anchor.charOffset);
            return rect ? Math.round(rect.top * 10) / 10 : null;
        },
        follow(frames) {
            const tops = [];
            this.scrollTops = [];
            this.followed = new Promise((resolve) => {
                // Read after the frame's own callbacks have run, as it is painted
                const step = () => setTimeout(() => {
                    tops.push(this.top());
                    this.scrollTops.push(Math.round(scroller()?.scrollTop ?? -1));
                    if (tops.length >= frames) resolve(tops);
                    else requestAnimationFrame(step);
                }, 0);
                requestAnimationFrame(step);
            });
        },
    };
})()`;

interface Anchor {
    index: string;
    charOffset: number;
    top: number;
    text: string;
}

interface ToggleResult {
    label: string;
    anchor: Anchor | null;
    finalShift: number | null;
    worstShift: number | null;
    /** The view could not scroll far enough: at the very start or end of the document. */
    clamped: boolean;
    readingMode: boolean;
    frames: string;
}

class ReadingModeRun {
    readonly results: { label: string; passed: boolean; details?: unknown }[] = [];
    readonly measurements: ToggleResult[] = [];
    private readonly cdp: CdpSession;
    private readonly outDir: string;

    constructor(cdp: CdpSession, outDir: string) {
        this.cdp = cdp;
        this.outDir = outDir;
    }

    check(label: string, passed: boolean, details?: unknown): void {
        this.results.push({ label, passed, details: passed ? undefined : details });
        console.log(
            `  ${passed ? 'ok  ' : 'FAIL'} ${label}${passed ? '' : ` ${JSON.stringify(details)}`}`,
        );
    }

    async shot(name: string): Promise<void> {
        mkdirSync(this.outDir, { recursive: true });
        writeFileSync(join(this.outDir, `${name}.png`), await this.cdp.screenshot());
    }

    async setViewport(width: number, height: number): Promise<void> {
        await this.cdp.send('Emulation.setDeviceMetricsOverride', {
            width,
            height,
            deviceScaleFactor: 1,
            mobile: false,
        });
        await sleep(400);
    }

    async click(expression: string, label: string): Promise<void> {
        const box = await this.cdp.waitFor<{ x: number; y: number }>(
            `(() => {
                const el = ${expression};
                if (!el) return null;
                const rect = el.getBoundingClientRect();
                return rect.width ? { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 } : null;
            })()`,
            label,
        );
        const mouse = { x: box.x, y: box.y, button: 'left', clickCount: 1 };
        await this.cdp.send('Input.dispatchMouseEvent', { ...mouse, type: 'mouseMoved' });
        await this.cdp.send('Input.dispatchMouseEvent', { ...mouse, type: 'mousePressed' });
        await this.cdp.send('Input.dispatchMouseEvent', { ...mouse, type: 'mouseReleased' });
    }

    async pressShortcut(): Promise<void> {
        const key = {
            key: 'R',
            code: 'KeyR',
            windowsVirtualKeyCode: 82,
            modifiers: 2 | 8,
        };
        await this.cdp.send('Input.dispatchKeyEvent', { ...key, type: 'rawKeyDown' });
        await this.cdp.send('Input.dispatchKeyEvent', { ...key, type: 'keyUp' });
    }

    async pressEscape(): Promise<void> {
        const key = { key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 };
        await this.cdp.send('Input.dispatchKeyEvent', { ...key, type: 'rawKeyDown' });
        await this.cdp.send('Input.dispatchKeyEvent', { ...key, type: 'keyUp' });
    }

    async openDocuments(): Promise<void> {
        const text = Array.from(
            { length: 80 },
            (_, i) =>
                `Paragraphe ${i + 1}. ${'Au commencement était la Parole, et la Parole était avec Dieu. '.repeat(1 + (i % 4))}`,
        ).join('\n\n');
        await this.cdp.evaluate(`(async () => {
            const lang = await window.api.app.getContentLanguage();
            const words = (item) => (item.title ?? '').length;
            const titles = await window.api.documents.getTitles(lang);
            const sermon = titles.find((t) => /[0-9]/.test(t.title)) ?? titles[0];
            const bytes = new TextEncoder().encode(${JSON.stringify(text)});
            const custom = await window.api.app.createCustomDocument(${JSON.stringify(CUSTOM_TITLE)}, { fileName: 'mode-lecture.txt', mimeType: 'text/plain', bytes }, lang);
            const [verse] = await window.api.bible.getBooks({ book: '19O', chapter: '119', bibleVersionAbbreviation: 'LSG' });
            const chapters = await window.api.books.getChapters(1, 'en');
            const chapter = chapters[Math.min(2, chapters.length - 1)];
            await window.api.documents.saveTabs(lang, [
                { type: 'sermon', title: sermon.title, documentId: sermon.sermonId, translationId: sermon.translationId, languageCode: lang, active: true },
                { type: 'bible', title: verse.bookName + ' 119 (LSG)', documentId: '19O:119', bibleBook: '19O', bibleChapter: '119', bibleVersionAbbreviation: 'LSG', active: false },
                { type: 'book', title: chapter.title, documentId: '1:' + chapter.chapter, bookId: 1, bookChapter: chapter.chapter, bookLanguageCode: 'en', active: false },
                { type: 'custom', title: ${JSON.stringify(CUSTOM_TITLE)}, documentId: custom.id, active: false },
            ]);
            void words;
        })()`);
        await this.reloadReadingView();
    }

    async reloadReadingView(): Promise<void> {
        await this.cdp.reload();
        await this.cdp.waitFor(
            `Boolean(document.querySelector('.app-header [data-menu-id$="-document"]'))`,
            'the main layout',
        );
        await this.click(
            `document.querySelector('.app-header [data-menu-id$="-document"]')`,
            'the reading view',
        );
        await this.cdp.waitFor(
            `document.querySelectorAll('.chrome-tab').length === 4`,
            'four tabs',
        );
    }

    async showDocument(index: number): Promise<void> {
        await this.cdp.evaluate(`document.querySelectorAll('.chrome-tab')[${index}].click()`);
        await this.cdp.waitFor(
            `${SCROLLER}?.querySelectorAll('[data-paragraph-index]').length > 3 && Boolean(${TOGGLE})`,
            `the ${DOCUMENT_KINDS[index]} paragraphs`,
            30_000,
        );
        await sleep(600);
    }

    async scrollTo(ratio: number): Promise<void> {
        await this.cdp.evaluate(
            `(() => { const el = ${SCROLLER}; el.scrollTop = (el.scrollHeight - el.clientHeight) * ${ratio}; })()`,
        );
        await sleep(300);
    }

    async readingMode(): Promise<boolean> {
        return this.cdp.evaluate<boolean>(IS_READING_MODE);
    }

    /** Toggles reading mode with `how` and follows the marked character for about a second. */
    async measureToggle(
        label: string,
        how: () => Promise<void>,
        options: { frames?: number; mark?: boolean } = {},
    ): Promise<ToggleResult> {
        await this.cdp.evaluate(PROBE);
        const anchor =
            options.mark === false
                ? await this.cdp.evaluate<Anchor | null>('window.__readingAnchor.anchor ?? null')
                : await this.cdp.evaluate<Anchor | null>('window.__readingAnchor.mark()');
        await this.cdp.evaluate(`window.__readingAnchor.follow(${options.frames ?? 60})`);
        await how();
        const tops = await this.cdp.evaluate<(number | null)[]>('window.__readingAnchor.followed');
        const scrollTops = await this.cdp.evaluate<number[]>('window.__readingAnchor.scrollTops');
        await sleep(200);
        const finalTop = await this.cdp.evaluate<number | null>('window.__readingAnchor.top()');
        const clamped = await this.cdp.evaluate<boolean>(`(() => {
            const el = ${SCROLLER};
            return el.scrollTop <= 0 || el.scrollTop >= el.scrollHeight - el.clientHeight - 1;
        })()`);
        const shifts = [...tops, finalTop].map((top) =>
            anchor && top != null ? Math.round((top - anchor.top) * 10) / 10 : null,
        );
        const known = shifts.filter((s): s is number => s != null);
        const result: ToggleResult = {
            label,
            anchor,
            finalShift: shifts.at(-1) ?? null,
            worstShift: known.length
                ? known.reduce((a, b) => (Math.abs(b) > Math.abs(a) ? b : a), 0)
                : null,
            clamped,
            readingMode: await this.readingMode(),
            frames: tops.map((top, i) => `${top}@${scrollTops[i]}`).join(' '),
        };
        this.measurements.push(result);
        return result;
    }

    /** Leaving right after entering: the reader must be back exactly where they started. */
    measureLeave(label: string, how: () => Promise<void>): Promise<ToggleResult> {
        return this.measureToggle(label, how, { mark: false });
    }

    async wheel(deltaY: number): Promise<void> {
        await this.cdp.send('Input.dispatchMouseEvent', {
            type: 'mouseWheel',
            x: 500,
            y: 500,
            deltaX: 0,
            deltaY,
        });
        await sleep(700);
    }

    /** After reading on in reading mode, the top line must stay in view when the bars come back. */
    async scrolledInReadingMode(kind: string): Promise<void> {
        await this.ensureReadingMode(false);
        await this.scrollTo(0.4);
        await this.toggleButton();
        await sleep(500);
        await this.wheel(500);
        const leave = await this.measureToggle(
            `${kind} leave after scrolling in reading mode`,
            () => this.toggleButton(),
        );
        const viewTop = await this.cdp.evaluate<number>(`${SCROLLER}.getBoundingClientRect().top`);
        const finalTop =
            leave.anchor && leave.finalShift != null ? leave.anchor.top + leave.finalShift : null;
        this.check(
            `${kind}: after scrolling in reading mode, the top line lands at the top of the view when leaving (${finalTop} vs view top ${viewTop})`,
            finalTop != null && finalTop >= viewTop - 1 && finalTop - viewTop <= TOLERANCE_PX,
            leave,
        );
        await this.shot(`${kind}-scrolled-in-reading-mode-back`);
    }

    checkKept(result: ToggleResult, allowClamp: boolean): void {
        const kept =
            result.finalShift != null &&
            result.worstShift != null &&
            Math.abs(result.finalShift) <= TOLERANCE_PX &&
            Math.abs(result.worstShift) <= TOLERANCE_PX;
        this.check(
            `${result.label}: the text stays in place (final ${result.finalShift} px, worst frame ${result.worstShift} px${result.clamped ? ', view at a document edge' : ''})`,
            kept || (allowClamp && result.clamped),
            result,
        );
    }

    async toggleButton(): Promise<void> {
        await this.click(TOGGLE, 'the reading mode button');
    }

    async ensureReadingMode(on: boolean): Promise<void> {
        if ((await this.readingMode()) !== on) {
            await this.toggleButton();
            await sleep(500);
        }
    }

    async positions(kind: string, window: string): Promise<void> {
        for (const [name, ratio] of Object.entries(POSITIONS)) {
            await this.ensureReadingMode(false);
            await this.scrollTo(ratio);
            const tag = `${kind}-${window}-${name}`;
            await this.shot(`${tag}-1-normal`);
            const enter = await this.measureToggle(`${tag} enter`, () => this.toggleButton());
            await this.shot(`${tag}-2-reading`);
            this.checkKept(enter, name !== 'middle');
            const leave = await this.measureLeave(`${tag} leave`, () => this.toggleButton());
            await this.shot(`${tag}-3-back`);
            this.checkKept(leave, name !== 'middle');
        }
    }

    async zoom(steps: number): Promise<void> {
        const label = steps > 0 ? 'Zoom avant' : 'Zoom arrière';
        for (let i = 0; i < Math.abs(steps); i++) {
            await this.click(
                `document.querySelector('.mock-browser-content [aria-label="${label}"]')`,
                label,
            );
            await sleep(150);
        }
        await sleep(400);
    }

    async quickToggles(kind: string): Promise<void> {
        await this.ensureReadingMode(false);
        await this.scrollTo(0.5);
        const result = await this.measureToggle(
            `${kind} five quick toggles`,
            async () => {
                for (let i = 0; i < 5; i++) {
                    await this.toggleButton();
                    await sleep(40);
                }
            },
            { frames: 90 },
        );
        this.checkKept(result, false);
        this.check(`${kind}: five quick toggles end in reading mode`, result.readingMode);
        const back = await this.measureLeave(`${kind} leave after quick toggles`, () =>
            this.toggleButton(),
        );
        this.checkKept(back, false);
    }

    async shortcut(kind: string): Promise<void> {
        await this.ensureReadingMode(false);
        await this.scrollTo(0.5);
        const enter = await this.measureToggle(`${kind} Ctrl+Shift+R enter`, () =>
            this.pressShortcut(),
        );
        this.check(`${kind}: Ctrl+Shift+R enters reading mode once`, enter.readingMode, enter);
        this.checkKept(enter, false);
        const leave = await this.measureLeave(`${kind} Escape leave`, () => this.pressEscape());
        this.check(`${kind}: Escape leaves reading mode`, !leave.readingMode, leave);
        this.checkKept(leave, false);
    }

    async searchAndSelection(kind: string): Promise<void> {
        await this.ensureReadingMode(false);
        await this.scrollTo(0.5);
        await this.cdp.evaluate(`(() => {
            const el = ${SCROLLER};
            const view = el.getBoundingClientRect();
            const paragraph = [...el.querySelectorAll('.paragraph-content')].find((p) => p.getBoundingClientRect().top > view.top + 40);
            const range = document.createRange();
            range.selectNodeContents(paragraph);
            getSelection().removeAllRanges();
            getSelection().addRange(range);
        })()`);
        const selectionText = await this.cdp.evaluate<string>(`getSelection().toString()`);
        const withSelection = await this.measureToggle(`${kind} with a selection, enter`, () =>
            this.toggleButton(),
        );
        this.checkKept(withSelection, false);
        this.check(
            `${kind}: the selection is still there in reading mode`,
            (await this.cdp.evaluate<string>(`getSelection().toString()`)) === selectionText,
        );
        await this.shot(`${kind}-selection-reading`);
        const leaveSelection = await this.measureLeave(`${kind} with a selection, leave`, () =>
            this.toggleButton(),
        );
        this.checkKept(leaveSelection, false);
        await this.cdp.evaluate(`getSelection().removeAllRanges()`);

        await this.cdp.send('Input.dispatchKeyEvent', {
            type: 'rawKeyDown',
            key: 'f',
            code: 'KeyF',
            windowsVirtualKeyCode: 70,
            modifiers: 2,
        });
        await this.cdp.send('Input.dispatchKeyEvent', {
            type: 'keyUp',
            key: 'f',
            code: 'KeyF',
            windowsVirtualKeyCode: 70,
            modifiers: 2,
        });
        await this.cdp.waitFor(
            `document.activeElement?.getAttribute('placeholder') === 'Rechercher...'`,
            'the search box',
        );
        await this.cdp.send('Input.insertText', { text: 'Dieu' });
        await this.cdp.send('Input.dispatchKeyEvent', {
            type: 'rawKeyDown',
            key: 'Enter',
            code: 'Enter',
            windowsVirtualKeyCode: 13,
        });
        await this.cdp.send('Input.dispatchKeyEvent', {
            type: 'keyUp',
            key: 'Enter',
            code: 'Enter',
            windowsVirtualKeyCode: 13,
        });
        await sleep(1200);
        const hasMatch = await this.cdp.evaluate<boolean>(
            `Boolean(${SCROLLER}.querySelector('mark'))`,
        );
        const withSearch = await this.measureToggle(`${kind} with search, enter`, () =>
            this.toggleButton(),
        );
        this.checkKept(withSearch, withSearch.clamped);
        await this.shot(`${kind}-search-reading`);
        this.check(
            `${kind}: the search bar stays usable in reading mode`,
            await this.cdp.evaluate<boolean>(
                `Boolean(document.querySelector('[placeholder="Rechercher..."]')?.getBoundingClientRect().height)`,
            ),
            { hasMatch },
        );
        const leaveSearch = await this.measureLeave(`${kind} with search, leave`, () =>
            this.toggleButton(),
        );
        this.checkKept(leaveSearch, leaveSearch.clamped);
        await this.cdp.evaluate(`document.querySelector('[placeholder="Rechercher..."]')?.focus()`);
        await this.pressEscape();
        await sleep(300);
    }

    /** Downloads the smallest French Sherpa voice once and keeps it in the cache folder. */
    async installSherpaVoice(appDataDir: string, cacheDir: string): Promise<void> {
        const cachedModels = join(cacheDir, 'tts-models');
        const appModels = join(appDataDir, 'tts-models');
        if (existsSync(cachedModels)) cpSync(cachedModels, appModels, { recursive: true });
        await this.cdp.evaluate(
            `(async () => {
                const models = await window.api.tts.getProviderModels('sherpa');
                const [smallest] = models
                    .filter((m) => m.langCode.includes('fr'))
                    .sort((a, b) => (a.filesizeMb ?? 1e9) - (b.filesizeMb ?? 1e9));
                if (!smallest.installed) await window.api.tts.downloadModel('sherpa', smallest.modelName);
                await window.api.tts.updateSettings({
                    activeProvider: 'sherpa',
                    highlightMode: 'sentence',
                    autoScrollToHighlight: true,
                    readIntroduction: false,
                    announceSegmentNumbers: false,
                    rate: 1.6,
                });
            })()`,
            600_000,
        );
        cpSync(appModels, cachedModels, { recursive: true });
    }

    /** Samples for `ms` whether the spoken sentence is in view, and which sentences were read. */
    async watchSpoken(ms: number): Promise<{ inView: number; samples: number; sentences: number }> {
        const seen = new Set<string>();
        let inView = 0;
        let samples = 0;
        const end = Date.now() + ms;
        while (Date.now() < end) {
            const sample = await this.cdp.evaluate<{
                text: string;
                inView: boolean;
            } | null>(`(() => {
                const el = ${SCROLLER};
                const spoken = el.querySelector('.tts-active-sentence');
                if (!spoken) return null;
                const view = el.getBoundingClientRect();
                const box = spoken.getClientRects()[0];
                return { text: spoken.textContent, inView: !!box && box.top >= view.top - 1 && box.top < view.top + el.clientHeight };
            })()`);
            if (sample) {
                samples += 1;
                if (sample.inView) inView += 1;
                seen.add(sample.text);
            }
            await sleep(250);
        }
        return { inView, samples, sentences: seen.size };
    }

    async whileTheVoiceReads(): Promise<void> {
        const readAloud = `document.querySelector('.mock-browser-content [aria-label="Lire à voix haute"]')`;
        await this.ensureReadingMode(false);
        await this.scrollTo(0);
        await this.cdp.waitFor(`Boolean(${readAloud} && !${readAloud}.disabled)`, 'read aloud');
        await this.click(readAloud, 'read aloud');
        await this.cdp.waitFor(
            `Number(${SCROLLER}.querySelector('.tts-active-sentence')?.closest('[data-paragraph-index]')?.dataset.paragraphIndex) >= 8`,
            'the voice reading below the first screen',
            240_000,
        );
        for (const [step, label] of [
            ['enter', 'voice reading, enter'],
            ['leave', 'voice reading, leave'],
        ] as const) {
            const result = await this.measureToggle(label, () => this.toggleButton(), {
                frames: 15,
            });
            this.check(
                `${label}: the spoken sentence stays in place (final ${result.finalShift} px, worst frame ${result.worstShift} px)`,
                result.finalShift != null &&
                    Math.abs(result.finalShift) <= TOLERANCE_PX &&
                    Math.abs(result.worstShift ?? Infinity) <= TOLERANCE_PX,
                result,
            );
            await this.shot(`voice-${step}`);
            const watched = await this.watchSpoken(10_000);
            this.check(
                `${label}: the voice goes on and its sentence stays in view (${watched.sentences} sentences, ${watched.inView}/${watched.samples} samples in view)`,
                watched.sentences >= 2 && watched.inView >= watched.samples - 2,
                watched,
            );
        }
        await this.cdp.evaluate(`${readAloud}?.click()`);
        await sleep(500);
    }

    async osWindowResize(main: CdpSession): Promise<void> {
        const resize = (width: number, height: number) =>
            main.evaluate(
                `process.mainModule.require('electron').BrowserWindow.getAllWindows()[0].setSize(${width}, ${height})`,
            );
        await this.cdp.send('Emulation.clearDeviceMetricsOverride', {});
        await resize(1400, 880);
        await sleep(800);
        for (const readingMode of [false, true]) {
            await this.ensureReadingMode(readingMode);
            await this.scrollTo(0.5);
            const label = `OS window resize${readingMode ? ' in reading mode' : ''}`;
            const narrow = await this.measureToggle(`${label}, narrower`, async () => {
                await resize(1000, 680);
            });
            this.checkKept(narrow, false);
            await this.shot(`os-resize${readingMode ? '-reading' : ''}-narrow`);
            const wide = await this.measureLeave(`${label}, back`, async () => {
                await resize(1400, 880);
            });
            this.checkKept(wide, false);
        }
        await this.ensureReadingMode(false);
    }

    /** Script and layout time spent while the book is scrolled one step per frame. */
    async scrollCost(): Promise<Record<string, number>> {
        await this.setViewport(1440, 900);
        await this.scrollTo(0);
        await this.cdp.send('Performance.enable');
        const metrics = async () => {
            const { metrics: list } = (await this.cdp.send('Performance.getMetrics')) as {
                metrics: { name: string; value: number }[];
            };
            return Object.fromEntries(list.map((m) => [m.name, m.value]));
        };
        const before = await metrics();
        const frames = await this.cdp.evaluate<number>(
            `new Promise((resolve) => {
                const el = ${SCROLLER};
                let frames = 0;
                const step = () => {
                    el.scrollTop += 40;
                    frames += 1;
                    if (frames < 600 && el.scrollTop < el.scrollHeight - el.clientHeight) requestAnimationFrame(step);
                    else setTimeout(() => resolve(frames), 200);
                };
                requestAnimationFrame(step);
            })`,
            60_000,
        );
        const after = await metrics();
        const cost = {
            frames,
            scriptMs: Math.round((after.ScriptDuration - before.ScriptDuration) * 1000),
            layoutMs: Math.round((after.LayoutDuration - before.LayoutDuration) * 1000),
            recalcStyleMs: Math.round(
                (after.RecalcStyleDuration - before.RecalcStyleDuration) * 1000,
            ),
        };
        console.log(`scroll cost ${JSON.stringify(cost)}`);
        return cost;
    }

    /** Escape closes the search bar first, and only the next Escape leaves reading mode. */
    async escapeClosesSearchFirst(kind: string): Promise<void> {
        await this.ensureReadingMode(true);
        const ctrlF = { key: 'f', code: 'KeyF', windowsVirtualKeyCode: 70, modifiers: 2 };
        await this.cdp.send('Input.dispatchKeyEvent', { ...ctrlF, type: 'rawKeyDown' });
        await this.cdp.send('Input.dispatchKeyEvent', { ...ctrlF, type: 'keyUp' });
        const searchBox = `document.querySelector('[placeholder="Rechercher..."]')`;
        await this.cdp.waitFor(`Boolean(${searchBox})`, 'the search box');
        await this.pressEscape();
        await sleep(300);
        const afterFirst = {
            searchOpen: await this.cdp.evaluate<boolean>(`Boolean(${searchBox})`),
            readingMode: await this.readingMode(),
        };
        this.check(
            `${kind}: in reading mode, Escape closes the search bar and stays in reading mode`,
            !afterFirst.searchOpen && afterFirst.readingMode,
            afterFirst,
        );
        await this.pressEscape();
        await sleep(300);
        this.check(`${kind}: the next Escape leaves reading mode`, !(await this.readingMode()));
    }

    /** The width of the text column in reading mode, per window width and zoom. */
    async columnWidths(): Promise<Record<string, number>> {
        const widths: Record<string, number> = {};
        const measure = () =>
            this.cdp.evaluate<number>(
                `Math.round(${SCROLLER}.querySelector('[data-paragraph-index]').getBoundingClientRect().width * 10) / 10`,
            );
        for (const size of [...WINDOWS, { width: 760, height: 600 }]) {
            await this.setViewport(size.width, size.height);
            await this.ensureReadingMode(true);
            await this.zoom(-5);
            widths[`${size.width} zoom 50`] = await measure();
            await this.zoom(5);
            widths[`${size.width} zoom 100`] = await measure();
            await this.zoom(10);
            widths[`${size.width} zoom 200`] = await measure();
            await this.zoom(-10);
        }
        await this.ensureReadingMode(false);
        console.log(`column widths ${JSON.stringify(widths)}`);
        return widths;
    }

    /** The margins beside the column now belong to the view: right-click and drag from there. */
    async marginClicks(kind: string): Promise<void> {
        await this.setViewport(1440, 900);
        await this.ensureReadingMode(true);
        await this.scrollTo(0.5);
        const margin = await this.cdp.evaluate<{ x: number; y: number }>(`(() => {
            const column = ${SCROLLER}.querySelector('[data-paragraph-index]').getBoundingClientRect();
            return { x: Math.round(column.left / 2), y: Math.round(innerHeight / 2) };
        })()`);
        const mouse = { x: margin.x, y: margin.y, clickCount: 1 };
        await this.cdp.send('Input.dispatchMouseEvent', { ...mouse, type: 'mouseMoved' });
        await this.cdp.send('Input.dispatchMouseEvent', {
            ...mouse,
            button: 'right',
            type: 'mousePressed',
        });
        await this.cdp.send('Input.dispatchMouseEvent', {
            ...mouse,
            button: 'right',
            type: 'mouseReleased',
        });
        await sleep(500);
        const menu = await this.cdp.evaluate<{ open: boolean; marked: number }>(`({
            open: Boolean(document.querySelector('.ant-dropdown:not(.ant-dropdown-hidden)')),
            marked: document.querySelectorAll('.sermon-paragraph--context-target').length,
        })`);
        await this.shot(`${kind}-margin-right-click`);
        this.check(
            `${kind}: a right-click in the margin marks no paragraph`,
            menu.marked === 0,
            menu,
        );
        await this.pressEscape();
        await sleep(300);
        const afterEscape = {
            menuOpen: await this.cdp.evaluate<boolean>(
                `Boolean(document.querySelector('.ant-dropdown:not(.ant-dropdown-hidden)'))`,
            ),
            readingMode: await this.readingMode(),
        };
        this.check(
            `${kind}: Escape closes that menu and stays in reading mode`,
            !afterEscape.menuOpen && afterEscape.readingMode,
            afterEscape,
        );

        const target = await this.cdp.evaluate<{ x: number; y: number }>(`(() => {
            const column = ${SCROLLER}.querySelector('[data-paragraph-index]').getBoundingClientRect();
            return { x: Math.round(column.left + column.width / 2), y: Math.round(innerHeight / 2 + 60) };
        })()`);
        const left = { button: 'left', clickCount: 1 };
        await this.cdp.send('Input.dispatchMouseEvent', {
            ...left,
            ...margin,
            type: 'mousePressed',
        });
        for (let step = 1; step <= 5; step++) {
            await this.cdp.send('Input.dispatchMouseEvent', {
                ...left,
                type: 'mouseMoved',
                buttons: 1,
                x: margin.x + ((target.x - margin.x) * step) / 5,
                y: margin.y + ((target.y - margin.y) * step) / 5,
            });
        }
        await this.cdp.send('Input.dispatchMouseEvent', {
            ...left,
            ...target,
            type: 'mouseReleased',
        });
        await sleep(300);
        const selected = await this.cdp.evaluate<string>(`getSelection().toString()`);
        await this.shot(`${kind}-margin-drag-selection`);
        this.check(
            `${kind}: a drag from the margin selects the text it passes over (${selected.length} characters)`,
            selected.trim().length > 0,
            selected.slice(0, 80),
        );
        await this.cdp.evaluate(`getSelection().removeAllRanges()`);
        await this.ensureReadingMode(false);
    }

    async layoutFacts(kind: string): Promise<void> {
        await this.ensureReadingMode(true);
        const facts = await this.cdp.evaluate<{
            headerTop: number | null;
            scrollerTop: number;
            scrollerBottom: number;
            windowHeight: number;
            hidden: string[];
            pageScroll: number;
        }>(`(() => {
            const el = ${SCROLLER};
            const box = el.getBoundingClientRect();
            const header = document.querySelector('.mock-browser-content .sermon-header');
            const covering = [...document.querySelectorAll('body *')].filter((node) => {
                const style = getComputedStyle(node);
                if (!['fixed', 'sticky', 'absolute'].includes(style.position) || style.visibility === 'hidden' || style.opacity === '0') return false;
                if (el.contains(node) || node.contains(el)) return false;
                const r = node.getBoundingClientRect();
                return r.width > 40 && r.height > 20 && r.bottom > box.top + 1 && r.top < box.bottom - 1 && r.right > box.left && r.left < box.right;
            }).map((node) => node.tagName.toLowerCase() + '.' + String(node.className).split(' ')[0]);
            return {
                headerTop: header ? Math.round(header.getBoundingClientRect().top) : null,
                scrollerTop: Math.round(box.top),
                scrollerBottom: Math.round(box.top + el.clientHeight),
                windowHeight: innerHeight,
                hidden: covering.slice(0, 5),
                pageScroll: document.getElementById('root').scrollHeight - innerHeight,
            };
        })()`);
        this.check(
            `${kind}: in reading mode the header is at the top, the text ends at the window bottom, the page does not scroll`,
            facts.headerTop === 0 &&
                Math.abs(facts.scrollerBottom - facts.windowHeight) <= 1 &&
                facts.pageScroll <= 0,
            facts,
        );
        this.check(
            `${kind}: nothing covers the text in reading mode`,
            facts.hidden.length === 0,
            facts,
        );
        await this.ensureReadingMode(false);
    }
}

async function main() {
    const { values } = parseArgs({
        options: {
            out: { type: 'string' },
            'cache-dir': { type: 'string' },
            only: { type: 'string' },
        },
    });
    const outDir = resolve(values.out ?? join(repoRoot, 'tmp/e2e-output/reading-mode'));
    mkdirSync(outDir, { recursive: true });
    const server = await startMockLlmServer({ logFile: join(outDir, 'llm-requests.jsonl') });
    const app = new AppProcess({
        repoRoot,
        profileParent: join(repoRoot, 'tmp/e2e-profiles'),
        inspectMainProcess: true,
    });
    let run: ReadingModeRun | null = null;
    try {
        const cdp = await app.start();
        const cacheDir = resolve(values['cache-dir'] ?? join(repoRoot, 'tmp/e2e-cache'));
        await setUpApp(cdp, app, {
            repoRoot,
            cacheDir,
            mockBaseUrl: server.baseUrl,
            mockModelId: MOCK_MODEL_ID,
            languageCode: 'fr',
        });
        run = new ReadingModeRun(cdp, outDir);
        await run.setViewport(WINDOWS[0].width, WINDOWS[0].height);
        await run.openDocuments();

        const only = values.only?.split(',');
        if (only?.includes('perf')) {
            await run.showDocument(DOCUMENT_KINDS.indexOf('book'));
            const cost = await run.scrollCost();
            writeFileSync(join(outDir, 'scroll-cost.json'), JSON.stringify(cost, null, 2));
            return;
        }
        if (only?.includes('column')) {
            await run.showDocument(DOCUMENT_KINDS.indexOf('sermon'));
            const widths = await run.columnWidths();
            writeFileSync(join(outDir, 'column-widths.json'), JSON.stringify(widths, null, 2));
            return;
        }
        for (const [index, kind] of DOCUMENT_KINDS.entries()) {
            if (only && !only.includes(kind)) continue;
            console.log(`\n${kind}`);
            for (const size of WINDOWS) {
                await run.setViewport(size.width, size.height);
                await run.showDocument(index);
                await run.positions(kind, `${size.width}x${size.height}`);
            }
            await run.setViewport(WINDOWS[1].width, WINDOWS[1].height);
            await run.layoutFacts(kind);
            await run.quickToggles(kind);
            await run.scrolledInReadingMode(kind);
            await run.shortcut(kind);
            await run.searchAndSelection(kind);
            await run.marginClicks(kind);
            await run.escapeClosesSearchFirst(kind);
            for (const steps of [5, -9]) {
                await run.zoom(steps);
                await run.ensureReadingMode(false);
                await run.scrollTo(0.5);
                const label = `${kind} zoom ${steps > 0 ? 'large' : 'small'}`;
                run.checkKept(
                    await run.measureToggle(`${label} enter`, () => run!.toggleButton()),
                    false,
                );
                await run.shot(`${kind}-${steps > 0 ? 'zoom-large' : 'zoom-small'}-reading`);
                run.checkKept(
                    await run.measureLeave(`${label} leave`, () => run!.toggleButton()),
                    false,
                );
            }
            await run.zoom(4);
        }

        if (!only || only.includes('voice')) {
            console.log('\nwhile the voice reads');
            await run.installSherpaVoice(app.appDataDir, cacheDir);
            await run.reloadReadingView();
            await run.setViewport(WINDOWS[1].width, WINDOWS[1].height);
            await run.showDocument(DOCUMENT_KINDS.indexOf('custom'));
            await run.whileTheVoiceReads();
        }

        if (!only || only.includes('window')) {
            console.log('\nOS window resize');
            await run.showDocument(DOCUMENT_KINDS.indexOf('sermon'));
            await run.osWindowResize(await app.connectMainProcess());
        }
    } finally {
        const passed = run?.results.filter((r) => r.passed).length ?? 0;
        const total = run?.results.length ?? 0;
        writeFileSync(join(outDir, 'results.json'), JSON.stringify(run?.results ?? [], null, 2));
        writeFileSync(
            join(outDir, 'measurements.json'),
            JSON.stringify(run?.measurements ?? [], null, 2),
        );
        console.log(`\n${passed}/${total} checks passed. Output: ${outDir}`);
        writeFileSync(join(outDir, 'main.log'), app.mainLog());
        await app.stop();
        await server.close();
        if (!run || passed !== total || total === 0) process.exitCode = 1;
    }
}

await main();
