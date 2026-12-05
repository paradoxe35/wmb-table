import type { CaseContext, E2eCase } from './case-runner';

const CORPUS_SELECT = `document.querySelector('.search-corpus-select')`;
const SEARCH_INPUT = `document.querySelector('.search-input-container input')`;
const visibleOption = (label: string) =>
    `[...document.querySelectorAll('.ant-select-item-option')].find((o) => o.innerText.trim() === ${JSON.stringify(label)} && o.getBoundingClientRect().width > 0)`;

const pause = (ctx: CaseContext, ms: number) =>
    ctx.page.evaluate(`new Promise((resolve) => setTimeout(resolve, ${ms}))`);

async function openMenu(ctx: CaseContext, key: string): Promise<void> {
    await ctx.page.clickElement(
        `document.querySelector('[data-menu-id$="-${key}"]')`,
        `the ${key} menu item`,
    );
    await pause(ctx, 500);
}

async function chosenCorpus(ctx: CaseContext): Promise<string> {
    return ctx.page.evaluate<string>(`${CORPUS_SELECT}?.innerText.trim() ?? ''`);
}

async function listedCorpora(ctx: CaseContext): Promise<string[]> {
    await ctx.page.clickElement(CORPUS_SELECT, 'the corpus select');
    await pause(ctx, 400);
    return ctx.page.evaluate<string[]>(
        `[...document.querySelectorAll('.ant-select-item-option')].filter((o) => o.getBoundingClientRect().width > 0).map((o) => o.innerText.trim())`,
    );
}

async function chooseCorpus(ctx: CaseContext, label: string): Promise<void> {
    for (let attempt = 0; attempt < 4 && (await chosenCorpus(ctx)) !== label; attempt++) {
        if (!(await ctx.page.evaluate<boolean>(`Boolean(${visibleOption(label)})`))) {
            await ctx.page.clickElement(CORPUS_SELECT, 'the corpus select');
            await pause(ctx, 400);
        }
        await ctx.page.clickElement(visibleOption(label), `the "${label}" corpus`);
        await pause(ctx, 400);
    }
}

async function search(ctx: CaseContext, text: string): Promise<void> {
    await ctx.page.evaluate(
        `(() => { const input = ${SEARCH_INPUT}; input.focus(); input.select(); })()`,
    );
    await ctx.page.insertText(text);
    await ctx.page.clickElement(
        `document.querySelector('.search-input-container .ant-input-search-btn')`,
        'the search button',
    );
    await pause(ctx, 2500);
}

const readResults = (ctx: CaseContext) =>
    ctx.page.evaluate<{ rows: number; noBible: boolean; packHint: boolean; summary: string }>(`({
        rows: document.querySelectorAll('.search-snippet-row').length,
        noBible: document.body.innerText.includes('Téléchargez une version de la Bible'),
        packHint: document.body.innerText.includes('Texte des livres non téléchargé'),
        summary: document.querySelector('.option-page-layout .mt-2.flex-center')?.innerText ?? '',
    })`);

const searchCorpus: E2eCase = {
    name: 'search-corpus',
    description:
        'The search panel searches sermons, the Bible or books; a Bible hit opens its chapter',
    async run(ctx) {
        try {
            await openMenu(ctx, 'search');
            const corpora = await listedCorpora(ctx);
            ctx.check(
                'the corpus select lists sermons, the Bible and books',
                ['Prédications', 'Bible', 'Livres'].every((label) => corpora.includes(label)),
                corpora,
            );
            ctx.check(
                'sermons are searched by default',
                (await chosenCorpus(ctx)) === 'Prédications',
            );

            await chooseCorpus(ctx, 'Bible');
            await search(ctx, 'Jesus');
            const bible = await readResults(ctx);
            ctx.check(
                'the Bible search lists verses or says no Bible is installed',
                bible.rows > 0 || bible.noBible,
                bible,
            );
            await ctx.shot('bible');
            if (bible.rows > 0) {
                await ctx.page.clickElement(
                    `document.querySelector('.search-snippet-row')`,
                    'the first verse',
                );
                const bar = await ctx.page.evaluate<string>(
                    `new Promise((resolve) => setTimeout(() => resolve(document.querySelector('.inline-search-bar, [class*="search-bar"]')?.innerText ?? ''), 2500))`,
                );
                ctx.check(
                    'the verse opens in its chapter with the search bar on the match',
                    bar.includes('¶'),
                    bar,
                );
                await ctx.shot('bible-open');
                await openMenu(ctx, 'search');
            }

            await chooseCorpus(ctx, 'Livres');
            await search(ctx, 'Jesus');
            const books = await readResults(ctx);
            ctx.check(
                'the book search lists chapters or says which pack to download',
                books.rows > 0 || books.packHint,
                books,
            );
            await ctx.shot('books');

            await openMenu(ctx, 'history');
            await openMenu(ctx, 'search');
            ctx.check(
                'the chosen corpus stays when the panel opens again',
                (await chosenCorpus(ctx)) === 'Livres',
                await chosenCorpus(ctx),
            );
        } finally {
            await openMenu(ctx, 'search');
            await chooseCorpus(ctx, 'Prédications');
            await ctx.page.open();
        }
    },
};

export const searchCorpusCases: E2eCase[] = [searchCorpus];
