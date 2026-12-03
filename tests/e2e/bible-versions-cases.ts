import type { CaseContext, E2eCase } from './case-runner';
import type { BibleVersionInfo } from '@shared/types';
import { readAppState, runThenRestore } from './books-ui-cases';

const SIDEBAR_TABS = `[...document.querySelectorAll('.panel__group .tab')]`;
const BIBLE_SIDEBAR_TAB = `${SIDEBAR_TABS}[1]`;
const RIGHT_COLUMN = `${SIDEBAR_TABS}[0]?.closest('.layout__sidebar')`;
const OTHER_VERSIONS_BUTTON = `[...(${RIGHT_COLUMN}?.querySelectorAll('button') ?? [])].find((b) => b.innerText.trim() === "Télécharger d'autres versions")`;
const OPEN_MODAL = `[...document.querySelectorAll('.ant-modal-wrap')].find((w) => w.querySelector('.bible-versions-modal') && getComputedStyle(w).display !== 'none')`;
const MODAL_ROWS = `[...(${OPEN_MODAL}?.querySelectorAll('.bible-versions-modal__row') ?? [])]`;
const rowOf = (name: string) =>
    `${MODAL_ROWS}.find((row) => row.innerText.split('\\n')[0].trim() === ${JSON.stringify(name)})`;
const ALL_INSTALLED = 'Toutes les versions bibliques de cette langue sont installées.';
const DOWNLOAD_TIMEOUT_MS = 600_000;

async function waitFor(ctx: CaseContext, expression: string, label: string, timeoutMs = 15_000) {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
        if (await ctx.page.evaluate<boolean>(`Boolean(${expression})`)) return;
        if (Date.now() > deadline) throw new Error(`Timed out waiting for ${label}`);
        await new Promise((resolve) => setTimeout(resolve, 150));
    }
}

interface BibleState {
    contentLanguage: string | null;
    active: BibleVersionInfo | null;
    versions: BibleVersionInfo[];
}

const readBibleState = (ctx: CaseContext) =>
    ctx.page.evaluate<BibleState>(`(async () => ({
        contentLanguage: await window.api.app.getContentLanguage(),
        active: await window.api.bible.getActiveVersion(),
        versions: await window.api.bible.getVersions(),
    }))()`);

const buttonShown = (ctx: CaseContext) =>
    ctx.page.evaluate<boolean>(`Boolean(${OTHER_VERSIONS_BUTTON})`);

async function openModal(ctx: CaseContext): Promise<void> {
    await ctx.page.clickElement(OTHER_VERSIONS_BUTTON, 'the other-versions button');
    await waitFor(ctx, MODAL_ROWS + '.length > 0', 'the Bible versions modal');
    await ctx.page.evaluate('new Promise((resolve) => setTimeout(resolve, 400))');
}

async function closeModal(ctx: CaseContext): Promise<void> {
    await ctx.page.clickElement(`${OPEN_MODAL}?.querySelector('.ant-modal-close')`, 'close');
    await waitFor(ctx, `!(${OPEN_MODAL})`, 'the modal to close');
}

async function shotSmallWindow(ctx: CaseContext, state: string): Promise<void> {
    await ctx.page.setViewport(820, 560);
    try {
        await ctx.shot(`${state}-small`);
    } finally {
        await ctx.page.resetViewport();
    }
}

const PROGRESS_OF = (name: string) => `${rowOf(name)}?.querySelector('[role="progressbar"]')`;

/** Downloads are quick, so poll without pauses and capture the first frame with a progress ring. */
async function downloadFromModal(
    ctx: CaseContext,
    version: BibleVersionInfo,
    shotName: string,
): Promise<boolean> {
    await ctx.page.clickElement(`${rowOf(version.name)}?.querySelector('button')`, version.name);
    const deadline = Date.now() + 10_000;
    while (Date.now() < deadline) {
        if (await ctx.page.evaluate<boolean>(`Boolean(${PROGRESS_OF(version.name)})`)) {
            await ctx.shotNow(shotName);
            return true;
        }
        if (
            await ctx.page.evaluate<boolean>(
                `${rowOf(version.name)}?.innerText.includes('Utiliser cette version')`,
            )
        ) {
            return false;
        }
    }
    return false;
}

const waitForFinished = (ctx: CaseContext, version: BibleVersionInfo) =>
    waitFor(
        ctx,
        `${rowOf(version.name)}?.innerText.includes('Utiliser cette version')`,
        `${version.name} to finish`,
        DOWNLOAD_TIMEOUT_MS,
    );

async function browseVersions(ctx: CaseContext): Promise<void> {
    ctx.check(
        'the left menu has no Bible page',
        await ctx.page.evaluate<boolean>(`!document.querySelector('[data-menu-id$="-bible"]')`),
    );
    await ctx.page.clickElement(BIBLE_SIDEBAR_TAB, 'the Bible sidebar tab');
    await waitFor(ctx, `${RIGHT_COLUMN}?.querySelector('.ant-select')`, 'the version select');

    const start = await readBibleState(ctx);
    const left = start.versions.filter((version) => !version.available);
    const inLibraryLanguage = start.active?.langCode === start.contentLanguage;
    ctx.check(
        'the other-versions button shows exactly when the active Bible is in the library language and versions are left',
        (await buttonShown(ctx)) === (inLibraryLanguage && left.length > 0),
        { active: start.active?.abbreviation, language: start.contentLanguage, left: left.length },
    );
    if (!inLibraryLanguage || left.length === 0) return;
    await ctx.shot('right-column-with-button');

    await openModal(ctx);
    const names = await ctx.page.evaluate<string[]>(
        `${MODAL_ROWS}.map((row) => row.innerText.split('\\n')[0].trim())`,
    );
    ctx.check(
        'the modal lists the versions still to download',
        JSON.stringify(names) === JSON.stringify(left.map((version) => version.name)),
        names,
    );
    ctx.check(
        'the modal is titled Versions bibliques',
        await ctx.page.evaluate<boolean>(
            `${OPEN_MODAL}?.querySelector('.ant-modal-title')?.innerText.trim() === 'Versions bibliques'`,
        ),
    );
    await ctx.shot('modal-versions-left');
    await shotSmallWindow(ctx, 'modal-versions-left');

    const [first, second, ...rest] = left;
    ctx.check(
        'the row shows its own progress while it downloads',
        await downloadFromModal(ctx, first, 'modal-downloading-light'),
    );
    const closedWhileDownloading = await ctx.page.evaluate<boolean>(
        `Boolean(${PROGRESS_OF(first.name)})`,
    );
    await closeModal(ctx);
    await waitFor(
        ctx,
        `(async () => (await window.api.bible.getVersions()).find((v) => v.abbreviation === ${JSON.stringify(first.abbreviation)})?.available)()`,
        `${first.name} to be installed with the modal closed`,
        DOWNLOAD_TIMEOUT_MS,
    );
    ctx.check('a download started in the modal finishes after the modal is closed', true, {
        closedWhileDownloading,
    });
    await openModal(ctx);
    await waitForFinished(ctx, first);
    const afterFirst = await readBibleState(ctx);
    ctx.check(
        'a finished download does not switch the Bible on its own',
        afterFirst.active?.abbreviation === start.active?.abbreviation,
        afterFirst.active,
    );
    await ctx.shot('modal-finished');

    await ctx.page.clickElement(
        `[...(${rowOf(first.name)}?.querySelectorAll('button') ?? [])].find((b) => b.innerText.includes('Utiliser cette version'))`,
        'use this version',
    );
    await waitFor(ctx, `${rowOf(first.name)}?.innerText.includes('Actif')`, 'the version active');
    ctx.check(
        'Utiliser cette version switches the Bible',
        (await readBibleState(ctx)).active?.abbreviation === first.abbreviation,
    );

    if (second) {
        await ctx.page.setTheme('dark');
        await downloadFromModal(ctx, second, 'modal-downloading-dark');
        await ctx.page.setTheme('light');
        await waitForFinished(ctx, second);
    }
    for (const [index, version] of rest.entries()) {
        await ctx.page.setViewport(820, 560);
        await downloadFromModal(ctx, version, `modal-downloading-small-${index}`);
        await ctx.page.resetViewport();
        await waitForFinished(ctx, version);
    }
    await waitFor(
        ctx,
        `${OPEN_MODAL}?.innerText.includes(${JSON.stringify(ALL_INSTALLED)})`,
        'the all-installed message',
    );
    await ctx.shot('modal-all-installed');
    await shotSmallWindow(ctx, 'modal-all-installed');
    await closeModal(ctx);
    ctx.check('the button is gone once every version is installed', !(await buttonShown(ctx)));
    await ctx.shot('right-column-without-button');

    if (start.active) {
        await ctx.page.evaluate(
            `window.api.bible.switchVersion(${JSON.stringify(start.active.abbreviation)})`,
        );
        await ctx.page.reload();
    }
}

const bibleVersions: E2eCase = {
    name: 'bible-versions',
    description:
        "The Bible tab's other-versions button opens the Versions bibliques modal; versions download there and the reader switches to them",
    async run(ctx) {
        const before = await readAppState(ctx);
        await runThenRestore(ctx, before, () => browseVersions(ctx));
    },
};

export const bibleVersionsCases: E2eCase[] = [bibleVersions];
