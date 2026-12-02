import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { CaseContext, E2eCase } from './case-runner';

const SIDEBAR_TABS = `[...document.querySelectorAll('.panel__group .tab')]`;
const SERMONS_SIDEBAR_TAB = `${SIDEBAR_TABS}[0]`;
const BOOKS_SIDEBAR_TAB = `${SIDEBAR_TABS}[2]`;
const UPDATE_NOTICES = `document.querySelectorAll('.book-pack-notice--update')`;
const UPDATE_BUTTONS = `document.querySelectorAll('.book-pack-notice--update button')`;
const DOWNLOAD_NOTICES = `document.querySelectorAll('.book-pack-notice--download')`;
const FUTURE_TITLE = 'Magazine de demain';
const UNSUPPORTED_MESSAGE = 'Ce document nécessite une version plus récente de Wmb Table.';

export async function waitFor(
    ctx: CaseContext,
    expression: string,
    label: string,
    timeoutMs = 15_000,
) {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
        if (await ctx.page.evaluate<boolean>(`Boolean(${expression})`)) return;
        if (Date.now() > deadline) throw new Error(`Timed out waiting for ${label}`);
        await new Promise((resolve) => setTimeout(resolve, 150));
    }
}

/** The book list is read again each time the Livres tab is shown. */
async function showBookList(ctx: CaseContext): Promise<void> {
    await ctx.page.clickElement(SERMONS_SIDEBAR_TAB, 'the Prédications sidebar tab');
    await ctx.page.clickElement(BOOKS_SIDEBAR_TAB, 'the Livres sidebar tab');
    await waitFor(ctx, `document.querySelectorAll('.book-list-item').length === 2`, 'two books');
}

const bookPackUpdate: E2eCase = {
    name: 'book-pack-update',
    englishBooksOnly: true,
    description:
        'A seeded pack gets a manifest; an outdated manifest shows one update notice above the books',
    async run(ctx) {
        const manifestPath = join(ctx.appDataDir, 'books', 'en', 'pack-manifest.json');
        await ctx.page.clickElement(SERMONS_SIDEBAR_TAB, 'the Prédications sidebar tab');
        try {
            await showBookList(ctx);
            ctx.check(
                'a pack installed without a manifest counts as current and gets one',
                existsSync(manifestPath) &&
                    (await ctx.page.evaluate<number>(`${UPDATE_NOTICES}.length`)) === 0,
                manifestPath,
            );

            const current = JSON.parse(readFileSync(manifestPath, 'utf8'));
            writeFileSync(manifestPath, JSON.stringify({ ...current, fileSize: '0.01 MB' }));
            await showBookList(ctx);
            await waitFor(ctx, `${UPDATE_BUTTONS}.length === 1`, 'the update notice');
            const facts = await ctx.page.evaluate<{
                notices: string[];
                buttons: string[];
                primary: boolean;
                buttonsInRows: number;
            }>(`({
                notices: [...${UPDATE_NOTICES}].map((notice) => notice.textContent),
                buttons: [...${UPDATE_BUTTONS}].map((button) => button.textContent),
                primary: [...${UPDATE_BUTTONS}].some((button) => button.classList.contains('ant-btn-primary')),
                buttonsInRows: document.querySelectorAll('.book-list-item button').length,
            })`);
            ctx.check(
                'one quiet update notice for the shared English pack, none on the books',
                facts.notices.length === 1 &&
                    facts.notices[0].includes('Nouvelle version du texte') &&
                    facts.buttons[0] === 'Mettre à jour' &&
                    !facts.primary &&
                    facts.buttonsInRows === 0,
                facts,
            );
            await ctx.shot('update-available');

            await ctx.page.clickElement(
                `document.querySelector('[data-book-id="1"]')`,
                'the first book',
            );
            await waitFor(
                ctx,
                `document.querySelectorAll('.book-chapter-row').length > 5`,
                'the chapters',
            );
            ctx.check('an outdated pack still opens its chapters', true);
            await ctx.page.clickElement(
                `document.querySelector('.book-chapters__header button')`,
                'the back button',
            );

            writeFileSync(manifestPath, JSON.stringify(current));
            await showBookList(ctx);
            ctx.check(
                'the update goes away once the manifest matches the catalogue',
                (await ctx.page.evaluate<number>(`${UPDATE_BUTTONS}.length`)) === 0,
            );
        } finally {
            await ctx.page.clickElement(SERMONS_SIDEBAR_TAB, 'the Prédications sidebar tab');
            await ctx.page.open();
        }
    },
};

const bookPackDownloadNotice: E2eCase = {
    name: 'book-pack-download-notice',
    englishBooksOnly: true,
    description:
        'A missing pack is offered once above the muted books; a click on a book points at it',
    async run(ctx) {
        const packDir = join(ctx.appDataDir, 'books', 'en');
        const hiddenDir = join(ctx.appDataDir, 'books', '.e2e-hidden-en');
        await ctx.page.clickElement(SERMONS_SIDEBAR_TAB, 'the Prédications sidebar tab');
        renameSync(packDir, hiddenDir);
        try {
            await showBookList(ctx);
            await waitFor(ctx, `${DOWNLOAD_NOTICES}.length === 1`, 'the download notice');
            const facts = await ctx.page.evaluate<{
                text: string;
                buttons: string[];
                primary: boolean;
                buttonsInRows: number;
                mutedRows: number;
                progressBars: number;
            }>(`({
                text: ${DOWNLOAD_NOTICES}[0].textContent,
                buttons: [...${DOWNLOAD_NOTICES}[0].querySelectorAll('button')].map((b) => b.textContent),
                primary: ${DOWNLOAD_NOTICES}[0].querySelector('button').classList.contains('ant-btn-primary'),
                buttonsInRows: document.querySelectorAll('.book-list-item button').length,
                mutedRows: document.querySelectorAll('.book-list-item--not-installed').length,
                progressBars: document.querySelectorAll('[role="progressbar"]').length,
            })`);
            ctx.check(
                'one download notice with the size and a primary button, none on the muted books',
                facts.text.includes('Le texte des livres n’est pas encore téléchargé') &&
                    /\d Mo/.test(facts.text) &&
                    facts.text.includes('EN') &&
                    facts.buttons.length === 1 &&
                    facts.buttons[0] === 'Télécharger' &&
                    facts.primary &&
                    facts.buttonsInRows === 0 &&
                    facts.mutedRows === 2 &&
                    facts.progressBars === 0,
                facts,
            );

            await ctx.page.clickElement(
                `document.querySelector('[data-book-id="1"]')`,
                'a book without its text',
            );
            await waitFor(
                ctx,
                `${DOWNLOAD_NOTICES}[0].classList.contains('book-pack-notice--attention')`,
                'the notice to catch the eye',
                3000,
            );
            await ctx.shot('download-notice');
            const after = await ctx.page.evaluate<{
                focused: boolean;
                picker: boolean;
                progressBars: number;
            }>(`({
                focused: document.activeElement === ${DOWNLOAD_NOTICES}[0].querySelector('button'),
                picker: Boolean(document.querySelector('.book-chapters')),
                progressBars: document.querySelectorAll('[role="progressbar"]').length,
            })`);
            ctx.check(
                'a click on the book focuses the download, opens nothing and downloads nothing',
                after.focused && !after.picker && after.progressBars === 0,
                after,
            );
        } finally {
            renameSync(hiddenDir, packDir);
            await showBookList(ctx);
            ctx.check(
                'the notice goes once the pack is back',
                (await ctx.page.evaluate<number>(`${DOWNLOAD_NOTICES}.length`)) === 0,
            );
            await ctx.page.clickElement(SERMONS_SIDEBAR_TAB, 'the Prédications sidebar tab');
            await ctx.page.open();
        }
    },
};

const unknownDocumentType: E2eCase = {
    name: 'unknown-document-type',
    description:
        'A history item of a type from a newer version shows a neutral icon and does not open',
    async run(ctx) {
        await ctx.page.evaluate(`(async () => {
            const language = await window.api.app.getContentLanguage();
            await window.api.app.addHistoryEntry(language, {
                documentTitle: ${JSON.stringify(FUTURE_TITLE)},
                documentIdentity: { documentType: 'magazine', magazineId: 'm-1' },
            });
        })()`);
        // An earlier case may have left History open; a reload lists the new entry either way.
        await ctx.page.reload();
        const tabCount = `document.querySelectorAll('.chrome-tab').length`;
        const tabsBefore = await ctx.page.evaluate<number>(tabCount);
        const item = `[...document.querySelectorAll('.history-item')].find((row) => row.textContent.includes(${JSON.stringify(FUTURE_TITLE)}))`;
        try {
            await ctx.page.clickElement(
                `document.querySelector('[data-menu-id$="-history"]')`,
                'the history menu item',
            );
            await waitFor(ctx, item, 'the history item');
            ctx.check(
                'the item has the neutral icon and tag',
                await ctx.page.evaluate<boolean>(`(() => {
                    const row = ${item}.closest('.ant-timeline-item');
                    return Boolean(row?.querySelector('[aria-label="file-unknown"]')) &&
                        row.querySelector('.history-item__tag')?.textContent === 'Document';
                })()`),
            );

            await ctx.page.clickElement(item, 'the history item of an unknown type');
            await waitFor(
                ctx,
                `document.querySelector('.ant-message')?.textContent.includes(${JSON.stringify(UNSUPPORTED_MESSAGE)})`,
                'the newer-version message',
                5000,
            );
            await ctx.shot('message');
            ctx.check(
                'no tab is opened for it',
                (await ctx.page.evaluate<number>(tabCount)) === tabsBefore,
            );
        } finally {
            await ctx.page.open();
        }
    },
};

export const forwardCompatCases: E2eCase[] = [
    bookPackUpdate,
    bookPackDownloadNotice,
    unknownDocumentType,
];
