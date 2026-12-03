import { byText, padClip } from '../docs-app';
import { closeModals, OPEN_MODAL, openTool, selectPhraseIn, waitForModal } from './navigation';
import {
    closeMenusAndSelection,
    noteReferenceModal,
    openNoteInEditor,
    openSelectionMenu,
} from './reading';
import type { Shot, ShotContext } from './types';
import { uiText } from './ui-text';

const NOTES_BACK = `[...document.querySelectorAll('.editor__option__content .ant-btn:has(.anticon-left)')].find((el) => el.getBoundingClientRect().width > 0)`;
const SEARCH_INPUT = `document.querySelector('.ant-input-search input, input.ant-input')`;

/** Left and right edges of the note editor, from its header buttons to its toolbar. */
async function noteEditorEdges(app: ShotContext['app']): Promise<{ x: number; width: number }> {
    return app.waitFor(
        `(() => {
            const rects = [...document.querySelectorAll('button, .ProseMirror')]
                .map((el) => el.getBoundingClientRect())
                .filter((r) => r.width > 0 && r.top > 70 && r.top < 260 && r.left > 210 && r.right < 1130);
            if (rects.length === 0) return null;
            const left = Math.min(...rects.map((r) => r.left)) - 12;
            const right = Math.max(...rects.map((r) => r.right)) + 12;
            return { x: left, width: right - left };
        })()`,
        'the note editor edges',
    );
}

async function selectSubject(ctx: ShotContext): Promise<void> {
    const { app, content } = ctx;
    await openTool(app, 'subject');
    await app.click(
        byText('.ant-list-item, .subject-item, li', content.openSubject),
        'the subject',
    );
    await app.settle(600);
}

async function subjectModalFromReading(ctx: ShotContext) {
    await openSelectionMenu(ctx);
    const { app, content } = ctx;
    await app.click(
        byText(
            '.ant-dropdown:not(.ant-dropdown-hidden) .ant-dropdown-menu-item',
            uiText(content.lang, 'Ajouter au sujet'),
        ),
        'add to subject',
    );
    await waitForModal(app, 'the subject window');
    return padClip(await app.boxOf(OPEN_MODAL, 'the window'), 40);
}

export const studyShots: Shot[] = [
    {
        name: 'history-page',
        async run(ctx) {
            await openTool(ctx.app, 'history');
            await ctx.app.waitFor(
                `document.querySelectorAll('.history-card .ant-timeline-item').length > 2`,
                'the readings',
            );
        },
    },
    {
        name: 'search-main-page',
        async run(ctx) {
            const { app, content } = ctx;
            await openTool(app, 'search');
            await app.click(SEARCH_INPUT, 'the search field');
            await app.typeText(content.searchQuery);
            await app.pressKey('Enter', 'Enter', 13);
            await app.waitFor(
                `document.querySelectorAll('.search-result-item, .ant-list-item').length > 2`,
                'the results',
                60_000,
            );
            await app.settle(800);
        },
    },
    {
        name: 'search-corpus-select',
        async run(ctx) {
            const { app } = ctx;
            await openTool(app, 'search');
            await app.click(
                byText('.ant-select', uiText(ctx.content.lang, 'Prédications')),
                'the corpus select',
            );
            await app.waitFor(
                `document.querySelector('.ant-select-dropdown:not(.ant-select-dropdown-hidden)')`,
                'the corpus list',
            );
            await app.settle(400);
            const field = await app.boxOf(SEARCH_INPUT, 'the search field');
            const list = await app.boxOf(
                `document.querySelector('.ant-select-dropdown:not(.ant-select-dropdown-hidden)')`,
                'the corpus list',
            );
            return padClip(
                {
                    x: field.x,
                    y: field.y - 60,
                    width: 1116 - field.x,
                    height: list.y + list.height - field.y + 60,
                },
                24,
            );
        },
        async cleanup(ctx) {
            await ctx.app.pressEscape();
        },
    },
    {
        name: 'subjects-page',
        run: selectSubject,
    },
    {
        name: 'subject-add-from-reading-menu',
        run: (ctx) => openSelectionMenu(ctx, uiText(ctx.content.lang, 'Ajouter au sujet')),
        cleanup: closeMenusAndSelection,
    },
    {
        name: 'subject-select-modal-from-reading',
        run: subjectModalFromReading,
        cleanup: closeMenusAndSelection,
    },
    {
        name: 'notes-list-page',
        async run(ctx) {
            await openTool(ctx.app, 'editor');
            await ctx.app.waitFor(
                `${NOTES_BACK} ?? document.querySelector('.note-card')`,
                'the notes page',
            );
            if (!(await ctx.app.exists(`document.querySelector('.note-card')`))) {
                await ctx.app.click(NOTES_BACK, 'back to the notes');
            }
            await ctx.app.waitFor(
                `document.querySelectorAll('.note-card').length > 2`,
                'the notes',
            );
        },
    },
    {
        name: 'note-create-reference-in-editor',
        async run(ctx) {
            const { app, content } = ctx;
            await openNoteInEditor(ctx);
            const selection = await selectPhraseIn(
                app,
                `document.querySelector('.ProseMirror')`,
                content.noteSelection,
            );
            await app.mouseClick(
                { x: selection.x + selection.width - 4, y: selection.y + selection.height / 2 },
                'right',
            );
            await app.waitFor(`document.querySelector('.context')`, 'the editor menu');
            await app.settle(300);
            const menu = await app.boxOf(`document.querySelector('.context')`, 'the editor menu');
            const editor = await app.boxOf(`document.querySelector('.ProseMirror')`, 'the editor');
            const edges = await noteEditorEdges(app);
            return {
                ...edges,
                y: editor.y - 110,
                height: Math.max(menu.y + menu.height, selection.y) - editor.y + 130,
            };
        },
        async cleanup(ctx) {
            await ctx.app.pressEscape();
            await ctx.app.mouseClick({ x: 700, y: 860 }, 'left');
        },
    },
    {
        name: 'note-add-reading-passage-menu',
        async run(ctx) {
            await openNoteInEditor(ctx);
            return openSelectionMenu(ctx, uiText(ctx.content.lang, 'Ajouter à la note'));
        },
        cleanup: closeMenusAndSelection,
    },
    {
        name: 'note-reference-select-modal',
        run: noteReferenceModal,
        cleanup: closeMenusAndSelection,
    },
    {
        name: 'note-editor-toolbar',
        async run(ctx) {
            const { app } = ctx;
            await openNoteInEditor(ctx);
            const editor = await app.boxOf(`document.querySelector('.ProseMirror')`, 'the editor');
            const edges = await noteEditorEdges(app);
            return { ...edges, y: 84, height: editor.y - 84 + 70 };
        },
    },
    {
        name: 'highlights-page',
        async run(ctx) {
            await openTool(ctx.app, 'highlights');
            await ctx.app.waitFor(
                `document.querySelectorAll('.ant-list-item').length > 4`,
                'the highlights',
            );
        },
    },
    {
        name: 'highlights-create-from-reading',
        run: (ctx) => openSelectionMenu(ctx, uiText(ctx.content.lang, 'Souligner')),
        cleanup: closeMenusAndSelection,
    },
    {
        name: 'custom-documents-modal',
        async run(ctx) {
            const { app } = ctx;
            await app.evaluate(`window.dispatchEvent(new Event('custom-document-open-modal'))`);
            await waitForModal(app, 'my documents');
            await app.evaluate('document.activeElement?.blur()');
            await app.settle(300);
            return padClip(await app.boxOf(OPEN_MODAL, 'the window'), 40);
        },
        async cleanup(ctx) {
            await closeModals(ctx.app);
        },
    },
];
