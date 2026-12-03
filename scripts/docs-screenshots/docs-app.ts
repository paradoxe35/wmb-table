import { copyFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { AppProcess } from '../../tests/e2e/driver/app-process';
import { ensureCachedArchive } from '../../tests/e2e/driver/app-setup';
import type { CdpSession } from '../../tests/e2e/driver/cdp';
import { TOOLS_DIR } from './optimize';

export const VIEWPORT = { width: 1440, height: 900 };

/** A new reader's computer in the page language, so the app picks that language by itself. */
const SYSTEM_LOCALES: Record<string, string> = { fr: 'fr_FR', en: 'en_US', es: 'es_ES' };

export interface Clip {
    x: number;
    y: number;
    width: number;
    height: number;
}

interface Point {
    x: number;
    y: number;
}

export interface DocsAppOptions {
    repoRoot: string;
    cacheDir: string;
    booksPackDir: string;
    lang: string;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** The built app in a throwaway profile, driven like a reader would with mouse and keyboard. */
export class DocsApp {
    readonly options: DocsAppOptions;
    readonly process: AppProcess;
    private session: CdpSession | null = null;
    private mainSession: CdpSession | null = null;
    private height = VIEWPORT.height;

    constructor(options: DocsAppOptions) {
        this.options = options;
        this.process = new AppProcess({
            repoRoot: options.repoRoot,
            profileParent: join(options.repoRoot, 'tmp/docs-screenshots/profiles'),
            screen: `${VIEWPORT.width}x${VIEWPORT.height}x24`,
            systemLocale: SYSTEM_LOCALES[options.lang],
            inspectMainProcess: true,
        });
    }

    get cdp(): CdpSession {
        if (!this.session) throw new Error('The app is not started');
        return this.session;
    }

    get lang(): string {
        return this.options.lang;
    }

    async start(): Promise<void> {
        this.installSymbolFont();
        this.session = await this.process.start();
        await this.cdp.waitFor('typeof window.api?.app?.isInitialized === "function"', 'preload');
        await this.reload();
    }

    /**
     * The app's icons ❡, †, ⇤ and ⇥ come from the system fonts of Windows and macOS. A bare
     * Linux box has none with these glyphs, so the throwaway profile gets DejaVu Sans.
     */
    private installSymbolFont(): void {
        const source = join(this.options.repoRoot, TOOLS_DIR, 'node_modules/dejavu-fonts-ttf/ttf');
        if (!existsSync(source)) {
            throw new Error(
                `DejaVu fonts are missing. Run: npm install --prefix ${TOOLS_DIR} --no-save dejavu-fonts-ttf@2.37.3`,
            );
        }
        const fonts = join(this.process.homeDir, '.local/share/fonts');
        mkdirSync(fonts, { recursive: true });
        for (const file of ['DejaVuSans.ttf', 'DejaVuSans-Bold.ttf']) {
            copyFileSync(join(source, file), join(fonts, file));
        }
    }

    async stop(): Promise<void> {
        this.session?.close();
        this.mainSession?.close();
        await this.process.stop();
    }

    /** The window size of every screenshot; a taller one only for a capture of a long page. */
    async setViewport(height = VIEWPORT.height): Promise<void> {
        this.height = height;
        await this.cdp.send('Emulation.setDeviceMetricsOverride', {
            width: VIEWPORT.width,
            height,
            deviceScaleFactor: 1,
            mobile: false,
        });
        await this.cdp.send('Emulation.setEmulatedMedia', {
            features: [{ name: 'prefers-color-scheme', value: 'light' }],
        });
    }

    /**
     * Puts the cached sermon pack where the app leaves a finished download; the app then
     * installs it without downloading again when the reader clicks Download.
     */
    async stageLanguageArchive(): Promise<void> {
        const code = this.lang;
        const archive = await ensureCachedArchive(
            { repoRoot: this.options.repoRoot, cacheDir: this.options.cacheDir },
            code,
        );
        const indexesDir = join(this.process.appDataDir, 'indexes');
        mkdirSync(indexesDir, { recursive: true });
        copyFileSync(archive, join(indexesDir, `.tmp-${code}.primary.zip.download`));
    }

    async isLanguageInstalled(): Promise<boolean> {
        const installed = await this.evaluate<{ code: string }[]>(
            'window.api.languages.getInstalled()',
        );
        return installed.some((language) => language.code === this.lang);
    }

    async installLanguagePack(): Promise<void> {
        if (await this.isLanguageInstalled()) return;
        await this.stageLanguageArchive();
        await this.evaluate(`window.api.languages.install(${JSON.stringify(this.lang)})`, 600_000);
    }

    /** Places an unpacked book pack where a finished download leaves it. */
    installBookPack(code: string): boolean {
        const source = join(this.options.booksPackDir, code, 'index');
        if (!existsSync(join(source, 'meta.json'))) return false;
        const target = join(this.process.appDataDir, 'books', code);
        mkdirSync(target, { recursive: true });
        for (const file of readdirSync(source)) {
            if (!file.startsWith('.tantivy-')) copyFileSync(join(source, file), join(target, file));
        }
        return true;
    }

    evaluate<T>(expression: string, timeoutMs?: number): Promise<T> {
        return this.cdp.evaluate<T>(expression, timeoutMs);
    }

    /** Runs `expression` in the main process, where `process.mainModule.require` loads Electron. */
    async evaluateInMainProcess<T>(expression: string): Promise<T> {
        this.mainSession ??= await this.process.connectMainProcess();
        return this.mainSession.evaluate<T>(expression);
    }

    /** Elements cannot cross CDP by value, so a found element counts as `true`. */
    async waitFor<T = boolean>(expression: string, label: string, timeoutMs = 20_000): Promise<T> {
        if (process.env.DOCS_SCREENSHOTS_DEBUG) console.log(`  waiting for ${label}`);
        return this.cdp.waitFor<T>(
            `(() => { const value = (${expression}); return value instanceof Node ? true : value; })()`,
            label,
            timeoutMs,
        );
    }

    async exists(expression: string): Promise<boolean> {
        return this.evaluate<boolean>(`Boolean(${expression})`);
    }

    async reload(): Promise<void> {
        await this.cdp.reload();
        await this.setViewport();
        await this.waitFor(
            `Boolean(document.querySelector('.layout__sidebar'))`,
            'the main layout',
        );
        await this.settle(800);
    }

    /** Waits for two frames and Ant Design's transitions. */
    async settle(ms = 400): Promise<void> {
        await this.evaluate(
            `new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, ${ms}))))`,
        );
    }

    /** Centre of the element, once it has stopped moving (popups and drawers slide in). */
    async centerOf(expression: string, label: string): Promise<Point> {
        const locate = `(() => {
            const el = ${expression};
            if (!el) return null;
            const rect = el.getBoundingClientRect();
            return rect.width > 0 && rect.height > 0 ? { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 } : null;
        })()`;
        let point = await this.waitFor<Point>(locate, label);
        for (let i = 0; i < 20; i++) {
            await sleep(80);
            const next = await this.waitFor<Point>(locate, label);
            if (next.x === point.x && next.y === point.y) break;
            point = next;
        }
        return point;
    }

    async click(expression: string, label: string): Promise<void> {
        await this.mouseClick(await this.centerOf(expression, label), 'left');
    }

    async rightClick(expression: string, label: string): Promise<void> {
        await this.mouseClick(await this.centerOf(expression, label), 'right');
    }

    async hover(expression: string, label: string): Promise<void> {
        const point = await this.centerOf(expression, label);
        await this.cdp.send('Input.dispatchMouseEvent', { ...point, type: 'mouseMoved' });
    }

    async moveMouseAway(): Promise<void> {
        await this.cdp.send('Input.dispatchMouseEvent', { x: 1, y: 1, type: 'mouseMoved' });
    }

    async mouseClick(point: Point, button: 'left' | 'right'): Promise<void> {
        const mouse = { ...point, button, clickCount: 1 };
        await this.cdp.send('Input.dispatchMouseEvent', { ...point, type: 'mouseMoved' });
        await sleep(60);
        await this.cdp.send('Input.dispatchMouseEvent', { ...mouse, type: 'mousePressed' });
        await this.cdp.send('Input.dispatchMouseEvent', { ...mouse, type: 'mouseReleased' });
    }

    /** Clicks the first visible element of `selector` whose text includes `text`. */
    async clickText(selector: string, text: string): Promise<void> {
        await this.click(byText(selector, text), `"${text}" in ${selector}`);
    }

    async typeText(text: string): Promise<void> {
        await this.cdp.send('Input.insertText', { text });
    }

    async pressKey(key: string, code: string, keyCode: number): Promise<void> {
        const event = { key, code, windowsVirtualKeyCode: keyCode };
        await this.cdp.send('Input.dispatchKeyEvent', { ...event, type: 'keyDown' });
        await this.cdp.send('Input.dispatchKeyEvent', { ...event, type: 'keyUp' });
    }

    async pressEscape(): Promise<void> {
        await this.pressKey('Escape', 'Escape', 27);
    }

    /** Box of the element (or the union of several), in page pixels. */
    async boxOf(expression: string, label: string): Promise<Clip> {
        return this.waitFor<Clip>(
            `(() => {
                const found = ${expression};
                const list = Array.isArray(found) ? found : [found];
                const rects = list.filter(Boolean).map((el) => el.getBoundingClientRect()).filter((r) => r.width > 0);
                if (rects.length === 0) return null;
                const left = Math.min(...rects.map((r) => r.left));
                const top = Math.min(...rects.map((r) => r.top));
                const right = Math.max(...rects.map((r) => r.right));
                const bottom = Math.max(...rects.map((r) => r.bottom));
                return { x: left, y: top, width: right - left, height: bottom - top };
            })()`,
            label,
        );
    }

    async screenshot(clip?: Clip): Promise<Buffer> {
        await this.hideCaret();
        const params: Record<string, unknown> = { format: 'png' };
        if (clip) params.clip = { ...fitClip(clip, this.height), scale: 1 };
        const result = await this.cdp.send('Page.captureScreenshot', params);
        return Buffer.from(String(result.data), 'base64');
    }

    /** A blinking caret in a screenshot looks like a glitch. */
    private async hideCaret(): Promise<void> {
        await this.evaluate(
            `document.documentElement.style.setProperty('caret-color', 'transparent')`,
        );
    }
}

const APOSTROPHE_VARIANTS = /[’‘´]/g;

/** A pack refresh can trade ’ for ' (or back), so a content phrase matches either way. */
export function withPlainApostrophes(text: string): string {
    return text.replace(APOSTROPHE_VARIANTS, "'");
}

/** Page code giving the same text as `withPlainApostrophes`, for an expression evaluated in the window. */
export function withPlainApostrophesInPage(expression: string): string {
    return `${expression}.replace(${APOSTROPHE_VARIANTS.toString()}, "'")`;
}

export function byText(selector: string, text: string): string {
    return `[...document.querySelectorAll(${JSON.stringify(selector)})].find((el) => el.getBoundingClientRect().width > 0 && el.textContent.includes(${JSON.stringify(text)}))`;
}

/** Grows a clip by `margin`; the capture keeps it inside the window. */
export function padClip(clip: Clip, margin: number): Clip {
    return {
        x: clip.x - margin,
        y: clip.y - margin,
        width: clip.width + 2 * margin,
        height: clip.height + 2 * margin,
    };
}

function fitClip(clip: Clip, height = VIEWPORT.height): Clip {
    const x = Math.max(0, Math.round(clip.x));
    const y = Math.max(0, Math.round(clip.y));
    const right = Math.min(VIEWPORT.width, Math.round(clip.x + clip.width));
    const bottom = Math.min(height, Math.round(clip.y + clip.height));
    return { x, y, width: right - x, height: bottom - y };
}
