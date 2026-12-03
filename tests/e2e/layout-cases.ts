import { renameSync } from 'node:fs';
import { join } from 'node:path';
import { buildSimplePdf } from '../../scripts/docs-screenshots/simple-pdf';
import type { CaseContext, E2eCase } from './case-runner';
import { waitFor } from './forward-compat-cases';

const SIDEBAR_TABS = `[...document.querySelectorAll('.panel__group .tab')]`;
const SIDER_TRIGGER = `document.querySelector('.ant-layout-sider-trigger')`;
const SHORT_WINDOW = { width: 1280, height: 560 } as const;
const PANEL_NAMES = ['Prédications', 'Bible', 'Livres'];
const SERMON_FILTER_CARD_PADDING = 24;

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
    const insetRight = (element) => (element ? Math.round(box.right - element.getBoundingClientRect().right) : null);
    const item = sidebar.querySelector('.sidebar-item');
    const control = sidebar.querySelector('.ant-input-search, .ant-select, .book-pack-notice');
    const itemLeft = inset(item);
    const list = sidebar.querySelector('.container-y, [data-testid="virtuoso-scroller"]');
    const listFrame = list?.closest('.document-list');
    const noticeBox = notice?.getBoundingClientRect();
    const badgeOnFirstLine = (element) => {
        const title = element.querySelector('.book-pack-notice__title');
        const badge = title.querySelector('.book-language-badge');
        if (!badge) return null;
        return badge.getBoundingClientRect().top - title.getBoundingClientRect().top < parseFloat(getComputedStyle(title).lineHeight);
    };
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
        controlLeft: inset(control),
        listPaddingRight: listFrame ? getComputedStyle(listFrame).paddingRight : null,
        listGutter: list ? getComputedStyle(list).scrollbarGutter : null,
        notice: noticeBox && {
            left: Math.round(noticeBox.left - box.left),
            right: Math.round(box.right - noticeBox.right),
            buttonInside: !button || (button.left >= noticeBox.left && button.right <= noticeBox.right - 8),
            badgeOnFirstLine: badgeOnFirstLine(notice),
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
    listPaddingRight: string | null;
    listGutter: string | null;
    notice?: {
        left: number;
        right: number;
        buttonInside: boolean;
        badgeOnFirstLine: boolean | null;
    };
}

const FONT_SIZES = {
    default: { label: 'Normal', pixels: 16 },
    'x-large': { label: 'Très grand', pixels: 20 },
} as const;

/** Chosen in Settings as a user does (a value written to storage could be overwritten by the page), then back to the chat where every case starts. */
async function setFontSize(ctx: CaseContext, option: keyof typeof FONT_SIZES): Promise<void> {
    const { label, pixels } = FONT_SIZES[option];
    await showOption(ctx, 'settings');
    await ctx.page.clickElement(
        `document.querySelector('.settings-page .ant-tabs-tab')`,
        'the General settings tab',
    );
    const choice = `[...document.querySelectorAll('.settings-page .ant-segmented-item')].find((item) => item.textContent.trim() === ${JSON.stringify(label)})`;
    await waitFor(ctx, choice, `the ${label} text size`);
    await ctx.page.clickElement(choice, `the ${label} text size`);
    await waitFor(
        ctx,
        `getComputedStyle(document.querySelector('.ant-app')).fontSize === '${pixels}px'`,
        `the ${label} text size to apply`,
    );
    await showOption(ctx, 'ai-chat');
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
    if (panel === PANEL_NAMES[0]) {
        ctx.check(
            `the ${panel} search, years and A-Z card keeps its 24px padding ${when}`,
            sidebar.controlLeft === SERMON_FILTER_CARD_PADDING && sidebar.itemLeft === 10,
            sidebar,
        );
    } else {
        ctx.check(
            `the ${panel} picker or notice lines up with the list below it ${when}`,
            sidebar.itemLeft !== null && sidebar.controlLeft === sidebar.itemLeft,
            sidebar,
        );
    }
    ctx.check(
        `the ${panel} list keeps its 4px right padding, with no lane kept for the scrollbar ${when}`,
        sidebar.listPaddingRight === '4px' && sidebar.listGutter === 'auto',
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
    ctx.check(
        `the language badge stays on the first line of the notice title ${when}`,
        notice?.badgeOnFirstLine === true,
        notice,
    );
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
            for (const font of ['default', 'x-large'] as const) {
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
            await setMenuExpanded(ctx, false);
        }
    },
};

const MENU_WINDOW_HEIGHTS = [380, 400, 720];
const TALL_MENU_WINDOW = 720;

/** Where the menu icons sit, whether the main menu scrolls to its last item, and its edge fades. */
const READ_MENU = `(async () => {
    const main = document.querySelector('.sidebar-menu__main');
    const nextFrame = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const fades = () => {
        const style = getComputedStyle(main);
        return [style.getPropertyValue('--menu-fade-top'), style.getPropertyValue('--menu-fade-bottom')].map(parseFloat);
    };
    const iconLefts = (selector) =>
        [...document.querySelectorAll(selector + ' .ant-menu-item .anticon')].map((icon) => Math.round(icon.getBoundingClientRect().left * 2) / 2);
    const items = main.querySelectorAll('.ant-menu-item');
    const last = items[items.length - 1];
    const icons = () => [...main.querySelectorAll('.ant-menu-item .anticon')].map((icon) => icon.getBoundingClientRect());
    const iconInBand = (top, bottom) => icons().some((icon) => icon.bottom > top + 1 && icon.top < bottom - 1);
    main.scrollTop = 0;
    await nextFrame();
    const fadesAtTop = fades();
    const box = main.getBoundingClientRect();
    const cueAtTop = iconInBand(box.bottom - fadesAtTop[1], box.bottom);
    main.scrollTop = main.scrollHeight;
    await nextFrame();
    const fadesAtEnd = fades();
    const cueAtEnd = iconInBand(box.top, box.top + fadesAtEnd[0]);
    const lastBox = last.getBoundingClientRect();
    const mainBox = main.getBoundingClientRect();
    const lastReachable = lastBox.top >= mainBox.top - 0.5 && lastBox.bottom <= mainBox.bottom + 0.5;
    const scrolls = main.scrollHeight > main.clientHeight;
    main.scrollTop = 0;
    return {
        main: iconLefts('.sidebar-menu__main'),
        footer: iconLefts('.sidebar-menu__footer'),
        scrolls,
        lastReachable,
        fadesAtTop,
        fadesAtEnd,
        cueAtTop,
        cueAtEnd,
    };
})()`;

interface MenuFacts {
    main: number[];
    footer: number[];
    scrolls: boolean;
    lastReachable: boolean;
    fadesAtTop: [number, number];
    fadesAtEnd: [number, number];
    /** Part of an icon shows in the fade, a hint that more items follow. */
    cueAtTop: boolean;
    cueAtEnd: boolean;
}

const menuAlignment: E2eCase = {
    name: 'menu-alignment',
    description:
        'The left menu icons stay lined up with Settings whether or not the menu has to scroll in a short window',
    async run(ctx) {
        try {
            for (const font of ['default', 'x-large'] as const) {
                await setFontSize(ctx, font);
                for (const height of MENU_WINDOW_HEIGHTS) {
                    await ctx.page.setViewport(933, height);
                    for (const expanded of [false, true]) {
                        await setMenuExpanded(ctx, expanded);
                        await ctx.page.evaluate(
                            `new Promise((resolve) => setTimeout(resolve, 400))`,
                        );
                        const menu = await ctx.page.evaluate<MenuFacts>(READ_MENU);
                        const nav = expanded ? 'expanded' : 'collapsed';
                        const when = `(${nav} menu, ${font} text, ${height}px high)`;
                        const lefts = new Set([...menu.main, ...menu.footer]);
                        ctx.check(
                            `every menu icon lines up with the Settings icon ${when}`,
                            menu.main.length > 0 && menu.footer.length > 0 && lefts.size === 1,
                            menu,
                        );
                        ctx.check(
                            `the last menu item can be scrolled into view ${when}`,
                            menu.lastReachable,
                            menu,
                        );
                        const [topAtTop, bottomAtTop] = menu.fadesAtTop;
                        const [topAtEnd, bottomAtEnd] = menu.fadesAtEnd;
                        if (height !== TALL_MENU_WINDOW) {
                            ctx.check(
                                `the menu scrolls in a short window ${when}`,
                                menu.scrolls,
                                menu,
                            );
                            ctx.check(
                                `the menu fades only at the edge with more items to scroll to ${when}`,
                                topAtTop === 0 &&
                                    bottomAtTop > 0 &&
                                    topAtEnd > 0 &&
                                    bottomAtEnd === 0,
                                menu,
                            );
                            ctx.check(
                                `part of a menu icon shows in the fade at either end ${when}`,
                                menu.cueAtTop && menu.cueAtEnd,
                                menu,
                            );
                            await ctx.shot(`${font}-${nav}-${height}`);
                        } else {
                            ctx.check(
                                `the menu does not fade when every item fits ${when}`,
                                [topAtTop, bottomAtTop, topAtEnd, bottomAtEnd].every(
                                    (fade) => fade === 0,
                                ),
                                menu,
                            );
                        }
                    }
                }
            }
        } finally {
            await ctx.page.resetViewport();
            await setFontSize(ctx, 'default');
            await setMenuExpanded(ctx, false);
        }
    },
};

const HEADER_WINDOWS = [
    { width: 600, height: 720, expanded: false },
    { width: 700, height: 720, expanded: false },
    { width: 820, height: 720, expanded: false },
    { width: 933, height: 640, expanded: true },
    { width: 1000, height: 520, expanded: false },
    { width: 1280, height: 720, expanded: false },
] as const;
/** From this window width every header has room for main's one-row layout. */
const ONE_ROW_WINDOW = 1000;
/** Header and right-side heights of main's one-row header, measured on main. */
const MAIN_HEADER_HEIGHTS = {
    default: { header: 49, side: 36 },
    'x-large': { header: 55, side: 42 },
} as const;
const DOCUMENT_KINDS = ['sermon', 'bible', 'book', 'custom'];
const MAX_EMPTY_BAND = 8;

/** Header buttons that stick out, empty bands between rows, and button groups split over rows. */
const READ_HEADER = `(() => {
    const header = document.querySelector('.mock-browser-content .sermon-header');
    if (!header) return null;
    const box = header.getBoundingClientRect();
    const shown = (element) => {
        const rect = element.getBoundingClientRect();
        const style = getComputedStyle(element);
        return rect.width > 0 && rect.height > 0 && style.visibility !== 'hidden' && style.opacity !== '0';
    };
    const pageLines = (button) => {
        if (!button) return null;
        const range = document.createRange();
        const walker = document.createTreeWalker(button, NodeFilter.SHOW_TEXT);
        const tops = new Set();
        while (walker.nextNode()) {
            range.selectNodeContents(walker.currentNode);
            for (const rect of range.getClientRects()) if (rect.width > 0) tops.add(Math.round(rect.top));
        }
        return tops.size;
    };
    const hasText = (element) => [...element.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && node.textContent.trim());
    const content = [...header.querySelectorAll('*')]
        .filter((element) => element.matches('button, .ant-segmented, .bible-chapter-nav') || hasText(element))
        .filter(shown)
        .map((element) => element.getBoundingClientRect())
        .sort((a, b) => a.top - b.top);
    const rows = [];
    for (const rect of content) {
        const last = rows[rows.length - 1];
        if (last && rect.top < last.bottom) last.bottom = Math.max(last.bottom, rect.bottom);
        else rows.push({ top: rect.top, bottom: rect.bottom });
    }
    const edges = [box.top, ...rows.flatMap((row) => [row.top, row.bottom]), box.bottom];
    const gaps = [];
    for (let i = 0; i < edges.length; i += 2) gaps.push(Math.round(edges[i + 1] - edges[i]));
    const rowsOf = (group) => {
        const boxes = [...group.querySelectorAll('button')].filter(shown).map((button) => button.getBoundingClientRect());
        return boxes.some((a) => boxes.some((b) => b.top >= a.bottom)) ? 2 : 1;
    };
    const style = getComputedStyle(header);
    const room = header.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    const naturalWidth = (group) => {
        const items = [...group.children].filter(shown).map((item) => item.getBoundingClientRect().width);
        return items.reduce((sum, width) => sum + width, 0) + parseFloat(getComputedStyle(group).columnGap) * (items.length - 1);
    };
    const groups = [...header.querySelectorAll('.sermon-header__group')];
    const overfull = groups.filter((group) => naturalWidth(group) > room + 0.5);
    return {
        compact: style.display === 'flex',
        width: Math.round(box.width),
        height: Math.round(box.height),
        sideHeight: Math.round(header.querySelector('.sermon-header__side--right').getBoundingClientRect().height),
        rows: rows.length,
        largestGap: Math.max(...gaps),
        sideways: header.scrollWidth - header.clientWidth,
        splitGroups: groups.filter((group) => !overfull.includes(group) && rowsOf(group) > 1).length,
        overfullGroups: overfull.length,
        pageLines: pageLines(header.querySelector('.book-page-button')),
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

const SCROLL_DOCUMENT_TO_END = `(() => {
    const scroller = [...document.querySelectorAll('.mock-browser-content *')].find(
        (element) => element.scrollHeight > element.clientHeight + 50 && ['auto', 'scroll'].includes(getComputedStyle(element).overflowY),
    );
    if (scroller) scroller.scrollTop = scroller.scrollHeight;
})()`;

interface HeaderFacts {
    /** The narrow layout, its groups of controls on centred rows. */
    compact: boolean;
    width: number;
    height: number;
    sideHeight: number;
    rows: number;
    largestGap: number;
    sideways: number;
    splitGroups: number;
    /** Groups wider than the header itself: only these may wrap inside. */
    overfullGroups: number;
    pageLines: number | null;
    cut: string[];
    reachable: boolean;
}

interface OpenedDocuments {
    languageCode: string;
    customDocumentId: string;
    previousTabs: unknown[];
}

/** One of the longest Bible titles the app builds: "Cantique des Cantiques 8 (LSG)". */
const LONG_BIBLE = { book: '22O', chapter: '8', version: 'LSG' } as const;

/**
 * One open tab of each document type, the way the app keeps tabs between sessions: the sermon with
 * the most translations, and a long Bible title with its version.
 */
async function openOneOfEachDocument(
    ctx: CaseContext,
    bookChapter: 'first' | 'last' = 'first',
): Promise<OpenedDocuments> {
    const pdf = buildSimplePdf(['Une note de culte.', 'Deuxième ligne.']).toString('base64');
    const opened = await ctx.page.evaluate<OpenedDocuments>(`(async () => {
        const lang = await window.api.app.getContentLanguage();
        const previousTabs = await window.api.documents.getTabs(lang);
        const translations = (item) => (item.availableTranslations ?? []).length;
        const [sermon] = (await window.api.documents.getTitles(lang)).sort((a, b) => translations(b) - translations(a));
        const title = 'Notes de culte ' + Date.now();
        const custom = await window.api.app.createCustomDocument(title, {
            fileName: 'notes.pdf',
            mimeType: 'application/pdf',
            bytes: Uint8Array.from(atob(${JSON.stringify(pdf)}), (c) => c.charCodeAt(0)),
        }, lang);
        const [verse] = await window.api.bible.getBooks({ book: ${JSON.stringify(LONG_BIBLE.book)}, chapter: ${JSON.stringify(LONG_BIBLE.chapter)}, bibleVersionAbbreviation: ${JSON.stringify(LONG_BIBLE.version)} });
        const bibleTitle = verse.bookName + ' ' + ${JSON.stringify(LONG_BIBLE.chapter)} + ' (' + ${JSON.stringify(LONG_BIBLE.version)} + ')';
        const chapters = await window.api.books.getChapters(1, 'en');
        const chapter = chapters[${bookChapter === 'first' ? '0' : 'chapters.length - 1'}];
        await window.api.documents.saveTabs(lang, [
            { type: 'sermon', title: sermon.title, documentId: sermon.sermonId, translationId: sermon.translationId, languageCode: lang, active: true },
            { type: 'bible', title: bibleTitle, documentId: ${JSON.stringify(`${LONG_BIBLE.book}:${LONG_BIBLE.chapter}`)}, bibleBook: ${JSON.stringify(LONG_BIBLE.book)}, bibleChapter: ${JSON.stringify(LONG_BIBLE.chapter)}, bibleVersionAbbreviation: ${JSON.stringify(LONG_BIBLE.version)}, active: false },
            { type: 'book', title: chapter.title, documentId: '1:' + chapter.chapter, bookId: 1, bookChapter: chapter.chapter, bookLanguageCode: 'en', active: false },
            { type: 'custom', title, documentId: custom.id, active: false },
        ]);
        return { languageCode: lang, customDocumentId: custom.id, previousTabs };
    })()`);
    await ctx.page.reload();
    return opened;
}

/** Waits out the app's delayed tab save first, so it cannot overwrite the restored tabs. */
async function closeDocuments(ctx: CaseContext, opened: OpenedDocuments): Promise<void> {
    await ctx.page.evaluate(`new Promise((resolve) => setTimeout(resolve, 800))`);
    await ctx.page.evaluate(`(async () => {
        await window.api.app.deleteCustomDocument(${JSON.stringify(opened.customDocumentId)});
        await window.api.documents.saveTabs(${JSON.stringify(opened.languageCode)}, ${JSON.stringify(opened.previousTabs)});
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

function checkHeader(
    ctx: CaseContext,
    header: HeaderFacts | null,
    when: string,
    hasPageNumber: boolean,
    font: keyof typeof MAIN_HEADER_HEIGHTS,
): void {
    ctx.check(
        `the header shows every control, Search and Reading mode included ${when}`,
        !!header && header.cut.length === 0 && header.sideways <= 0 && header.reachable,
        header,
    );
    if (header?.compact) {
        ctx.check(
            `the narrow header has no empty band and keeps each group of buttons on one row ${when}`,
            header.largestGap <= MAX_EMPTY_BAND && header.splitGroups === 0,
            header,
        );
    } else {
        const main = MAIN_HEADER_HEIGHTS[font];
        ctx.check(
            `the one-row header is as tall as on main ${when}`,
            !!header &&
                header.rows === 1 &&
                header.height === main.header &&
                header.sideHeight === main.side,
            header,
        );
    }
    if (hasPageNumber) {
        ctx.check(
            `the book page number stays on one line ${when}`,
            header?.pageLines === 1,
            header,
        );
    }
}

const SWEEP = { widest: 1440, narrowest: 600, step: 8, height: 720 } as const;

/** From the widest window down to the narrowest, no header control is cut and nothing scrolls sideways. */
async function sweepHeaderWidths(ctx: CaseContext, font: string): Promise<void> {
    await setMenuExpanded(ctx, false);
    for (let index = 0; index < DOCUMENT_KINDS.length; index++) {
        await ctx.page.setViewport(SWEEP.widest, SWEEP.height);
        await showDocument(ctx, index);
        const bad: { window: number; header: HeaderFacts | null }[] = [];
        for (let width = SWEEP.widest; width >= SWEEP.narrowest; width -= SWEEP.step) {
            await ctx.page.setViewport(width, SWEEP.height);
            const header = await ctx.page.evaluate<HeaderFacts | null>(READ_HEADER);
            if (!header || header.cut.length > 0 || header.sideways > 0 || !header.reachable) {
                bad.push({ window: width, header });
            }
        }
        ctx.check(
            `no header control is cut and the header never scrolls sideways, ${SWEEP.widest}px down to ${SWEEP.narrowest}px windows (${DOCUMENT_KINDS[index]}, ${font} text)`,
            bad.length === 0,
            bad.slice(0, 3),
        );
    }
}

const documentHeaders: E2eCase = {
    name: 'document-headers',
    description:
        "Sermon, Bible, book and imported document headers keep main's one-row look where it fits, and every control in reach when narrow",
    async run(ctx) {
        const opened = await openOneOfEachDocument(ctx);
        try {
            for (const font of ['default', 'x-large'] as const) {
                await setFontSize(ctx, font);
                for (const { width, height, expanded } of HEADER_WINDOWS) {
                    await ctx.page.setViewport(width, height);
                    await setMenuExpanded(ctx, expanded);
                    for (let index = 0; index < DOCUMENT_KINDS.length; index++) {
                        await showDocument(ctx, index);
                        const kind = DOCUMENT_KINDS[index];
                        const when = `(${kind}, ${width}px window, ${font} text)`;
                        const atTop = await ctx.page.evaluate<HeaderFacts | null>(READ_HEADER);
                        checkHeader(ctx, atTop, when, kind === 'book', font);
                        if (width >= ONE_ROW_WINDOW) {
                            ctx.check(
                                `the header keeps main's one-row layout where it fits ${when}`,
                                atTop?.compact === false,
                                atTop,
                            );
                        }
                        await ctx.page.evaluate(SCROLL_DOCUMENT_TO_END);
                        await ctx.page.evaluate(
                            `new Promise((resolve) => setTimeout(resolve, 400))`,
                        );
                        const scrolled = await ctx.page.evaluate<HeaderFacts | null>(READ_HEADER);
                        checkHeader(ctx, scrolled, `${when}, scrolled`, kind === 'book', font);
                        if (atTop?.overfullGroups === 0 && scrolled?.overfullGroups === 0) {
                            ctx.check(
                                `the header keeps its height when the title appears on scroll ${when}`,
                                atTop.height === scrolled.height,
                                { atTop: atTop.height, scrolled: scrolled.height },
                            );
                        }
                        await ctx.shot(`${font}-${width}-${kind}`);
                    }
                }
                await sweepHeaderWidths(ctx, font);
                await ctx.page.resetViewport();
            }
        } finally {
            await ctx.page.resetViewport();
            await setFontSize(ctx, 'default');
            await closeDocuments(ctx, opened);
        }
    },
};

const VISIBLE_MODAL = `[...document.querySelectorAll('.ant-modal')].find((modal) => modal.getBoundingClientRect().width > 0)`;
const PICKER_BUTTONS = [
    'button[aria-label="Sélectionnez un paragraphe"]',
    'button[aria-label="Sélectionnez un verset"]',
    '.book-page-button',
    'button[aria-label="Sélectionnez un paragraphe"]',
];

const PICKER_NUMBER = `${VISIBLE_MODAL}?.querySelector('.ant-modal-body .ant-btn-dashed')`;

/** How the number buttons fill the picker, measured against the field row above them. */
const READ_NUMBER_GRID = `(() => {
    const modal = ${VISIBLE_MODAL};
    const grid = modal.querySelector('.ant-modal-body .ant-btn-dashed').parentElement;
    const edge = modal.querySelector('.book-page-picker__form, .ant-segmented').getBoundingClientRect();
    const style = getComputedStyle(grid);
    const box = grid.getBoundingClientRect();
    const elements = [...grid.querySelectorAll('button')];
    const buttons = elements.map((button) => button.getBoundingClientRect());
    const firstRow = buttons.filter((button) => Math.abs(button.top - buttons[0].top) < 1);
    const last = firstRow[firstRow.length - 1];
    return {
        bookGrid: grid.classList.contains('book-page-picker__grid'),
        layout: [style.display, style.flexWrap, style.rowGap, style.columnGap, style.maxHeight].join(' '),
        buttonMinWidths: [...new Set(elements.map((button) => button.style.minWidth))],
        columns: firstRow.length,
        fullRow: buttons.length > firstRow.length,
        leftGap: Math.round(firstRow[0].left - edge.left),
        rightGap: Math.round(edge.right - last.right),
        focusRoom: Math.round(Math.min(firstRow[0].left - box.left, box.right - last.right, buttons[0].top - box.top)),
        sideways: grid.scrollWidth - grid.clientWidth,
        widths: [...new Set(buttons.map((button) => Math.round(button.width)))],
        cutText: elements.filter((button) => button.scrollWidth > button.clientWidth).length,
        longest: Math.max(...elements.map((button) => button.textContent.length)),
        scrolls: grid.scrollHeight > grid.clientHeight,
    };
})()`;

interface NumberGridFacts {
    bookGrid: boolean;
    /** display, flex-wrap, row and column gaps, and max height of the box holding the numbers. */
    layout: string;
    buttonMinWidths: string[];
    columns: number;
    fullRow: boolean;
    leftGap: number;
    rightGap: number;
    focusRoom: number;
    sideways: number;
    widths: number[];
    cutText: number;
    longest: number;
    scrolls: boolean;
}

const MAIN_NUMBER_ROW = 'flex wrap 4px 4px 350px';

function checkBookPageGrid(ctx: CaseContext, grid: NumberGridFacts, when: string): void {
    ctx.check(
        `the page numbers line up with both ends of the row above them ${when}`,
        grid.bookGrid &&
            Math.abs(grid.leftGap) <= 1 &&
            (!grid.fullRow || Math.abs(grid.rightGap) <= 1),
        grid,
    );
    ctx.check(
        `the page numbers sit in equal columns, never cut or scrolling sideways, with room for the focus ring ${when}`,
        grid.widths.length === 1 && grid.cutText === 0 && grid.sideways <= 0 && grid.focusRoom >= 3,
        grid,
    );
}

const numberPickers: E2eCase = {
    name: 'number-pickers',
    description:
        "The paragraph and verse pickers keep main's wrapping row of numbers; only the book page picker spreads its pages over the full width, in equal columns",
    async run(ctx) {
        const opened = await openOneOfEachDocument(ctx, 'last');
        try {
            await ctx.page.setViewport(1280, 720);
            for (const font of ['default', 'x-large'] as const) {
                await setFontSize(ctx, font);
                for (let index = 0; index < DOCUMENT_KINDS.length; index++) {
                    const kind = DOCUMENT_KINDS[index];
                    await showDocument(ctx, index);
                    const opener = `document.querySelector('.mock-browser-content .sermon-header ${PICKER_BUTTONS[index]}')`;
                    await waitFor(ctx, opener, `the ${kind} picker button`);
                    await ctx.page.clickElement(opener, `the ${kind} picker button`);
                    await waitFor(ctx, PICKER_NUMBER, `the ${kind} picker`);
                    if (kind === 'sermon') {
                        await ctx.page.clickElement(
                            `[...${VISIBLE_MODAL}.querySelectorAll('.ant-segmented-item')].find((item) => item.textContent.trim() === '1x')`,
                            'every paragraph',
                        );
                    }
                    await ctx.page.evaluate(`new Promise((resolve) => setTimeout(resolve, 400))`);
                    const grid = await ctx.page.evaluate<NumberGridFacts>(READ_NUMBER_GRID);
                    const when = `(${kind}, ${font} text${grid.scrolls ? ', scrolling' : ''})`;
                    if (kind === 'sermon') {
                        ctx.check(
                            `every paragraph of the sermon makes the picker scroll ${when}`,
                            grid.scrolls,
                            grid,
                        );
                    }
                    if (kind === 'book') {
                        checkBookPageGrid(ctx, grid, when);
                    } else {
                        ctx.check(
                            `the picker keeps main's numbers: a wrapping row with 4px gaps, at most 350px high, each at least 36px wide ${when}`,
                            !grid.bookGrid &&
                                grid.layout === MAIN_NUMBER_ROW &&
                                grid.buttonMinWidths.length === 1 &&
                                grid.buttonMinWidths[0] === '36px' &&
                                grid.cutText === 0 &&
                                grid.sideways <= 0,
                            grid,
                        );
                    }
                    await ctx.shot(`${font}-${kind}`);
                    await ctx.page.clickElement(
                        `${VISIBLE_MODAL}.querySelector('.ant-modal-close')`,
                        'the close button',
                    );
                    await waitFor(ctx, `!${VISIBLE_MODAL}`, `the ${kind} picker to close`);
                }
            }
        } finally {
            await ctx.page.resetViewport();
            await setFontSize(ctx, 'default');
            await closeDocuments(ctx, opened);
        }
    },
};

const SMALL_WINDOW = { width: 800, height: 500 } as const;

/** Controls in an area that overlap one another, stick out of it, or scroll it sideways. */
const readCrowding = (area: string, controls: string) => `(() => {
    const root = document.querySelector(${JSON.stringify(area)});
    if (!root) return null;
    const box = root.getBoundingClientRect();
    const name = (element) => element.tagName.toLowerCase() + '.' + String(element.getAttribute('class')).split(' ')[0] + (element.getAttribute('aria-label') ? '[' + element.getAttribute('aria-label') + ']' : '');
    const visible = (element) => element.getBoundingClientRect().width > 0 && element.checkVisibility({ opacityProperty: true, visibilityProperty: true });
    const shown = [...root.querySelectorAll(${JSON.stringify(controls)})].filter(visible);
    const rects = shown.map((element) => element.getBoundingClientRect());
    const overlapping = [];
    rects.forEach((a, i) => rects.slice(i + 1).forEach((b, j) => {
        const inside = shown[i].contains(shown[i + 1 + j]) || shown[i + 1 + j].contains(shown[i]);
        if (!inside && a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5) {
            overlapping.push(name(shown[i]) + ' / ' + name(shown[i + 1 + j]));
        }
    }));
    const all = [...root.querySelectorAll('*')].filter(visible);
    // A stock Segmented too wide for the window scrolls its items, as on main.
    const insideScrollingChoice = (element) => {
        const choice = element.parentElement?.closest('.ant-segmented');
        return !!choice && root.contains(choice) && choice.scrollWidth > choice.clientWidth + 1;
    };
    return {
        overlapping: overlapping.slice(0, 5),
        outside: all
            .filter((element) => {
                const rect = element.getBoundingClientRect();
                return (rect.left < box.left - 0.5 || rect.right > box.right + 0.5) && !insideScrollingChoice(element);
            })
            .map(name)
            .slice(0, 5),
        sideways: all
            .filter((element) => element.scrollWidth > element.clientWidth + 1 && ['auto', 'scroll'].includes(getComputedStyle(element).overflowX))
            .map(name)
            .slice(0, 5),
    };
})()`;

interface CrowdingFacts {
    overlapping: string[];
    outside: string[];
    sideways: string[];
}

async function showOption(ctx: CaseContext, key: string): Promise<void> {
    await ctx.page.clickElement(
        `document.querySelector('.sidebar-menu [data-menu-id$="-${key}"]')`,
        `the ${key} menu item`,
    );
    await ctx.page.evaluate(`new Promise((resolve) => setTimeout(resolve, 600))`);
}

/** The Settings choices as main shows them: stock antd Segmented controls, one row each unless the window is too narrow. */
const READ_SETTINGS_CHOICES = `(() => {
    const controls = [...document.querySelectorAll('.settings-page [role="tabpanel"] .ant-segmented')];
    const theme = controls[0];
    const items = [...theme.querySelectorAll('.ant-segmented-item')];
    return {
        theme: document.documentElement.getAttribute('data-theme'),
        rows: controls.map((control) => new Set([...control.querySelectorAll('.ant-segmented-item')].map((item) => Math.round(item.getBoundingClientRect().top))).size),
        sideways: controls.map((control) => control.scrollWidth > control.clientWidth + 1),
        stock: controls.every((control) => control.className.split(' ').every((name) => name.startsWith('ant-') || name.startsWith('css-'))
            && getComputedStyle(control.querySelector('.ant-segmented-group')).display !== 'grid'),
        checked: items.findIndex((item) => item.querySelector('input')?.checked),
        selected: items.map((item, index) => (item.classList.contains('ant-segmented-item-selected') ? index : -1)).filter((index) => index >= 0),
    };
})()`;

interface SettingsChoiceFacts {
    theme: string | null;
    /** Rows of items each choice control takes. */
    rows: number[];
    sideways: boolean[];
    /** No class or layout of the app's own on the controls. */
    stock: boolean;
    checked: number;
    selected: number[];
}

const DARK_CHOICE = 3;

/** Through the radio itself: the tooltip of the choice clicked before can cover this one for a moment. */
async function clickThemeChoice(ctx: CaseContext, index: number): Promise<SettingsChoiceFacts> {
    await ctx.page.evaluate(
        `document.querySelector('.settings-page .ant-segmented').querySelectorAll('.ant-segmented-item-input')[${index}].click()`,
    );
    await ctx.page.evaluate(`new Promise((resolve) => setTimeout(resolve, 800))`);
    return ctx.page.evaluate<SettingsChoiceFacts>(READ_SETTINGS_CHOICES);
}

function checkPickedChoice(
    ctx: CaseContext,
    choice: SettingsChoiceFacts,
    index: number,
    theme: string,
    when: string,
): void {
    ctx.check(
        `the picked theme choice is marked by antd's stock Segmented, ${theme} theme ${when}`,
        choice.theme === theme &&
            choice.stock &&
            choice.checked === index &&
            choice.selected.length === 1 &&
            choice.selected[0] === index,
        choice,
    );
}

/** Picks dark, then the theme it had; each time antd marks only the picked choice, in the light and the dark theme. */
async function checkThemeChoices(ctx: CaseContext, when: string): Promise<void> {
    const before = await ctx.page.evaluate<SettingsChoiceFacts>(READ_SETTINGS_CHOICES);
    checkPickedChoice(ctx, await clickThemeChoice(ctx, DARK_CHOICE), DARK_CHOICE, 'dark', when);
    await clickThemeChoice(ctx, before.checked);
    for (const theme of ['dark', 'light'] as const) {
        await ctx.page.setTheme(theme);
        await ctx.page.evaluate(`new Promise((resolve) => setTimeout(resolve, 800))`);
        const choice = await ctx.page.evaluate<SettingsChoiceFacts>(READ_SETTINGS_CHOICES);
        checkPickedChoice(ctx, choice, before.checked, theme, when);
    }
    await ctx.shot('theme-picked');
}

/** At 900px wide, menu folded, main fits every choice on one row, without a scrollbar of its own. */
async function checkChoicesOnOneRow(ctx: CaseContext): Promise<void> {
    await ctx.page.setViewport(900, 700);
    await setMenuExpanded(ctx, false);
    await showOption(ctx, 'settings');
    const choices = await ctx.page.evaluate<SettingsChoiceFacts>(READ_SETTINGS_CHOICES);
    ctx.check(
        'the Settings choices sit on one row without scrolling sideways (900x700, collapsed menu, default text)',
        choices.stock &&
            choices.rows.length >= 2 &&
            choices.rows.every((rows) => rows === 1) &&
            choices.sideways.every((sideways) => !sideways),
        choices,
    );
    await ctx.shot('choices-900');
    await ctx.page.resetViewport();
}

/** Lines the AI chat pane title takes. */
const READ_CHAT_TITLE_LINES = `(() => {
    const title = document.querySelector('.ai-chat__sidebar-header .ant-typography');
    if (!title) return null;
    const range = document.createRange();
    range.selectNodeContents(title);
    return new Set([...range.getClientRects()].filter((rect) => rect.width > 0).map((rect) => Math.round(rect.top))).size;
})()`;

/** Words of the empty conversation list that break across lines, and whether its text sticks out. */
const READ_EMPTY_CONVERSATIONS = `(() => {
    const message = document.querySelector('.ai-chat__sidebar-list > .ant-typography');
    if (!message) return null;
    const node = message.firstChild;
    const text = node.textContent;
    const broken = [];
    let start = 0;
    for (const word of text.split(' ')) {
        const range = document.createRange();
        range.setStart(node, start);
        range.setEnd(node, start + word.length);
        const lines = new Set([...range.getClientRects()].filter((rect) => rect.width > 0).map((rect) => Math.round(rect.top)));
        if (lines.size > 1) broken.push(word);
        start += word.length + 1;
    }
    return { text, broken, sticksOut: message.scrollWidth > message.clientWidth };
})()`;

/** The narrowest case: the conversation pane of a 933x572 window, menu open, x-large text, in every UI language. */
async function checkEmptyConversationList(ctx: CaseContext): Promise<void> {
    await ctx.page.evaluate(`(async () => {
        const page = await window.api.ai.getConversationsPage({ limit: 500 });
        for (const conversation of page.conversations) await window.api.ai.deleteConversation(conversation.id);
    })()`);
    await ctx.page.setViewport(933, 572);
    for (const language of ['fr', 'en', 'es', 'pt', 'sw']) {
        await ctx.page.setUiLanguage(language);
        await setMenuExpanded(ctx, true);
        await showOption(ctx, 'ai-chat');
        await waitFor(
            ctx,
            `document.querySelector('.ai-chat__sidebar-list > .ant-typography')`,
            'the empty conversation list',
        );
        const empty = await ctx.page.evaluate<{
            text: string;
            broken: string[];
            sticksOut: boolean;
        } | null>(READ_EMPTY_CONVERSATIONS);
        ctx.check(
            `the empty conversation list wraps between words and stays in its pane (${language}, 933x572, menu open, x-large text)`,
            !!empty && empty.broken.length === 0 && !empty.sticksOut,
            empty,
        );
        if (language === 'es') await ctx.shot('empty-conversations-es');
    }
}

const smallWindowPages: E2eCase = {
    name: 'small-window-pages',
    description:
        "In a small window the History date bar, the Settings choices and the chat title neither overlap nor stick out; the Settings choices keep main's stock look and fit one row at 900px",
    async run(ctx) {
        const opened = await openOneOfEachDocument(ctx);
        try {
            await showDocument(ctx, 0);
            for (const [font, expanded] of [
                ['default', false],
                ['default', true],
                ['x-large', false],
                ['x-large', true],
            ] as const) {
                await setFontSize(ctx, font);
                await ctx.page.setViewport(SMALL_WINDOW.width, SMALL_WINDOW.height);
                await setMenuExpanded(ctx, expanded);
                const nav = expanded ? 'expanded' : 'collapsed';
                const when = `(${SMALL_WINDOW.width}x${SMALL_WINDOW.height}, ${nav} menu, ${font} text)`;

                await showOption(ctx, 'history');
                await waitFor(
                    ctx,
                    `document.querySelector('.history-date-nav')`,
                    'the History date bar',
                );
                const history = await ctx.page.evaluate<CrowdingFacts | null>(
                    readCrowding('.history-date-nav', 'button, .history-date-label > *'),
                );
                ctx.check(
                    `the History arrows, date and calendar do not overlap or stick out ${when}`,
                    !!history && history.overlapping.length === 0 && history.outside.length === 0,
                    history,
                );
                await ctx.shot(`${font}-${nav}-history`);

                await showOption(ctx, 'settings');
                await waitFor(
                    ctx,
                    `document.querySelector('.settings-page .ant-segmented')`,
                    'the Settings choices',
                );
                const settings = await ctx.page.evaluate<CrowdingFacts | null>(
                    readCrowding('.settings-page [role="tabpanel"]', '.ant-segmented-item'),
                );
                ctx.check(
                    `nothing in Settings overlaps or sticks out, and only a choice too wide for the window scrolls sideways, as on main ${when}`,
                    !!settings &&
                        settings.overlapping.length === 0 &&
                        settings.outside.length === 0 &&
                        settings.sideways.every((name) => name.startsWith('div.ant-segmented')),
                    settings,
                );
                await ctx.shot(`${font}-${nav}-settings`);
                if (font === 'default' && expanded) await checkThemeChoices(ctx, when);

                await showOption(ctx, 'ai-chat');
                const titleLines = await ctx.page.evaluate<number | null>(READ_CHAT_TITLE_LINES);
                ctx.check(
                    `the conversation list title stays on one line ${when}`,
                    titleLines === 1,
                    titleLines,
                );
                await ctx.page.resetViewport();
            }
            await ctx.page.setViewport(1280, 720);
            await showOption(ctx, 'settings');
            const wide = await ctx.page.evaluate<CrowdingFacts | null>(
                readCrowding('.settings-page [role="tabpanel"]', '.ant-segmented-item'),
            );
            ctx.check(
                'nothing in Settings scrolls sideways, overlaps or sticks out (1280x720, x-large text)',
                !!wide &&
                    wide.overlapping.length === 0 &&
                    wide.outside.length === 0 &&
                    wide.sideways.length === 0,
                wide,
            );
            await checkThemeChoices(ctx, '(1280x720, x-large text)');
            await setFontSize(ctx, 'default');
            await checkChoicesOnOneRow(ctx);
            await checkEmptyConversationList(ctx);
        } finally {
            await ctx.page.setUiLanguage('fr');
            await ctx.page.resetViewport();
            await setFontSize(ctx, 'default');
            await setMenuExpanded(ctx, false);
            await closeDocuments(ctx, opened);
        }
    },
};

/** Marker widths and title starts of the Stones rows, and the numbers too wide for their marker. */
const READ_STONE_ROWS = `(() => {
    const rows = [...document.querySelectorAll('.book-chapter-row')];
    const marker = (row) => row.querySelector('.book-chapter-row__marker');
    return {
        longest: Math.max(...rows.map((row) => marker(row).textContent.length)),
        widths: [...new Set(rows.map((row) => Math.round(marker(row).getBoundingClientRect().width)))],
        titleLefts: [...new Set(rows.map((row) => Math.round(row.querySelector('.book-chapter-row__title').getBoundingClientRect().left)))],
        cut: rows.map(marker).filter((element) => element.scrollWidth > element.clientWidth).map((element) => element.textContent).slice(0, 5),
    };
})()`;

interface StoneRowFacts {
    longest: number;
    widths: number[];
    titleLefts: number[];
    cut: string[];
}

const stoneMarkers: E2eCase = {
    name: 'stone-markers',
    description:
        'Every Stone number fits its marker, and the Stone titles start in one column, at default and x-large text',
    async run(ctx) {
        try {
            for (const font of ['default', 'x-large'] as const) {
                await setFontSize(ctx, font);
                await ctx.page.clickElement(`${SIDEBAR_TABS}[0]`, 'the Prédications tab');
                await ctx.page.clickElement(`${SIDEBAR_TABS}[2]`, 'the Livres tab');
                await waitFor(ctx, `document.querySelector('[data-book-id="2"]')`, 'the Stones');
                await ctx.page.clickElement(
                    `document.querySelector('[data-book-id="2"]')`,
                    'the Stones',
                );
                await waitFor(
                    ctx,
                    `document.querySelectorAll('.book-chapter-row').length > 100`,
                    'the stone list',
                );
                await ctx.page.evaluate(`(() => {
                    const list = document.querySelector('.book-chapters .container-y');
                    list.scrollTop = list.scrollHeight;
                })()`);
                const rows = await ctx.page.evaluate<StoneRowFacts>(READ_STONE_ROWS);
                ctx.check(
                    `every Stone number fits its marker and the titles start in one column (${font} text)`,
                    rows.longest >= 3 &&
                        rows.cut.length === 0 &&
                        rows.widths.length === 1 &&
                        rows.titleLefts.length === 1,
                    rows,
                );
                await ctx.shot(`${font}-end`);
                await ctx.page.clickElement(
                    `document.querySelector('.book-chapters__header button')`,
                    'the back button',
                );
            }
        } finally {
            await setFontSize(ctx, 'default');
            await ctx.page.clickElement(`${SIDEBAR_TABS}[0]`, 'the Prédications tab');
        }
    },
};

/** Overlay scrollbars as on macOS (no width), the app's thin ones, and wide classic ones. */
const SCROLLBAR_KINDS = [
    { name: 'overlay', css: '* { scrollbar-width: none !important; }' },
    { name: 'thin', css: '' },
    { name: 'wide', css: '* { scrollbar-width: auto !important; }' },
] as const;
/** A chapter with more pages than the picker shows at once. */
const SHORT_PAGE_GRID = '.book-page-picker__grid { max-height: 60px !important; }';

async function emulateScrollbars(ctx: CaseContext, css: string): Promise<void> {
    await ctx.page.evaluate(`(() => {
        let style = document.getElementById('e2e-scrollbars');
        if (!style) {
            style = document.createElement('style');
            style.id = 'e2e-scrollbars';
            document.head.appendChild(style);
        }
        style.textContent = ${JSON.stringify(css)};
        window.dispatchEvent(new Event('resize'));
    })()`);
    await ctx.page.evaluate(`new Promise((resolve) => setTimeout(resolve, 300))`);
}

async function openBookPagePicker(ctx: CaseContext): Promise<NumberGridFacts> {
    await showDocument(ctx, 2);
    const opener = `document.querySelector('.mock-browser-content .sermon-header ${PICKER_BUTTONS[2]}')`;
    await ctx.page.clickElement(opener, 'the page picker button');
    await waitFor(ctx, PICKER_NUMBER, 'the page picker');
    await ctx.page.evaluate(`new Promise((resolve) => setTimeout(resolve, 400))`);
    return ctx.page.evaluate<NumberGridFacts>(READ_NUMBER_GRID);
}

const scrollbarWidths: E2eCase = {
    name: 'scrollbar-widths',
    description:
        'A scrolling book page picker stays flush with the field row above it, whatever width the system gives scrollbars',
    async run(ctx) {
        const opened = await openOneOfEachDocument(ctx, 'last');
        try {
            for (const kind of SCROLLBAR_KINDS) {
                await emulateScrollbars(ctx, `${kind.css} ${SHORT_PAGE_GRID}`);
                const when = `(${kind.name} scrollbars)`;
                const grid = await openBookPagePicker(ctx);
                ctx.check(
                    `a scrolling page picker lines up with both ends of the row above it ${when}`,
                    grid.bookGrid &&
                        grid.scrolls &&
                        Math.abs(grid.leftGap) <= 1 &&
                        Math.abs(grid.rightGap) <= 1 &&
                        grid.sideways <= 0,
                    grid,
                );
                await ctx.shot(kind.name);
                await ctx.page.clickElement(
                    `${VISIBLE_MODAL}.querySelector('.ant-modal-close')`,
                    'the close button',
                );
                await waitFor(ctx, `!${VISIBLE_MODAL}`, 'the picker to close');
            }
        } finally {
            await emulateScrollbars(ctx, '');
            await closeDocuments(ctx, opened);
        }
    },
};

export const layoutCases: E2eCase[] = [
    shellLayout,
    menuAlignment,
    documentHeaders,
    numberPickers,
    smallWindowPages,
    stoneMarkers,
    scrollbarWidths,
];
