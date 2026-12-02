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
/** The picker slides in, so a click on its search icon can land while it still moves: retry it. */
async function openChapterSearch(ctx: CaseContext, label: string): Promise<void> {
    const focused = `document.activeElement === document.querySelector('.book-chapters__search input')`;
    for (let attempt = 0; attempt < 5; attempt++) {
        if (
            await ctx.page.evaluate<boolean>(
                `Boolean(document.querySelector('.book-chapters__search-toggle'))`,
            )
        ) {
            await ctx.page.clickElement(
                `document.querySelector('.book-chapters__search-toggle')`,
                `${label} icon`,
            );
        }
        if (
            await waitFor(ctx, focused, `${label} to open`, 1500).then(
                () => true,
                () => false,
            )
        )
            return;
    }
    await waitFor(ctx, focused, `${label} to open`);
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
    const view = await ctx.page.evaluate<{
        label: string;
        lineNumbers: string[];
        editionMarks: number;
    }>(`({
        label: ${BOOK_TAG}?.textContent ?? '',
        lineNumbers: [...document.querySelectorAll('.sermon-paragraph--book .line-number')]
            .map((element) => element.textContent)
            .filter(Boolean),
        editionMarks: document.querySelectorAll('.book-page-label, .book-page-break, .book-footnote').length,
    })`);
    ctx.check('the chapter shows no line numbers', view.lineNumbers.length === 0, view);
    ctx.check('the answer never cites a book with §', !view.label.includes('§'), view);
    if (view.editionMarks > 0) {
        ctx.check(
            'with the edition data, the answer cites a printed page or a Stone number',
            /p\. \d+|No\. \d+/.test(view.label),
            view,
        );
    }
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

const REMINDER_CLOSE = `document.querySelector('.ant-notification-notice-close')`;

/** A "did you know" reminder opens over the sidebar once a session has run long enough. */
async function dismissFeatureReminder(ctx: CaseContext): Promise<void> {
    if (!(await ctx.page.evaluate<boolean>(`Boolean(${REMINDER_CLOSE})`))) return;
    await ctx.page.clickElement(REMINDER_CLOSE, 'the reminder close button');
    await waitFor(ctx, `!${REMINDER_CLOSE}`, 'the reminder to close');
}

async function browseBooks(ctx: CaseContext): Promise<void> {
    await dismissFeatureReminder(ctx);
    await ctx.page.clickElement(BOOKS_SIDEBAR_TAB, 'the Livres sidebar tab');
    await waitFor(ctx, `document.querySelectorAll('.book-list-item').length === 2`, 'two books');
    const tabNames = await ctx.page.evaluate<string[]>(
        `${SIDEBAR_TABS}.map((tab) => tab.textContent)`,
    );
    ctx.check(
        'the sidebar has exactly the Prédications, Bible and Livres tabs',
        tabNames.join('|') === 'Prédications|Bible|Livres',
        tabNames,
    );
    await ctx.shot('book-list');

    await ctx.page.clickElement(`document.querySelector('[data-book-id="1"]')`, 'the first book');
    await waitFor(ctx, `document.querySelectorAll('.book-chapter-row').length > 5`, 'the chapters');
    await checkMarkerIsGray(
        ctx,
        `document.querySelector('.book-chapter-row__marker')`,
        'a chapter marker in the picker',
    );
    ctx.check(
        'the chapter search starts as an icon',
        await ctx.page.evaluate<boolean>(
            `Boolean(document.querySelector('.book-chapters__search-toggle')) && !document.querySelector('.book-chapters__search input')`,
        ),
    );
    await ctx.shot('picker-search-closed');
    await dismissFeatureReminder(ctx);
    await openChapterSearch(ctx, 'the chapter search');
    await ctx.page.insertText('3');
    await waitFor(
        ctx,
        `document.querySelector('.book-chapter-row__marker')?.textContent === '3'`,
        'chapter 3 first',
    );
    await ctx.shot('picker-filtered');

    await dismissFeatureReminder(ctx);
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
    const hasPages = await checkPrintedPages(ctx);
    await ctx.shot('chapter-3');
    if (await ctx.page.evaluate<boolean>(`Boolean(document.querySelector('.book-page-break'))`)) {
        await ctx.page.evaluate(
            `document.querySelector('.book-page-break').scrollIntoView({ block: 'center' })`,
        );
        await ctx.shot('chapter-3-page-turn');
    }
    if (hasPages) await goToPrintedPages(ctx);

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
    await readStone(ctx);
}

interface PrintedPages {
    pickerPage: string;
    pageLabels: string[];
    pageTurns: number;
    textWithoutMarks: boolean;
}

/**
 * With the PDF layer (once the catalogue ships it), chapter 3 starts on p. 66 of the English
 * edition and its pages are marked; without it the chapter reads as plain text.
 */
async function checkPrintedPages(ctx: CaseContext): Promise<boolean> {
    const pages = await ctx.page.evaluate<PrintedPages>(`(() => {
        const contents = [...document.querySelectorAll('.sermon-paragraph--book .paragraph-content')];
        return {
            pickerPage: document.querySelector('.book-chapter-row[data-chapter="3"] .book-chapter-row__page')?.textContent ?? '',
            pageLabels: [...document.querySelectorAll('.book-page-label')].map((label) => label.dataset.page),
            pageTurns: document.querySelectorAll('.paragraph-content .book-page-break').length,
            textWithoutMarks: contents.every((content) => !/p\. \d/.test(content.textContent ?? '')),
        };
    })()`);
    ctx.check('page marks never join the paragraph text', pages.textWithoutMarks, pages);
    const hasPages = await ctx.page.evaluate<boolean>(`Boolean(${PAGE_BUTTON})`);
    ctx.check('the page button shows only with printed pages', hasPages === !!pages.pickerPage, {
        hasPages,
        pages,
    });
    if (!pages.pickerPage) return false;
    ctx.check(
        'the picker gives chapter 3 its printed start page',
        pages.pickerPage === 'p. 66',
        pages,
    );
    ctx.check(
        'the chapter marks its first printed page and the pages that turn mid-paragraph',
        pages.pageLabels[0] === 'p. 66' && pages.pageTurns > 0,
        pages,
    );
    return true;
}

const PAGE_BUTTON = `document.querySelector('.book-page-button')`;
const PAGE_PICKER = `[...document.querySelectorAll('.book-page-picker')].find((picker) => picker.getBoundingClientRect().width > 0)`;

interface PageLanding {
    chapterLabel: string;
    headerPage: string;
    /** Pixels from the top of the text to the flashing page start. */
    flashTop: number | null;
}

const readPageLanding = (ctx: CaseContext) =>
    ctx.page.evaluate<PageLanding>(`(() => {
        const scroller = document.getElementById('page-container');
        const flash = document.querySelector('.book-page-break--flash, .paragraph-highlight-blink');
        return {
            chapterLabel: document.querySelector('.bible-chapter-nav__title')?.textContent ?? '',
            headerPage: ${PAGE_BUTTON}?.textContent ?? '',
            flashTop: flash ? Math.round(flash.getBoundingClientRect().top - scroller.getBoundingClientRect().top) : null,
        };
    })()`);

const landedNearTop = (landing: PageLanding) =>
    landing.flashTop != null && landing.flashTop >= 0 && landing.flashTop <= 80;

async function goToPage(ctx: CaseContext, page: string): Promise<void> {
    await ctx.page.clickElement(PAGE_BUTTON, 'the page button');
    await waitFor(
        ctx,
        `document.activeElement === ${PAGE_PICKER}?.querySelector('input')`,
        'the page picker',
    );
    await ctx.page.insertText(page);
    await ctx.page.pressEnter();
}

/** The page picker lands on a page turn of the open chapter, then on a page of another chapter. */
async function goToPrintedPages(ctx: CaseContext): Promise<void> {
    await ctx.page.evaluate(`document.getElementById('page-container').scrollTop = 0`);
    await waitFor(ctx, `${PAGE_BUTTON}?.textContent === 'p. 66'`, 'the first page in the header');
    await ctx.page.clickElement(PAGE_BUTTON, 'the page button');
    await waitFor(ctx, PAGE_PICKER, 'the page picker');
    const grid = await ctx.page.evaluate<{ first: string; last: string; current: string }>(`(() => {
        const pages = [...${PAGE_PICKER}.querySelectorAll('.book-page-picker__grid button')];
        return {
            first: pages[0]?.textContent ?? '',
            last: pages.at(-1)?.textContent ?? '',
            current: ${PAGE_PICKER}.querySelector('[aria-current="page"]')?.textContent ?? '',
        };
    })()`);
    ctx.check(
        'the picker lists pages 66 to 109 of chapter 3, the first one current',
        grid.first === '66' && grid.last === '109' && grid.current === '66',
        grid,
    );
    await ctx.shot('page-picker');

    await ctx.page.insertText('9999');
    await ctx.page.pressEnter();
    await waitFor(
        ctx,
        `${PAGE_PICKER}?.querySelector('[role="alert"]')`,
        'the invalid page message',
    );
    const message = await ctx.page.evaluate<string>(
        `${PAGE_PICKER}.querySelector('[role="alert"]').textContent`,
    );
    ctx.check(
        'a page outside the book is explained with the pages it has',
        message === 'La page 9999 n’est pas dans ce livre. Choisissez une page de 9 à 381.',
        message,
    );
    await ctx.shot('page-picker-invalid');
    await ctx.page.clickElement(
        `[...document.querySelectorAll('.ant-modal-close')].find((close) => close.getBoundingClientRect().width > 0)`,
        'the picker close button',
    );
    await waitFor(ctx, `!${PAGE_PICKER}`, 'the picker to close');

    const turn = await ctx.page.evaluate<string>(
        `document.querySelectorAll('.paragraph-content .book-page-break')[2]?.dataset.page ?? ''`,
    );
    await goToPage(ctx, turn);
    await waitFor(
        ctx,
        `document.querySelector('.book-page-break--flash')`,
        'the page turn to flash',
    );
    await waitFor(
        ctx,
        `${PAGE_BUTTON}?.textContent === 'p. ${turn}'`,
        'the page in the header',
        3000,
    ).catch(() => false);
    const sameChapter = await readPageLanding(ctx);
    ctx.check(
        `page ${turn} lands with its page-turn mark at the top of the text`,
        landedNearTop(sameChapter) && sameChapter.headerPage === `p. ${turn}`,
        { turn, sameChapter },
    );
    await ctx.shot('page-turn-landing');

    await goToPage(ctx, '170');
    await waitFor(
        ctx,
        `document.querySelector('.bible-chapter-nav__title')?.textContent?.endsWith(' 5')`,
        'chapter 5',
    );
    await waitFor(ctx, `${PAGE_BUTTON}?.textContent === 'p. 170'`, 'page 170 in the header');
    const otherChapter = await readPageLanding(ctx);
    ctx.check(
        'page 170 opens chapter 5 and lands on that page at the top of the text',
        landedNearTop(otherChapter),
        otherChapter,
    );
    await ctx.shot('page-in-other-chapter');
}

interface StoneView {
    heading: string;
    footnotes: number;
    references: string[];
}

async function readStone(ctx: CaseContext): Promise<void> {
    for (let attempt = 0; attempt < 5; attempt++) {
        await ctx.page.clickElement(`document.querySelector('[data-book-id="2"]')`, 'the Stones');
        const opened = await waitFor(
            ctx,
            `document.querySelectorAll('.book-chapter-row').length > 5`,
            'the stones',
            1500,
        ).catch(() => false);
        if (opened) break;
    }
    await waitFor(ctx, `document.querySelectorAll('.book-chapter-row').length > 5`, 'the stones');
    await openChapterSearch(ctx, 'the stone search');
    await ctx.page.insertText('62');
    await waitFor(
        ctx,
        `document.querySelector('.book-chapter-row__marker')?.textContent === '62'`,
        'stone 62 first',
    );
    await ctx.page.clickElement(`document.querySelector('.book-chapter-row')`, 'stone 62');
    await waitFor(ctx, `${CHAPTER_HEADER}`, 'stone 62 opened');
    await waitFor(
        ctx,
        `document.querySelectorAll('.sermon-paragraph--book').length > 3`,
        'its text',
    );

    const stone = await ctx.page.evaluate<StoneView>(`({
        heading: document.querySelector('.sermon-content-header__date')?.textContent ?? '',
        footnotes: document.querySelectorAll('.book-footnote').length,
        references: [...document.querySelectorAll('.book-references__entry')].map((entry) => entry.textContent),
    })`);
    ctx.check(
        'the stone is headed with its printed number',
        stone.heading === 'Spiritual Building Stone No. 62',
        stone,
    );
    if (stone.references.length > 0) {
        ctx.check(
            'the stone cites its sermons with footnotes and lists them at its end',
            stone.footnotes > 0 && stone.references[0].startsWith('[1] '),
            stone,
        );
    }
    ctx.check(
        'a Building Stone has no page button: its pages restart in every stone',
        !(await ctx.page.evaluate<boolean>(`Boolean(${PAGE_BUTTON})`)),
    );
    await ctx.shot('stone-62');
    await ctx.page.evaluate(
        `document.querySelector('.book-references')?.scrollIntoView({ block: 'center' })`,
    );
    await ctx.shot('stone-62-references');
    await ctx.page.clickElement(
        `document.querySelector('.book-chapters__header button')`,
        'the back button',
    );
}

export interface AppState {
    sidebarTab: number;
    documentTabs: string[];
}

export const readAppState = (ctx: CaseContext) =>
    ctx.page.evaluate<AppState>(`({
        sidebarTab: Math.max(0, ${SIDEBAR_TABS}.findIndex((tab) => tab.classList.contains('active'))),
        documentTabs: [...document.querySelectorAll('.chrome-tab')].map((tab) => tab.title),
    })`);

const TAB_COUNT = `document.querySelectorAll('.chrome-tab').length`;

/** The tabs slide after one closes, so a click can land between them: retry it. */
async function closeTab(ctx: CaseContext, tab: string): Promise<void> {
    const count = await ctx.page.evaluate<number>(TAB_COUNT);
    for (let attempt = 0; attempt < 5; attempt++) {
        if ((await ctx.page.evaluate<number>(TAB_COUNT)) < count) return;
        await ctx.page.clickElement(
            `${tab}?.querySelector('.chrome-tab-close')`,
            'the close button of a tab the case opened',
        );
        const closed = await waitFor(ctx, `${TAB_COUNT} < ${count}`, 'the tab to close', 1500)
            .then(() => true)
            .catch(() => false);
        if (closed) return;
    }
    await waitFor(ctx, `${TAB_COUNT} < ${count}`, 'the tab to close');
}

/** Closes the tabs the case opened, reselects the sidebar tab and brings the chat back. */
export async function restoreAppState(ctx: CaseContext, before: AppState): Promise<void> {
    await dismissFeatureReminder(ctx);
    const openedTab = `[...document.querySelectorAll('.chrome-tab')].find((tab) => !${JSON.stringify(before.documentTabs)}.includes(tab.title))`;
    while (await ctx.page.evaluate<boolean>(`Boolean(${openedTab})`)) {
        await closeTab(ctx, openedTab);
    }
    await ctx.page.clickElement(
        `${SIDEBAR_TABS}[${before.sidebarTab}]`,
        'the sidebar tab the case started on',
    );
    await ctx.page.open();
}

/** Restores the app even when the case fails, without hiding the failure behind a restore error. */
export async function runThenRestore(
    ctx: CaseContext,
    before: AppState,
    body: () => Promise<void>,
): Promise<void> {
    try {
        await body();
    } catch (error) {
        await restoreAppState(ctx, before).catch(() => undefined);
        throw error;
    }
    await restoreAppState(ctx, before);
}

const booksUi: E2eCase = {
    name: 'books-ui',
    description:
        'A chat book link opens the chapter at its line; the Livres tab lists, filters and opens chapters',
    async run(ctx) {
        const before = await readAppState(ctx);
        await runThenRestore(ctx, before, async () => {
            await openLinkFromChat(ctx);
            await browseBooks(ctx);
        });
        const after = await readAppState(ctx);
        ctx.check(
            'the case leaves the tabs and sidebar as it found them',
            JSON.stringify(after) === JSON.stringify(before),
            { before, after },
        );
    },
};

export const booksUiCases: E2eCase[] = [booksUi];
