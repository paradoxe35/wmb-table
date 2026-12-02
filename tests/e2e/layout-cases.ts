import { renameSync } from 'node:fs';
import { join } from 'node:path';
import { buildSimplePdf } from '../../scripts/docs-screenshots/simple-pdf';
import type { CaseContext, E2eCase } from './case-runner';
import { waitFor } from './forward-compat-cases';

const SIDEBAR_TABS = `[...document.querySelectorAll('.panel__group .tab')]`;
const SIDER_TRIGGER = `document.querySelector('.ant-layout-sider-trigger')`;
const SHORT_WINDOW = { width: 1280, height: 560 } as const;
const PANEL_NAMES = ['Prédications', 'Bible', 'Livres'];

/** Whether a control is inside the window and is what a click on its centre would hit. */
const READ_SHELL = `(() => {
    const reachable = (element) => {
        if (!element) return { found: false };
        const box = element.getBoundingClientRect();
        const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
        return {
            found: true,
            box: [box.left, box.top, box.right, box.bottom].map(Math.round),
            inside: box.top >= 0 && box.bottom <= innerHeight && box.width > 0,
            hit: element.contains(hit),
        };
    };
    const shell = document.querySelector('.ant-app');
    return {
        settings: reachable(document.querySelector('[data-menu-id$="-settings"]')),
        trigger: reachable(${SIDER_TRIGGER}),
        collapsed: document.querySelector('.ant-layout-sider').classList.contains('ant-layout-sider-collapsed'),
        shellHeight: Math.round(shell.getBoundingClientRect().height),
        pageScrollHeight: document.getElementById('root').scrollHeight,
        windowHeight: innerHeight,
    };
})()`;

/** Elements of the right sidebar that stick out of it sideways, and scroll areas that scroll sideways. */
const READ_SIDEBAR = `(() => {
    const sidebar = document.querySelector('.panel__group').closest('.layout__sidebar');
    const box = sidebar.getBoundingClientRect();
    const name = (element) => element.tagName.toLowerCase() + '.' + String(element.className).split(' ')[0];
    const elements = [...sidebar.querySelectorAll('*')].filter((element) => element.getBoundingClientRect().width > 0);
    const notice = sidebar.querySelector('.book-pack-notice');
    const inset = (element) => (element ? Math.round(element.getBoundingClientRect().left - box.left) : null);
    const itemLeft = inset(sidebar.querySelector('.sidebar-item'));
    const list = sidebar.querySelector('.container-y, [data-testid="virtuoso-scroller"]');
    const noticeBox = notice?.getBoundingClientRect();
    const button = notice?.querySelector('button')?.getBoundingClientRect();
    return {
        outside: elements
            .filter((element) => {
                const rect = element.getBoundingClientRect();
                return rect.left < box.left - 0.5 || rect.right > box.right + 0.5;
            })
            .map(name)
            .slice(0, 5),
        sideways: elements
            .filter((element) => element.scrollWidth > element.clientWidth + 1 && ['auto', 'scroll'].includes(getComputedStyle(element).overflowX))
            .map(name)
            .slice(0, 5),
        listBottomGap: list ? Math.round(box.bottom - list.getBoundingClientRect().bottom) : null,
        itemLeft,
        controlLeft: inset(sidebar.querySelector('.ant-input-search, .ant-select, .book-pack-notice')),
        notice: noticeBox && {
            left: Math.round(noticeBox.left - box.left),
            right: Math.round(box.right - noticeBox.right),
            buttonInside: !button || (button.left >= noticeBox.left && button.right <= noticeBox.right - 8),
        },
    };
})()`;

interface Reachable {
    found: boolean;
    inside?: boolean;
    hit?: boolean;
}

interface ShellFacts {
    settings: Reachable;
    trigger: Reachable;
    collapsed: boolean;
    shellHeight: number;
    pageScrollHeight: number;
    windowHeight: number;
}

interface SidebarFacts {
    outside: string[];
    sideways: string[];
    listBottomGap: number | null;
    itemLeft: number | null;
    controlLeft: number | null;
    notice?: { left: number; right: number; buttonInside: boolean };
}

async function setFontSize(ctx: CaseContext, option: string): Promise<void> {
    await ctx.page.evaluate(`(() => {
        const stored = JSON.parse(localStorage.getItem('wmb-theme') ?? '{"state":{}}');
        stored.state.fontSizeOption = ${JSON.stringify(option)};
        localStorage.setItem('wmb-theme', JSON.stringify(stored));
    })()`);
    await ctx.page.reload();
}

/** The panel mounts afresh each time its tab is chosen, as when a user switches to it. */
async function showPanel(ctx: CaseContext, index: number): Promise<void> {
    const other = index === 0 ? 1 : 0;
    await ctx.page.clickElement(`${SIDEBAR_TABS}[${other}]`, `the ${PANEL_NAMES[other]} tab`);
    await ctx.page.clickElement(`${SIDEBAR_TABS}[${index}]`, `the ${PANEL_NAMES[index]} tab`);
    if (index === 2) {
        await waitFor(ctx, `document.querySelector('.book-pack-notice--download')`, 'the notice');
    }
    await ctx.page.evaluate(`new Promise((resolve) => setTimeout(resolve, 600))`);
}

function checkShell(ctx: CaseContext, shell: ShellFacts, when: string): void {
    ctx.check(
        `the whole app fits the window ${when}`,
        shell.shellHeight <= shell.windowHeight && shell.pageScrollHeight <= shell.windowHeight,
        shell,
    );
    ctx.check(
        `Settings is in the window and clickable ${when}`,
        shell.settings.found && !!shell.settings.inside && !!shell.settings.hit,
        shell.settings,
    );
    ctx.check(
        `the collapse button is in the window and clickable ${when}`,
        shell.trigger.found && !!shell.trigger.inside && !!shell.trigger.hit,
        shell.trigger,
    );
}

function checkSidebar(ctx: CaseContext, sidebar: SidebarFacts, panel: string, when: string) {
    ctx.check(
        `nothing in the ${panel} panel sticks out or scrolls sideways ${when}`,
        sidebar.outside.length === 0 && sidebar.sideways.length === 0,
        sidebar,
    );
    ctx.check(
        `the ${panel} list ends at the bottom of the sidebar ${when}`,
        sidebar.listBottomGap !== null && Math.abs(sidebar.listBottomGap) <= 1,
        sidebar.listBottomGap,
    );
    ctx.check(
        `the ${panel} search box, picker or notice lines up with the list below it ${when}`,
        sidebar.itemLeft !== null && sidebar.controlLeft === sidebar.itemLeft,
        sidebar,
    );
}

function checkNotice(ctx: CaseContext, sidebar: SidebarFacts, when: string) {
    const notice = sidebar.notice;
    ctx.check(
        `the book text notice lines up with the books and has equal side margins ${when}`,
        !!notice &&
            notice.left === sidebar.itemLeft &&
            Math.abs(notice.left - notice.right) <= 1 &&
            notice.right > 0,
        notice,
    );
    ctx.check(`the Download button sits inside the notice ${when}`, !!notice?.buttonInside, notice);
}

const shellLayout: E2eCase = {
    name: 'shell-layout',
    description:
        'Settings and the collapse button stay in a short window whatever the right sidebar shows; the sidebar panels never stick out',
    async run(ctx) {
        const packDir = join(ctx.appDataDir, 'books', 'en');
        const hiddenDir = join(ctx.appDataDir, 'books', '.e2e-hidden-en');
        renameSync(packDir, hiddenDir);
        try {
            for (const font of ['default', 'x-large']) {
                await setFontSize(ctx, font);
                await ctx.page.setViewport(SHORT_WINDOW.width, SHORT_WINDOW.height);
                for (const expanded of [false, true]) {
                    const collapsed = await ctx.page.evaluate<boolean>(`(${READ_SHELL}).collapsed`);
                    if (collapsed === expanded) {
                        await ctx.page.clickElement(SIDER_TRIGGER, 'the collapse button');
                    }
                    const nav = expanded ? 'expanded' : 'collapsed';
                    for (let index = 0; index < PANEL_NAMES.length; index++) {
                        await showPanel(ctx, index);
                        const when = `(${PANEL_NAMES[index]}, ${nav} menu, ${font} text, ${SHORT_WINDOW.height}px high)`;
                        checkShell(ctx, await ctx.page.evaluate<ShellFacts>(READ_SHELL), when);
                        const sidebar = await ctx.page.evaluate<SidebarFacts>(READ_SIDEBAR);
                        checkSidebar(ctx, sidebar, PANEL_NAMES[index], when);
                        if (index === 2) checkNotice(ctx, sidebar, when);
                    }
                    await ctx.shot(`${font}-${nav}-books`);
                }
                await ctx.page.resetViewport();
            }
        } finally {
            renameSync(hiddenDir, packDir);
            await ctx.page.resetViewport();
            await setFontSize(ctx, 'default');
            await ctx.page.clickElement(`${SIDEBAR_TABS}[0]`, 'the Prédications tab');
        }
    },
};

const NARROW_WINDOWS = [
    { width: 820, height: 720, expanded: false },
    { width: 933, height: 640, expanded: true },
] as const;
const DOCUMENT_KINDS = ['sermon', 'bible', 'book', 'custom'];

/** Header buttons that stick out of the header, and how far the header scrolls sideways. */
const READ_HEADER = `(() => {
    const header = document.querySelector('.mock-browser-content .sermon-header');
    if (!header) return null;
    const box = header.getBoundingClientRect();
    return {
        width: Math.round(box.width),
        sideways: header.scrollWidth - header.clientWidth,
        cut: [...header.querySelectorAll('button')]
            .filter((button) => {
                const rect = button.getBoundingClientRect();
                return rect.width > 0 && (rect.left < box.left - 0.5 || rect.right > box.right + 0.5);
            })
            .map((button) => button.getAttribute('aria-label')),
        reachable: ['Rechercher', 'Mode lecture'].every((label) => {
            const button = header.querySelector('button[aria-label="' + label + '"]');
            const rect = button?.getBoundingClientRect();
            return !!rect && rect.right <= box.right + 0.5;
        }),
    };
})()`;

interface HeaderFacts {
    width: number;
    sideways: number;
    cut: string[];
    reachable: boolean;
}

/** One open tab of each document type, the way the app keeps tabs between sessions. */
async function openOneOfEachDocument(ctx: CaseContext): Promise<void> {
    const pdf = buildSimplePdf(['Une note de culte.', 'Deuxième ligne.']).toString('base64');
    await ctx.page.evaluate(`(async () => {
        const lang = await window.api.app.getContentLanguage();
        const [sermon] = await window.api.documents.getSermonList(lang);
        const custom = await window.api.app.createCustomDocument('Notes de culte', {
            fileName: 'notes.pdf',
            mimeType: 'application/pdf',
            bytes: Uint8Array.from(atob(${JSON.stringify(pdf)}), (c) => c.charCodeAt(0)),
        }, lang);
        const version = (await window.api.bible.getActiveVersion()).abbreviation;
        const [chapter] = await window.api.books.getChapters(1, 'en');
        await window.api.documents.saveTabs(lang, [
            { type: 'sermon', title: sermon.title, documentId: sermon.sermonId, translationId: sermon.translationId, languageCode: lang, active: true },
            { type: 'bible', title: 'Genesis 1', documentId: '01O:1', bibleBook: '01O', bibleChapter: '1', bibleVersionAbbreviation: version, active: false },
            { type: 'book', title: chapter.title, documentId: '1:' + chapter.chapter, bookId: 1, bookChapter: chapter.chapter, bookLanguageCode: 'en', active: false },
            { type: 'custom', title: 'Notes de culte', documentId: custom.id, active: false },
        ]);
    })()`);
    await ctx.page.reload();
}

async function showDocument(ctx: CaseContext, index: number): Promise<void> {
    await ctx.page.clickElement(
        `document.querySelector('.app-header [data-menu-id$="-document"]')`,
        'the reading view',
    );
    await waitFor(ctx, `document.querySelectorAll('.chrome-tab').length === 4`, 'four tabs');
    await ctx.page.evaluate(`document.querySelectorAll('.chrome-tab')[${index}].click()`);
    await waitFor(
        ctx,
        `document.querySelector('.mock-browser-content .sermon-header [aria-label="Mode lecture"]')`,
        `the ${DOCUMENT_KINDS[index]} header`,
    );
    await ctx.page.evaluate(`new Promise((resolve) => setTimeout(resolve, 400))`);
}

async function setMenuExpanded(ctx: CaseContext, expanded: boolean): Promise<void> {
    const collapsed = await ctx.page.evaluate<boolean>(`(${READ_SHELL}).collapsed`);
    if (collapsed === expanded) await ctx.page.clickElement(SIDER_TRIGGER, 'the collapse button');
}

const documentHeaders: E2eCase = {
    name: 'document-headers',
    description:
        'Sermon, Bible, book and imported document headers keep every control inside a narrow view',
    async run(ctx) {
        await openOneOfEachDocument(ctx);
        try {
            for (const font of ['default', 'x-large']) {
                await setFontSize(ctx, font);
                for (const { width, height, expanded } of NARROW_WINDOWS) {
                    await ctx.page.setViewport(width, height);
                    await setMenuExpanded(ctx, expanded);
                    for (let index = 0; index < DOCUMENT_KINDS.length; index++) {
                        await showDocument(ctx, index);
                        const header = await ctx.page.evaluate<HeaderFacts | null>(READ_HEADER);
                        ctx.check(
                            `the ${DOCUMENT_KINDS[index]} header shows every control, Search and Reading mode included (${width}px window, ${font} text)`,
                            !!header &&
                                header.cut.length === 0 &&
                                header.sideways <= 0 &&
                                header.reachable,
                            header,
                        );
                        if (index === 2) await ctx.shot(`${font}-${width}-book`);
                    }
                }
                await ctx.page.resetViewport();
            }
        } finally {
            await ctx.page.resetViewport();
            await setFontSize(ctx, 'default');
        }
    },
};

export const layoutCases: E2eCase[] = [shellLayout, documentHeaders];
