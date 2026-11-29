import type { CaseContext, E2eCase } from './case-runner';

const BOOK_TAG = `[...document.querySelectorAll('.ai-reference-tag')].find((tag) => tag.dataset.href?.startsWith('wmb://book/'))`;
const BOOKS_SIDEBAR_TAB = `[...document.querySelectorAll('.panel__group .tab')][2]`;
const CHAPTER_HEADER = `document.querySelector('.book-content-header')`;

async function waitFor(ctx: CaseContext, expression: string, label: string, timeoutMs = 15_000) {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
        if (await ctx.page.evaluate<boolean>(`Boolean(${expression})`)) return true;
        if (Date.now() > deadline) throw new Error(`Timed out waiting for ${label}`);
        await new Promise((resolve) => setTimeout(resolve, 150));
    }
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
    ctx.check(
        'the opened tab is a book tab titled "<book> — <chapter>"',
        await ctx.page.evaluate<boolean>(
            `[...document.querySelectorAll('.chrome-tab[data-active="true"]')].some((tab) => / — /.test(tab.title))`,
        ),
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
    await ctx.page.clickElement(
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

const booksUi: E2eCase = {
    name: 'books-ui',
    description:
        'A chat book link opens the chapter at its line; the Livres tab lists, filters and opens chapters',
    async run(ctx) {
        await openLinkFromChat(ctx);
        await browseBooks(ctx);
    },
};

export const booksUiCases: E2eCase[] = [booksUi];
