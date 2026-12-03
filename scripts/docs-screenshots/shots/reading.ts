import { byText, padClip, type Clip, type DocsApp } from '../docs-app';
import type { SermonPassage } from '../content/types';
import {
    clearSelection,
    clickMenuItem,
    closeModals,
    OPEN_DROPDOWN,
    OPEN_MODAL,
    openReadingMenuOnSelection,
    openTab,
    openTool,
    paragraph,
    scrollToParagraph,
    selectPhrase,
    waitForModal,
} from './navigation';
import type { Shot, ShotContext } from './types';
import { uiText } from './ui-text';

const HEADER_BUTTON = (icon: string) =>
    `document.querySelector('.sermon-header button:has(.anticon-${icon})')`;
const READING_PANE = `document.querySelector('.chrome-tabs').parentElement`;

function sermonTitle(ctx: ShotContext, sermonId: string): string {
    const sermon = ctx.seed?.sermons.get(sermonId);
    if (!sermon) throw new Error(`Sermon ${sermonId} was not seeded`);
    return sermon.title;
}

/** The main sermon, scrolled so the selected passage sits near the top of the page. */
export async function openMainSermon(ctx: ShotContext, offset = 24): Promise<void> {
    const { app, content } = ctx;
    await openTab(app, sermonTitle(ctx, content.mainSermonId));
    await scrollToParagraph(app, content.selection.paragraph, offset);
}

/** Steps through the matches (Enter) until the current one is at or after `paragraph`. */
async function stepToMatchFrom(app: DocsApp, paragraph: number): Promise<void> {
    const current = `Number(document.querySelector('.mock-browser-content')?.innerText.match(/¶(\\d+)\\s*·/)?.[1] ?? 0)`;
    for (let i = 0; i < 80 && (await app.evaluate<number>(current)) < paragraph; i++) {
        await app.pressKey('Enter', 'Enter', 13);
        await app.settle(120);
    }
    await app.settle(600);
}

async function readingPaneClip(app: DocsApp, bottom: number): Promise<Clip> {
    const pane = await app.boxOf(READING_PANE, 'the reading pane');
    return { x: pane.x - 12, y: pane.y - 12, width: pane.width + 24, height: bottom - pane.y + 12 };
}

/** Selects the passage, right-clicks it, and points at `item` when given. */
export async function openSelectionMenu(
    ctx: ShotContext,
    item?: string,
    passage: SermonPassage = ctx.content.selection,
): Promise<Clip> {
    const { app } = ctx;
    await openMainSermon(ctx);
    const selection = await selectPhrase(app, passage.paragraph, passage.phrase);
    await openReadingMenuOnSelection(app, selection);
    if (item) {
        await app.hover(
            byText('.ant-dropdown:not(.ant-dropdown-hidden) .ant-dropdown-menu-item', item),
            `the "${item}" item`,
        );
        await app.settle(300);
    }
    const menu = await app.boxOf(OPEN_DROPDOWN, 'the reading menu');
    return readingPaneClip(
        app,
        Math.max(menu.y + menu.height, selection.y + selection.height) + 40,
    );
}

export async function closeMenusAndSelection(ctx: ShotContext): Promise<void> {
    await ctx.app.pressEscape();
    await closeModals(ctx.app);
    await clearSelection(ctx.app);
    await ctx.app.moveMouseAway();
}

/** Opens a reading-menu action on the selected passage and crops its window. */
async function selectionModal(ctx: ShotContext, item: string): Promise<Clip> {
    await openSelectionMenu(ctx);
    await clickMenuItem(ctx.app, item);
    await waitForModal(ctx.app, `the "${item}" window`);
    return padClip(await ctx.app.boxOf(OPEN_MODAL, 'the window'), 40);
}

/** "Add to note" lists the references of the note open in the editor, so open it first. */
export async function openNoteInEditor(ctx: ShotContext): Promise<void> {
    const { app, content } = ctx;
    await openTool(app, 'editor');
    if (await app.exists(byText('.note-card', content.openNote))) {
        await app.click(
            `${byText('.note-card', content.openNote)}.querySelector('.ant-card-meta-title')`,
            'the note card',
        );
    }
    await app.waitFor(`document.querySelector('.ProseMirror a[reference]')`, 'the note editor');
    await app.settle(500);
}

export async function noteReferenceModal(ctx: ShotContext): Promise<Clip> {
    await openNoteInEditor(ctx);
    return selectionModal(ctx, uiText(ctx.content.lang, 'Ajouter à la note'));
}

export const readingShots: Shot[] = [
    {
        name: 'document-view-overview',
        async run(ctx) {
            await openMainSermon(ctx, 12);
        },
    },
    {
        name: 'document-view-top-actions',
        async run(ctx) {
            await openMainSermon(ctx, 12);
            const header = await ctx.app.boxOf(
                `document.querySelector('.sermon-header')`,
                'header',
            );
            return readingPaneClip(ctx.app, header.y + header.height + 4);
        },
    },
    {
        name: 'document-view-paragraph-picker',
        async run(ctx) {
            await openMainSermon(ctx);
            await ctx.app.click(HEADER_BUTTON('number'), 'the paragraph button');
            await waitForModal(ctx.app, 'the paragraph list');
            return padClip(await ctx.app.boxOf(OPEN_MODAL, 'the window'), 40);
        },
        cleanup: closeMenusAndSelection,
    },
    {
        name: 'document-view-inline-search',
        async run(ctx) {
            const { app, content } = ctx;
            await openMainSermon(ctx);
            await app.click(HEADER_BUTTON('search'), 'the search button');
            await app.waitFor(
                `document.activeElement?.tagName === 'INPUT' && document.activeElement.closest('.mock-browser-content')`,
                'the search field',
            );
            await app.typeText(content.inlineSearchWord);
            await app.waitFor(
                `document.querySelectorAll('#page-container mark').length > 2`,
                'the matches',
            );
            await stepToMatchFrom(app, content.selection.paragraph);
            await scrollToParagraph(app, content.selection.paragraph, 12);
            await app.moveMouseAway();
            await app.settle(800);
            return readingPaneClip(app, 640);
        },
        async cleanup(ctx) {
            await ctx.app.pressEscape();
        },
    },
    {
        name: 'document-view-audio-reading',
        async run(ctx) {
            const { app, content } = ctx;
            await openMainSermon(ctx);
            await app.rightClick(
                `${paragraph(content.selection.paragraph + 1)}.querySelector('.paragraph-content')`,
                'a paragraph',
            );
            await app.waitFor(OPEN_DROPDOWN, 'the reading menu');
            await app.hover(
                byText(
                    '.ant-dropdown:not(.ant-dropdown-hidden) .ant-dropdown-menu-item',
                    uiText(content.lang, "Lire à partir d'ici"),
                ),
                'the read-from-here item',
            );
            await app.settle(300);
            const menu = await app.boxOf(OPEN_DROPDOWN, 'the reading menu');
            return readingPaneClip(app, menu.y + menu.height + 40);
        },
        cleanup: closeMenusAndSelection,
    },
    {
        name: 'document-view-right-click-menu',
        run: (ctx) => openSelectionMenu(ctx),
        cleanup: closeMenusAndSelection,
    },
    {
        name: 'document-view-highlight-modal',
        async run(ctx) {
            const { app, content } = ctx;
            const clip = await selectionModal(ctx, uiText(content.lang, 'Souligner'));
            await app.click(`${OPEN_MODAL}.querySelector('textarea')`, 'the comment field');
            await app.typeText(content.highlightComment);
            await app.settle(300);
            return clip;
        },
        cleanup: closeMenusAndSelection,
    },
    {
        name: 'document-view-subject-select',
        run: (ctx) => selectionModal(ctx, uiText(ctx.content.lang, 'Ajouter au sujet')),
        cleanup: closeMenusAndSelection,
    },
    {
        name: 'document-view-note-reference-select',
        run: noteReferenceModal,
        cleanup: closeMenusAndSelection,
    },
    {
        name: 'document-view-similar-sermons',
        async run(ctx) {
            const { app, content } = ctx;
            await openMainSermon(ctx);
            await app.rightClick(
                `${paragraph(content.selection.paragraph)}.querySelector('.paragraph-content')`,
                'the paragraph',
            );
            await app.waitFor(OPEN_DROPDOWN, 'the reading menu');
            await clickMenuItem(app, uiText(content.lang, 'Trouver des prédications similaires'));
            await waitForModal(app, 'the similar sermons');
            await app.waitFor(
                `${OPEN_MODAL}?.querySelectorAll('.ant-list-item, li').length > 2`,
                'the similar sermons list',
                30_000,
            );
            await app.settle(600);
            return padClip(await app.boxOf(OPEN_MODAL, 'the window'), 40);
        },
        cleanup: closeMenusAndSelection,
    },
];
