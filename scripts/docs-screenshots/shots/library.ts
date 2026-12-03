import { byText, type Clip, type DocsApp } from '../docs-app';
import {
    around,
    closeModals,
    OPEN_MODAL,
    openSidebarTab,
    openTab,
    showReading,
    SIDEBAR_TABS,
    waitForModal,
} from './navigation';
import type { Shot, ShotContext } from './types';
import { uiText } from './ui-text';

const RIGHT_COLUMN = `${SIDEBAR_TABS}[0]?.closest('.panel__group')`;
const inRightColumn = (selector: string) =>
    `[...document.querySelectorAll('${selector}')].filter((el) => el.getBoundingClientRect().left > 1140)`;
const RIGHT_SEGMENT = (index: number) => `${inRightColumn('.ant-segmented-item')}[${index}]`;
const RIGHT_SELECT = `${inRightColumn('.ant-select')}[0]`;
const RIGHT_ITEMS = inRightColumn('.sidebar-item');

function sermonTitle(ctx: ShotContext, sermonId: string): string {
    const sermon = ctx.seed?.sermons.get(sermonId);
    if (!sermon) throw new Error(`Sermon ${sermonId} was not seeded`);
    return sermon.title;
}

async function rightColumnClip(app: DocsApp, bottom = 900, leftContext = 0): Promise<Clip> {
    const column = await app.boxOf(RIGHT_COLUMN, 'the right column');
    return {
        x: column.x - leftContext,
        y: 64,
        width: column.width + leftContext,
        height: bottom - 64,
    };
}

/** Shows the Bible tab of the right column and returns its « Télécharger d'autres versions » button. */
async function openOtherVersionsButton(ctx: ShotContext): Promise<string> {
    const { app } = ctx;
    await showReading(app);
    await openSidebarTab(app, 1);
    const button = byText(
        '.layout__sidebar button',
        uiText(ctx.content.lang, "Télécharger d'autres versions"),
    );
    await app.waitFor(button, 'the other versions button');
    await app.settle(400);
    return button;
}

async function bookTabTitle(ctx: ShotContext): Promise<string> {
    const { bookId, chapter } = ctx.content.bookTab;
    const chapters = await ctx.app.evaluate<{ chapter: number; title: string }[]>(
        `window.api.books.getChapters(${bookId}, ${JSON.stringify(ctx.content.lang)})`,
    );
    return chapters.find((item) => item.chapter === chapter)?.title ?? '';
}

async function openBooksTab(ctx: ShotContext): Promise<void> {
    await openSidebarTab(ctx.app, 2);
    if (await ctx.app.exists(`document.querySelector('.book-chapters__header button')`)) {
        await ctx.app.click(
            `document.querySelector('.book-chapters__header button')`,
            'back to the books',
        );
    }
    await ctx.app.waitFor(
        `document.querySelectorAll('.book-list-item').length === 2`,
        'the two books',
    );
    await ctx.app.settle(500);
}

/** Scrolls the open chapter so the first line holding `selector` sits `offset` pixels below the top. */
async function scrollToBookLine(app: DocsApp, selector: string, offset: number): Promise<void> {
    await app.waitFor(`document.querySelector(${JSON.stringify(selector)})`, selector);
    await app.evaluate(`(() => {
        const scroller = document.getElementById('page-container');
        const line = document.querySelector(${JSON.stringify(selector)}).closest('[data-paragraph-index]');
        scroller.scrollTop += line.getBoundingClientRect().top - scroller.getBoundingClientRect().top - ${offset};
    })()`);
    await app.settle(600);
}

export const libraryShots: Shot[] = [
    {
        name: 'interface-overview-main-screen',
        async run(ctx) {
            await openTab(ctx.app, sermonTitle(ctx, ctx.content.mainSermonId));
            await ctx.app.evaluate(`document.getElementById('page-container').scrollTop = 0`);
            await openSidebarTab(ctx.app, 0);
        },
    },
    {
        name: 'interface-overview-sidebar-tabs',
        async run(ctx) {
            await showReading(ctx.app);
            await openSidebarTab(ctx.app, 0);
            return rightColumnClip(ctx.app, 420, 24);
        },
    },
    {
        name: 'sermons-sidebar-list',
        async run(ctx) {
            const { app, content } = ctx;
            await openTab(app, sermonTitle(ctx, content.mainSermonId));
            await openSidebarTab(app, 0);
            await app.click(RIGHT_SEGMENT(1), 'the years filter');
            await app.settle(600);
            const year = String(
                new Date(ctx.seed?.sermons.get(content.mainSermonId)?.dateMs ?? 0).getUTCFullYear(),
            );
            await app.evaluate(
                `${RIGHT_SELECT}.querySelector('.ant-select-selector, .ant-select-content, span').dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))`,
            );
            await app.click(
                byText(
                    '.ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option',
                    year,
                ),
                `the year ${year}`,
            );
            await app.settle(800);
            await app.hover(`${RIGHT_ITEMS}[4]`, 'a sermon of that year');
            await app.settle(300);
            return rightColumnClip(app, 900, 420);
        },
        async cleanup(ctx) {
            await ctx.app.moveMouseAway();
            await ctx.app.click(RIGHT_SEGMENT(0), 'the search filter');
        },
    },
    {
        name: 'bible-book-browser',
        async run(ctx) {
            const { app, content } = ctx;
            const bookName = await app.evaluate<string>(
                `(async () => (await window.api.bible.getBooks({ book: ${JSON.stringify(content.bibleTab.bookCode)}, chapter: ${JSON.stringify(content.bibleTab.chapter)}, verse: '1' }))[0].bookName)()`,
            );
            await openTab(app, bookName);
            await openSidebarTab(app, 1);
            const book = `${RIGHT_ITEMS}.find((item) => item.innerText.split('\\n')[0].trim() === ${JSON.stringify(bookName)})`;
            for (let i = 0; i < 60 && !(await app.exists(book)); i++) {
                await app.evaluate(
                    `[...document.querySelectorAll('*')].find((el) => el.getBoundingClientRect().left > 1140 && el.scrollHeight > el.clientHeight + 50 && getComputedStyle(el).overflowY !== 'visible').scrollTop += 400`,
                );
                await app.settle(100);
            }
            await app.evaluate(`${book}.scrollIntoView({ block: 'center' })`);
            await app.click(book, `the book ${bookName}`);
            await app.settle(600);
            await app.hover(
                `${inRightColumn('button')}.find((button) => button.innerText.trim() === ${JSON.stringify(content.bibleTab.chapter)})`,
                'the open chapter',
            );
            await app.settle(300);
        },
        async cleanup(ctx) {
            await ctx.app.moveMouseAway();
            await openSidebarTab(ctx.app, 0);
        },
    },
    {
        name: 'bible-other-versions-button',
        cleanup: (ctx) => openSidebarTab(ctx.app, 0),
        async run(ctx) {
            await openOtherVersionsButton(ctx);
            return rightColumnClip(ctx.app, 420, 24);
        },
    },
    {
        name: 'bible-versions-modal',
        async cleanup(ctx) {
            await closeModals(ctx.app);
            await openSidebarTab(ctx.app, 0);
        },
        async run(ctx) {
            const { app } = ctx;
            await app.click(await openOtherVersionsButton(ctx), 'the other versions button');
            await waitForModal(app, 'the Bible versions window');
            return around(app, [OPEN_MODAL], 24);
        },
    },
    {
        name: 'books-sidebar-list',
        cleanup: showSermonList,
        async run(ctx) {
            await showReading(ctx.app);
            await openBooksTab(ctx);
            const list = await ctx.app.boxOf(
                `[...document.querySelectorAll('.book-list-item')]`,
                'the books',
            );
            return rightColumnClip(ctx.app, Math.max(420, list.y + list.height + 60), 420);
        },
    },
    {
        name: 'books-chapter-picker',
        cleanup: showSermonList,
        async run(ctx) {
            const { app, content } = ctx;
            await showReading(app);
            await openBooksTab(ctx);
            await app.click(
                `document.querySelector('[data-book-id="${content.bookTab.bookId}"]')`,
                'the book',
            );
            await app.waitFor(
                `document.querySelectorAll('.book-chapter-row').length > 5`,
                'the chapters',
            );
            await app.settle(600);
            const rows = await app.boxOf(
                `[...document.querySelectorAll('.book-chapter-row')]`,
                'the rows',
            );
            return rightColumnClip(app, Math.min(900, rows.y + rows.height + 24), 420);
        },
    },
    {
        name: 'books-chapter-view',
        cleanup: showSermonList,
        async run(ctx) {
            await openStone(ctx, ctx.content.stoneChapter);
            await scrollToBookLine(ctx.app, '.book-citation[data-footnote]', 260);
        },
    },
    {
        name: 'books-pages-and-references',
        cleanup: showSermonList,
        async run(ctx) {
            const { app, content } = ctx;
            await openTab(app, await bookTabTitle(ctx));
            await app.evaluate(`document.getElementById('page-container').scrollTop = 0`);
            await app.settle(600);
            const firstPage = await captureBetween(
                app,
                `document.querySelector('.book-content-header')`,
                `(() => {
                    const first = document.querySelector('.book-page-label').closest('[data-paragraph-index]');
                    const next = Number(first.dataset.paragraphIndex) + 1;
                    return document.querySelector('[data-paragraph-index="' + next + '"]') ?? first;
                })()`,
            );
            const pageTurn = await captureParagraphOf(
                app,
                `document.querySelector('.book-page-break')`,
            );
            await openStone(ctx, content.stoneChapter);
            const stoneHeader = await captureBetween(
                app,
                `document.querySelector('.book-content-header')`,
                `document.querySelector('.book-content-header')`,
            );
            const citation = await captureParagraphOf(
                app,
                `document.querySelector('.book-citation[data-footnote]')`,
            );
            const references = await captureBetween(
                app,
                `document.querySelector('.book-references')`,
                `document.querySelectorAll('.book-references__entry')[4] ?? document.querySelector('.book-references')`,
            );
            return { images: [firstPage, pageTurn, stoneHeader, citation, references] };
        },
    },
    {
        name: 'books-page-picker',
        cleanup: (ctx) => closeModals(ctx.app),
        async run(ctx) {
            const { app } = ctx;
            await openTab(app, await bookTabTitle(ctx));
            await app.evaluate(`(() => {
                const scroller = document.getElementById('page-container');
                const turn = document.querySelectorAll('.book-page-break')[5];
                scroller.scrollTop += turn.getBoundingClientRect().top - scroller.getBoundingClientRect().top - 24;
            })()`);
            await app.settle(600);
            await app.click(`document.querySelector('.book-page-button')`, 'the page button');
            await waitForModal(app, 'the page picker');
            const tabs = await app.boxOf(`document.querySelector('.chrome-tabs')`, 'the tabs');
            const picker = await app.boxOf(OPEN_MODAL, 'the page picker');
            const bottom = picker.y + picker.height + 32;
            return { x: tabs.x, y: tabs.y, width: tabs.width, height: bottom - tabs.y };
        },
    },
];

/** Leaves the right column on the sermon list, as the other screenshots expect. */
async function showSermonList(ctx: ShotContext): Promise<void> {
    await ctx.app.moveMouseAway();
    if (await ctx.app.exists(`document.querySelector('.book-chapters__header button')`)) {
        await ctx.app.click(
            `document.querySelector('.book-chapters__header button')`,
            'back to the books',
        );
    }
    await openSidebarTab(ctx.app, 0);
}

/** Captures, across the text column, from the top of `first` to the bottom of `last`. */
async function captureBetween(app: DocsApp, first: string, last: string): Promise<Buffer> {
    await app.evaluate(`(${first}).scrollIntoView({ block: 'start' })`);
    await app.evaluate(`document.getElementById('page-container').scrollTop -= 4`);
    await app.settle(500);
    const body = await app.boxOf(`document.getElementById('page-container')`, 'the text');
    const top = await app.boxOf(first, 'the first part');
    const bottom = await app.boxOf(last, 'the last part');
    const y = Math.max(body.y, top.y - 2);
    const end = Math.min(body.y + body.height, bottom.y + bottom.height + 2);
    return app.screenshot({ x: body.x, y, width: body.width - 12, height: end - y });
}

function captureParagraphOf(app: DocsApp, element: string): Promise<Buffer> {
    const paragraph = `(${element}).closest('[data-paragraph-index]')`;
    return captureBetween(app, paragraph, paragraph);
}

async function openStone(ctx: ShotContext, chapter: number): Promise<void> {
    const { app } = ctx;
    await showReading(app);
    await openSidebarTab(app, 2);
    if (await app.exists(`document.querySelector('.book-chapters__header button')`)) {
        await app.click(
            `document.querySelector('.book-chapters__header button')`,
            'back to the books',
        );
    }
    await app.click(`document.querySelector('[data-book-id="2"]')`, 'the Building Stones');
    await app.waitFor(`document.querySelectorAll('.book-chapter-row').length > 5`, 'the stones');
    await app.evaluate(
        `document.querySelector('.book-chapter-row[data-chapter="${chapter}"]').scrollIntoView({ block: 'center' })`,
    );
    await app.click(
        `document.querySelector('.book-chapter-row[data-chapter="${chapter}"]')`,
        'the stone',
    );
    await app.waitFor(
        `document.querySelector('.book-citation[data-footnote]')`,
        'the stone citations',
    );
    await app.evaluate(`document.getElementById('page-container').scrollTop = 0`);
    await app.settle(800);
}
