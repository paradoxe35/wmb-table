import { lastAssistantText, type CaseContext, type E2eCase } from './case-runner';
import { missingChapterLink, unplaceableLink } from './mock-llm/book-scenarios';

const MISSING_CHAPTER_LINK = missingChapterLink('en');
const UNPLACEABLE_LINK = unplaceableLink('en');

const BOOK_LINK = /^wmb:\/\/book\/\d+\/en\/\d+\/\d+$/;

const books: E2eCase = {
    name: 'books',
    description:
        'searchBooks then getBookContent on the seeded English pack, cited with a book link',
    async run(ctx) {
        await ctx.page.send('Que disent les livres de la révélation ? #scenario:books');
        const final = await ctx.waitForRunEnd();
        await ctx.shot('done');

        const answer = lastAssistantText(final);
        ctx.check('the answer is shown in full', answer.includes('MOCK-BOOKS-DONE'), {
            answer: answer.slice(-200),
        });
        ctx.check('no error banner', final.errorAlerts.length === 0, final.errorAlerts);
        for (const label of ['Recherche dans les livres', 'Lecture du livre']) {
            ctx.check(
                `the "${label}" tool tag was shown during the run`,
                ctx.everSeen((facts) => facts.toolTags.some((tag) => tag.includes(label))),
            );
        }

        const links = await ctx.page.evaluate<string[]>(
            `[...document.querySelectorAll('.ai-reference-tag')].map((tag) => tag.dataset.href)`,
        );
        ctx.check(
            'the citation is a clickable book reference',
            links.some((link) => BOOK_LINK.test(link)),
            links,
        );

        const requests = ctx.requests().filter((request) => request.scenario === 'books');
        ctx.check(
            'the model was called three times (search, read, answer)',
            requests.length === 3,
            requests.length,
        );
    },
};

interface ChipFact {
    href: string;
    text: string;
    disabled: boolean;
}

const READ_CHIPS = `[...document.querySelectorAll('.ai-chat__bubble .ai-reference-tag')].map((tag) => ({
    href: tag.dataset.href ?? '',
    text: tag.innerText.trim(),
    disabled: tag.getAttribute('aria-disabled') === 'true',
}))`;

const ACTIVE_TAB = `(() => {
    const tab = document.querySelector('.chrome-tab[data-active="true"]');
    return tab ? { title: tab.querySelector('.chrome-tab-title')?.textContent ?? '', tooltip: tab.title } : null;
})()`;

const TAB_TITLES = `[...document.querySelectorAll('.chrome-tab .chrome-tab-title')].map((title) => title.textContent)`;

async function poll<T>(
    ctx: CaseContext,
    expression: string,
    accept: (value: T) => boolean,
    timeoutMs = 10_000,
): Promise<T> {
    const deadline = Date.now() + timeoutMs;
    let value = await ctx.page.evaluate<T>(expression);
    while (!accept(value) && Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 150));
        value = await ctx.page.evaluate<T>(expression);
    }
    return value;
}

const blinks = (index: number) =>
    `Boolean(document.querySelector('.paragraph-highlight-blink[data-paragraph-index="${index}"]'))`;

/** Clicks the chip from the chat and waits until the active tab is the one `opened` expects. */
async function openChip(
    ctx: CaseContext,
    chip: ChipFact,
    name: string,
    opened: (title: string) => boolean,
): Promise<{ title: string; tooltip: string } | null> {
    await ctx.page.open();
    await ctx.page.clickElement(
        `[...document.querySelectorAll('.ai-chat__bubble .ai-reference-tag')].find((tag) => tag.dataset.href === ${JSON.stringify(chip.href)})`,
        `the "${chip.text}" reference`,
    );
    const tab = await poll<{ title: string; tooltip: string } | null>(
        ctx,
        ACTIVE_TAB,
        (value) => value !== null && opened(value.title),
    );
    await new Promise((resolve) => setTimeout(resolve, 600));
    await ctx.shot(`opened-${name}`);
    return tab;
}

const bookLinks: E2eCase = {
    name: 'book-links',
    description:
        'Book, Bible and sermon chips of an answer open the right tab and line; broken book links are repaired or disabled',
    async run(ctx) {
        await ctx.page.send('Points essentiels de l’âge de Sardes ? #scenario:book-links');
        const final = await ctx.waitForRunEnd();
        const answer = lastAssistantText(final);
        ctx.check('the answer is shown in full', answer.includes('MOCK-BOOK-LINKS-DONE'), {
            answer: answer.slice(-300),
        });
        const chips = await poll<ChipFact[]>(ctx, READ_CHIPS, (value) =>
            value.some((chip) => chip.href === 'wmb://book/1/en/7'),
        );
        await ctx.shot('answer');

        const [line, repaired, unplaceable, bible, sermon] = chips;
        ctx.check('the answer shows five reference chips', chips.length === 5, chips);
        ctx.check(
            'the copied book link keeps its target and is cited like the app cites it',
            /^wmb:\/\/book\/1\/en\/7\/\d+$/.test(line?.href ?? '') &&
                /^An Exposition Of The Seven Church Ages, pp?\. \d+/.test(line?.text ?? ''),
            line,
        );
        ctx.check(
            'the link to chapter 13 is repaired to the Sardis chapter named in its label',
            repaired?.href === 'wmb://book/1/en/7' &&
                repaired.text === 'An Exposition Of The Seven Church Ages, Chapter 7' &&
                !repaired.disabled,
            repaired,
        );
        ctx.check(
            'a link the catalogue cannot place is a disabled chip with the model text',
            unplaceable?.href === UNPLACEABLE_LINK &&
                unplaceable.disabled &&
                unplaceable.text === 'p. 91',
            unplaceable,
        );
        ctx.check(
            'no chip points at the missing chapter any more',
            !chips.some((chip) => chip.href === MISSING_CHAPTER_LINK),
            chips,
        );
        ctx.check(
            'the Bible and sermon chips keep the links the tools gave',
            /^wmb:\/\/bible\/66N\/3\/1\/kjv\//.test(bible?.href ?? '') &&
                /^wmb:\/\/sermon\/[^/]+\/[^/]+\/\d+\/2$/.test(sermon?.href ?? ''),
            { bible, sermon },
        );
        if (chips.length !== 5) return;

        const lineIndex = Number(line.href.split('/').at(-1));
        const isSardis = (title: string) => /Sardisean/.test(title);
        const lineTab = await openChip(ctx, line, 'book-line', isSardis);
        ctx.check(
            'the book chip opens the Sardis chapter',
            isSardis(lineTab?.title ?? ''),
            lineTab,
        );
        ctx.check(
            `the book chip marks line ${lineIndex}`,
            await poll<boolean>(ctx, blinks(lineIndex), Boolean, 3000),
        );

        const repairedTab = await openChip(ctx, repaired, 'book-repaired', isSardis);
        ctx.check(
            'the repaired chip opens the Sardis chapter too',
            isSardis(repairedTab?.title ?? ''),
            repairedTab,
        );

        const tabsBefore = await ctx.page.evaluate<string[]>(TAB_TITLES);
        await ctx.page.open();
        await ctx.page.clickElement(
            `[...document.querySelectorAll('.ai-reference-tag')].find((tag) => tag.dataset.href === ${JSON.stringify(UNPLACEABLE_LINK)})`,
            'the disabled reference',
        );
        await new Promise((resolve) => setTimeout(resolve, 800));
        const tabsAfter = await ctx.page.evaluate<string[]>(TAB_TITLES);
        ctx.check(
            'the disabled chip opens nothing and no "1:13" tab ever appears',
            tabsAfter.length === tabsBefore.length &&
                !tabsAfter.some((title) => /^\d+:\d+$/.test(title)),
            { tabsBefore, tabsAfter },
        );

        const isRevelationThree = (title: string) =>
            title.startsWith(`${bible.text.split(' ')[0]} 3 `);
        const bibleTab = await openChip(ctx, bible, 'bible', isRevelationThree);
        ctx.check(
            'the Bible chip opens Revelation 3',
            isRevelationThree(bibleTab?.title ?? ''),
            bibleTab,
        );
        ctx.check(
            'the Bible chip marks verse 1',
            await poll<boolean>(ctx, blinks(1), Boolean, 3000),
        );

        const sermonTitle = sermon.text.replace(/, §2$/, '').toLocaleLowerCase('tr');
        const isSermon = (title: string) => title.toLocaleLowerCase('tr').startsWith(sermonTitle);
        const sermonTab = await openChip(ctx, sermon, 'sermon', isSermon);
        ctx.check('the sermon chip opens the sermon', isSermon(sermonTab?.title ?? ''), {
            sermonTab,
            sermon,
        });
        ctx.check(
            'the sermon chip marks paragraph 2',
            await poll<boolean>(ctx, blinks(2), Boolean, 3000),
        );
        await ctx.page.open();
    },
};

export const bookCases: E2eCase[] = [books, bookLinks];
