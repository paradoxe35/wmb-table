import type { CaseContext, E2eCase } from './case-runner';

const BOOK_TAG = `[...document.querySelectorAll('.ai-reference-tag')].find((tag) => tag.dataset.href?.startsWith('wmb://book/'))`;
const SIDEBAR_TABS = `[...document.querySelectorAll('.panel__group .tab')]`;
const BOOKS_SIDEBAR_TAB = `${SIDEBAR_TABS}[2]`;
const CHAPTER_HEADER = `document.querySelector('.book-content-header')`;

async function waitFor(ctx: CaseContext, expression: string, label: string, timeoutMs = 15_000) {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
        if (await ctx.page.evaluate<boolean>(`Boolean(${expression})`)) return true;
        if (Date.now() > deadline) throw new Error(`Timed out waiting for ${label}`);
        await new Promise((resolve) => setTimeout(resolve, 150));
    }
}

/** Clicks until the element has focus: the first click can land while the picker still slides in. */
async function focusByClick(ctx: CaseContext, element: string, label: string): Promise<void> {
    for (let attempt = 0; attempt < 5; attempt++) {
        await ctx.page.clickElement(element, label);
        const focused = await waitFor(
            ctx,
            `document.activeElement === ${element}`,
            label,
            600,
        ).catch(() => false);
        if (focused) return;
    }
    throw new Error(`Could not focus ${label}`);
}

/** True when the line's top sits in the visible part of the document. */
const lineOnScreen = (line: number) => `(() => {
    const scroller = document.getElementById('page-container');
    const element = document.querySelector('[data-paragraph-index="${line}"]');
    if (!scroller || !element) return false;
    const view = scroller.getBoundingClientRect();
    const box = element.getBoundingClientRect();
    return box.top >= view.top - 2 && box.top < view.bottom - 20;
})()`;

interface MarkerStyle {
    background: string;
    color: string;
    fontWeight: string;
}

/** Gray when red, green and blue sit within a few steps of each other. */
function isNeutral(cssColor: string): boolean {
    const [r, g, b] = (cssColor.match(/[\d.]+/g) ?? []).map(Number);
    return [r, g, b].every(Number.isFinite) && Math.max(r, g, b) - Math.min(r, g, b) <= 12;
}

/** The marker is a quiet gray badge in both themes, never the old blue fill. */
async function checkMarkerIsGray(ctx: CaseContext, marker: string, label: string): Promise<void> {
    for (const theme of ['light', 'dark'] as const) {
        await ctx.page.setTheme(theme);
        const style = await ctx.page.evaluate<MarkerStyle | null>(`(() => {
            const marker = ${marker};
            if (!marker) return null;
            const style = getComputedStyle(marker);
            return { background: style.backgroundColor, color: style.color, fontWeight: style.fontWeight };
        })()`);
        ctx.check(
            `${label} is gray and medium weight in the ${theme} theme`,
            !!style &&
                isNeutral(style.background) &&
                isNeutral(style.color) &&
                style.fontWeight === '500',
            style,
        );
    }
    await ctx.page.setTheme('light');
}

async function openLinkFromChat(ctx: CaseContext): Promise<void> {
    await ctx.page.send('Que disent les livres de la révélation ? #scenario:books');
    await ctx.waitForRunEnd();
    const href = await ctx.page.evaluate<string>(`${BOOK_TAG}?.dataset.href ?? ''`);
    const line = Number(href.split('/')[6]);
    ctx.check('the answer cites a book line', Number.isInteger(line) && line > 0, href);

    await ctx.page.clickElement(BOOK_TAG, 'the book reference in the answer');
    await waitFor(ctx, CHAPTER_HEADER, 'the book chapter');
    const blinked = await waitFor(
        ctx,
        `document.querySelector('[data-paragraph-index="${line}"]')?.classList.contains('paragraph-highlight-blink')`,
        `line ${line} to blink`,
        3000,
    ).catch(() => false);
    ctx.check(`the chapter jumps to line ${line} and marks it`, blinked);
    ctx.check(`line ${line} is on screen`, await ctx.page.evaluate<boolean>(lineOnScreen(line)));
    const numbers = await ctx.page.evaluate<{ cited: string; shown: string }>(`({
        cited: (${BOOK_TAG}?.textContent ?? '').match(/§(\\d+)/)?.[1] ?? '',
        shown: document.querySelector('[data-paragraph-index="${line}"] .line-number')?.textContent ?? '',
    })`);
    ctx.check(
        'the answer cites the paragraph number the chapter shows for that line',
        numbers.cited !== '' && numbers.cited === numbers.shown,
        numbers,
    );
    await waitFor(
        ctx,
        `document.querySelector('.chrome-tab[data-active="true"] .chrome-tab-book-marker')`,
        'the chapter marker in the tab',
    );
    const tab = await ctx.page.evaluate<{
        marker: string;
        label: string;
        tooltip: string;
    }>(`(() => {
        const tab = document.querySelector('.chrome-tab[data-active="true"]');
        return {
            marker: tab?.querySelector('.chrome-tab-book-marker')?.textContent ?? '',
            label: tab?.querySelector('.chrome-tab-title')?.textContent ?? '',
            tooltip: tab?.title ?? '',
        };
    })()`);
    ctx.check(
        'the opened tab leads with the chapter marker, then the chapter title alone',
        /^\d+[A-Z]?$/.test(tab.marker) && tab.label.length > 0 && !tab.label.includes(' — '),
        tab,
    );
    ctx.check(
        'the tab tooltip names the chapter label, its title and the book',
        tab.tooltip.includes(` ${tab.marker} · ${tab.label} — `),
        tab,
    );
    await checkMarkerIsGray(
        ctx,
        `document.querySelector('.chrome-tab[data-active="true"] .chrome-tab-book-marker')`,
        'the active tab marker',
    );
    await ctx.shot('link-at-line');
}

async function browseBooks(ctx: CaseContext): Promise<void> {
    await ctx.page.clickElement(BOOKS_SIDEBAR_TAB, 'the Livres sidebar tab');
    await waitFor(ctx, `document.querySelectorAll('.book-list-item').length === 2`, 'two books');
    ctx.check(
        'the tab is named Livres',
        (await ctx.page.evaluate<string>(`${BOOKS_SIDEBAR_TAB}.textContent`)) === 'Livres',
    );
    await ctx.shot('book-list');

    await ctx.page.clickElement(`document.querySelector('[data-book-id="1"]')`, 'the first book');
    await waitFor(ctx, `document.querySelectorAll('.book-chapter-row').length > 5`, 'the chapters');
    await checkMarkerIsGray(
        ctx,
        `document.querySelector('.book-chapter-row__marker')`,
        'a chapter marker in the picker',
    );
    await focusByClick(
        ctx,
        `document.querySelector('.book-chapters__search input')`,
        'the chapter search',
    );
    await ctx.page.insertText('3');
    await waitFor(
        ctx,
        `document.querySelector('.book-chapter-row__marker')?.textContent === '3'`,
        'chapter 3 first',
    );
    await ctx.shot('picker-filtered');

    await ctx.page.clickElement(
        `document.querySelector('.book-chapter-row[data-chapter="3"]')`,
        'chapter 3',
    );
    await waitFor(
        ctx,
        `document.querySelector('.bible-chapter-nav__title')?.textContent?.endsWith(' 3')`,
        'chapter 3 opened',
    );
    ctx.check(
        'chapter 3 shows its headings',
        await ctx.page.evaluate<boolean>(
            `document.querySelectorAll('.sermon-paragraph--heading').length > 0`,
        ),
    );
    await checkMarkerIsGray(
        ctx,
        `document.querySelector('.book-chapter-row--active .book-chapter-row__marker')`,
        'the active chapter marker in the picker',
    );
    await ctx.shot('chapter-3');

    await ctx.page.clickElement(
        `document.querySelector('.book-chapters__header button')`,
        'the back button',
    );
    ctx.check(
        'going back flashes the book the reader came from',
        await ctx.page.evaluate<boolean>(
            `document.querySelector('[data-book-id="1"]')?.classList.contains('sidebar-item--flash') ?? false`,
        ),
    );
}

interface AppState {
    sidebarTab: number;
    documentTabs: string[];
}

const readAppState = (ctx: CaseContext) =>
    ctx.page.evaluate<AppState>(`({
        sidebarTab: Math.max(0, ${SIDEBAR_TABS}.findIndex((tab) => tab.classList.contains('active'))),
        documentTabs: [...document.querySelectorAll('.chrome-tab')].map((tab) => tab.title),
    })`);

/** Closes the tabs the case opened, reselects the sidebar tab and brings the chat back. */
async function restoreAppState(ctx: CaseContext, before: AppState): Promise<void> {
    const openedTab = `[...document.querySelectorAll('.chrome-tab')].find((tab) => !${JSON.stringify(before.documentTabs)}.includes(tab.title))`;
    const tabCount = `document.querySelectorAll('.chrome-tab').length`;
    while (await ctx.page.evaluate<boolean>(`Boolean(${openedTab})`)) {
        const count = await ctx.page.evaluate<number>(tabCount);
        await ctx.page.clickElement(
            `${openedTab}?.querySelector('.chrome-tab-close')`,
            'the close button of a tab the case opened',
        );
        await waitFor(ctx, `${tabCount} < ${count}`, 'the tab to close');
    }
    await ctx.page.clickElement(
        `${SIDEBAR_TABS}[${before.sidebarTab}]`,
        'the sidebar tab the case started on',
    );
    await ctx.page.open();
}

const booksUi: E2eCase = {
    name: 'books-ui',
    description:
        'A chat book link opens the chapter at its line; the Livres tab lists, filters and opens chapters',
    async run(ctx) {
        const before = await readAppState(ctx);
        try {
            await openLinkFromChat(ctx);
            await browseBooks(ctx);
        } finally {
            await restoreAppState(ctx, before);
        }
        const after = await readAppState(ctx);
        ctx.check(
            'the case leaves the tabs and sidebar as it found them',
            JSON.stringify(after) === JSON.stringify(before),
            { before, after },
        );
    },
};

export const booksUiCases: E2eCase[] = [booksUi];
