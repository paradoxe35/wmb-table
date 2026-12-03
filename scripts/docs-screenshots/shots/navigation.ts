import {
    byText,
    padClip,
    withPlainApostrophes,
    withPlainApostrophesInPage,
    type Clip,
    type DocsApp,
} from '../docs-app';

export const MENU = (key: string) => `document.querySelector('[data-menu-id$="-${key}"]')`;
export const SIDEBAR_TABS = `[...document.querySelectorAll('.panel__group .tab')]`;
export const SCROLLER = `document.getElementById('page-container')`;
export const paragraph = (index: number) =>
    `document.querySelector('[data-paragraph-index="${index}"]')`;
export const OPEN_DROPDOWN = `document.querySelector('.ant-dropdown:not(.ant-dropdown-hidden)')`;
export const OPEN_MODAL = `[...document.querySelectorAll('.ant-modal-wrap')].find((wrap) => wrap.style.display !== 'none' && wrap.querySelector('.ant-modal'))?.querySelector('.ant-modal')`;

/** The labelled left menu reads better in a guide than the icon strip. */
export async function expandLeftMenu(app: DocsApp): Promise<void> {
    if (
        !(await app.exists(`document.querySelector('.layout__sidebar.ant-layout-sider-collapsed')`))
    ) {
        return;
    }
    await app.click(
        `document.querySelector('.layout__sidebar .ant-layout-sider-trigger')`,
        'menu trigger',
    );
    await app.waitFor(
        `!document.querySelector('.layout__sidebar.ant-layout-sider-collapsed')`,
        'the expanded menu',
    );
    await app.settle(300);
}

/**
 * The settings page is narrow, so its screenshots hide the right column the way a reader
 * does with the button at the top right; every other page shows it.
 */
async function showRightColumn(app: DocsApp, visible: boolean): Promise<void> {
    const toggle = visible ? 'left-circle' : 'right-circle';
    const button = `document.querySelector('.anticon-${toggle}')?.closest('button')`;
    if (!(await app.exists(button))) return;
    await app.click(button, 'the right column button');
    await app.waitFor(
        `document.querySelector('.anticon-${visible ? 'right' : 'left'}-circle')`,
        'the right column',
    );
    await app.settle(400);
}

export async function openTool(app: DocsApp, key: string): Promise<void> {
    await expandLeftMenu(app);
    await showRightColumn(app, key !== 'settings');
    await app.click(MENU(key), `the ${key} menu`);
    await app.waitFor(
        `${MENU(key)}?.classList.contains('ant-menu-item-selected')`,
        `the ${key} page`,
    );
    await app.settle(500);
}

export async function showReading(app: DocsApp): Promise<void> {
    await expandLeftMenu(app);
    await showRightColumn(app, true);
    await app.click(MENU('document'), 'the reading view');
    await app.waitFor(
        `document.querySelector('.sermon-paragraph') || document.querySelector('.bible-verse, .sermon-body')`,
        'a document',
    );
    await app.settle(500);
}

/** Opens the tab whose title starts with `title` and waits for its text. */
export async function openTab(app: DocsApp, title: string): Promise<void> {
    await showReading(app);
    const tab = byText('.chrome-tab', title);
    if (!(await app.exists(`${tab}?.getAttribute('data-active') === 'true'`))) {
        await app.click(
            `${tab}?.querySelector('.chrome-tab-title') ?? ${tab}`,
            `the "${title}" tab`,
        );
        await app.waitFor(`${tab}?.getAttribute('data-active') === 'true'`, `the "${title}" tab`);
    }
    await app.waitFor(
        `document.querySelector('#page-container [data-paragraph-index]')`,
        'the text',
    );
    await app.settle(600);
}

/** Scrolls the reading view so that paragraph `index` sits `offset` pixels below its top. */
export async function scrollToParagraph(app: DocsApp, index: number, offset = 24): Promise<void> {
    await app.waitFor(paragraph(index), `paragraph ${index}`);
    await app.evaluate(`(() => {
        const scroller = ${SCROLLER};
        const target = ${paragraph(index)};
        scroller.scrollTop += target.getBoundingClientRect().top - scroller.getBoundingClientRect().top - ${offset};
    })()`);
    await app.settle(500);
}

export async function openSidebarTab(app: DocsApp, index: 0 | 1 | 2): Promise<void> {
    await app.click(`${SIDEBAR_TABS}[${index}]`, `right column tab ${index}`);
    await app.settle(500);
}

/**
 * Selects `phrase` inside paragraph `index` with a real drag of the mouse, the way a reader
 * marks a passage before right-clicking it.
 */
export function selectPhrase(app: DocsApp, index: number, phrase: string): Promise<Clip> {
    return selectPhraseIn(app, `${paragraph(index)}?.querySelector('.paragraph-content')`, phrase);
}

/** Selects `phrase` inside the element `container` evaluates to, with a mouse drag. */
export async function selectPhraseIn(
    app: DocsApp,
    container: string,
    phrase: string,
): Promise<Clip> {
    const box = await app.waitFor<{
        start: { x: number; y: number };
        end: { x: number; y: number };
    }>(
        `(() => {
            const content = ${container};
            if (!content) return null;
            const at = ${withPlainApostrophesInPage('content.textContent')}.indexOf(${JSON.stringify(withPlainApostrophes(phrase))});
            if (at < 0) return null;
            const charRect = (index) => {
                const walker = document.createTreeWalker(content, NodeFilter.SHOW_TEXT);
                let seen = 0;
                for (let node = walker.nextNode(); node; node = walker.nextNode()) {
                    if (index < seen + node.length) {
                        const range = document.createRange();
                        range.setStart(node, index - seen);
                        range.setEnd(node, index - seen + 1);
                        return range.getBoundingClientRect();
                    }
                    seen += node.length;
                }
                return null;
            };
            const first = charRect(at);
            const last = charRect(at + ${phrase.length} - 1);
            if (!first || !last) return null;
            const start = { x: first.left + 1, y: first.top + first.height / 2 };
            const end = { x: last.right - 1, y: last.top + last.height / 2 };
            return start && end ? { start, end } : null;
        })()`,
        `"${phrase}" on screen`,
    );
    const { cdp } = app;
    await cdp.send('Input.dispatchMouseEvent', { ...box.start, type: 'mouseMoved' });
    await cdp.send('Input.dispatchMouseEvent', {
        ...box.start,
        type: 'mousePressed',
        button: 'left',
        clickCount: 1,
    });
    await cdp.send('Input.dispatchMouseEvent', { ...box.end, type: 'mouseMoved', button: 'left' });
    await cdp.send('Input.dispatchMouseEvent', {
        ...box.end,
        type: 'mouseReleased',
        button: 'left',
        clickCount: 1,
    });
    await app.waitFor(
        `${withPlainApostrophesInPage('window.getSelection().toString().trim()')} === ${JSON.stringify(withPlainApostrophes(phrase))}`,
        'the selection',
    );
    return {
        x: Math.min(box.start.x, box.end.x),
        y: Math.min(box.start.y, box.end.y),
        width: Math.abs(box.end.x - box.start.x),
        height: Math.abs(box.end.y - box.start.y),
    };
}

/** Right-clicks the start of the current selection, so the menu opens over the text. */
export async function openReadingMenuOnSelection(app: DocsApp, selection: Clip): Promise<void> {
    await app.mouseClick({ x: selection.x + 12, y: selection.y + selection.height / 2 }, 'right');
    await app.waitFor(
        `${OPEN_DROPDOWN}?.querySelector('.ant-dropdown-menu-item')`,
        'the reading menu',
    );
    await app.settle(400);
}

export async function clickMenuItem(app: DocsApp, label: string): Promise<void> {
    await app.click(
        byText('.ant-dropdown:not(.ant-dropdown-hidden) .ant-dropdown-menu-item', label),
        `the "${label}" menu item`,
    );
}

export async function waitForModal(app: DocsApp, label: string): Promise<void> {
    await app.waitFor(OPEN_MODAL, label);
    await app.settle(500);
}

export async function closeModals(app: DocsApp): Promise<void> {
    for (let i = 0; i < 3 && (await app.exists(OPEN_MODAL)); i++) {
        await app.pressEscape();
        await app.settle(400);
    }
}

/** The union of the boxes of `expressions`, with a margin. */
export async function around(app: DocsApp, expressions: string[], margin = 16): Promise<Clip> {
    const box = await app.boxOf(`[${expressions.join(', ')}]`, 'the area to crop');
    return padClip(box, margin);
}

export async function clearSelection(app: DocsApp): Promise<void> {
    await app.evaluate('window.getSelection().removeAllRanges()');
}
