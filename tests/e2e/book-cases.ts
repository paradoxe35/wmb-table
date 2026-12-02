import { lastAssistantText, type CaseContext, type E2eCase } from './case-runner';
import { readAppState, runThenRestore } from './books-ui-cases';
import { crossEditionLink, missingChapterLink, unplaceableLink } from './mock-llm/book-scenarios';

const BOOK_LINK = /^wmb:\/\/book\/\d+\/en\/\d+\/\d+$/;

const books: E2eCase = {
    name: 'books',
    englishBooksOnly: true,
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
    pending: boolean;
    ariaLabel: string;
}

const READ_CHIPS = `[...document.querySelectorAll('.ai-chat__bubble .ai-reference-tag')].map((tag) => ({
    href: tag.dataset.href ?? '',
    text: tag.innerText.trim(),
    disabled: tag.getAttribute('aria-disabled') === 'true' && tag.getAttribute('aria-busy') !== 'true',
    pending: tag.getAttribute('aria-busy') === 'true',
    ariaLabel: tag.getAttribute('aria-label') ?? '',
}))`;

const ACTIVE_TAB = `(() => {
    const tab = document.querySelector('.chrome-tab[data-active="true"]');
    return tab ? { title: tab.querySelector('.chrome-tab-title')?.textContent ?? '', tooltip: tab.title } : null;
})()`;

const ACTIVE_TAB_MARKER = `document.querySelector('.chrome-tab[data-active="true"] .chrome-tab-book-marker')?.textContent ?? ''`;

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

/** What the chips must show and open, in a library with or without the French books. */
interface LibraryExpectations {
    message: string;
    lineLink: RegExp;
    lineLabel: RegExp;
    chapterSeven: { href: string; label: string };
    sardisTab: RegExp;
    brokenLink: string;
    unplaceableLink: string;
    crossLink: string | null;
    bible: string;
    stoneLink: RegExp;
    stoneTab: RegExp;
}

const ENGLISH_BOOKS: LibraryExpectations = {
    message: 'Points essentiels de l’âge de Sardes ? #scenario:book-links',
    lineLink: /^wmb:\/\/book\/1\/en\/7\/\d+$/,
    lineLabel: /^An Exposition Of The Seven Church Ages, pp?\. \d+/,
    chapterSeven: {
        href: 'wmb://book/1/en/7',
        label: 'An Exposition Of The Seven Church Ages, Chapter 7',
    },
    sardisTab: /Sardisean/,
    brokenLink: missingChapterLink('en'),
    unplaceableLink: unplaceableLink('en'),
    crossLink: null,
    bible: 'kjv',
    stoneLink: /^wmb:\/\/book\/2\/en\/5\/\d+$/,
    stoneTab: /^6$/,
};

/** The owner's case: a French library, the broken link written in English. */
const FRENCH_BOOKS: LibraryExpectations = {
    message:
        'Quels sont les points essentiels de l’âge de Sardes ? #scenario:book-links #lang=fr #bible=lsg #broken=en #cross=en #stone=225',
    lineLink: /^wmb:\/\/book\/1\/fr\/7\/\d+$/,
    lineLabel: /^Exposé Des Sept Âges De L’Église, pp?\. \d+/,
    chapterSeven: {
        href: 'wmb://book/1/fr/7',
        label: 'Exposé Des Sept Âges De L’Église, Chapitre 7',
    },
    sardisTab: /Sardes/,
    brokenLink: missingChapterLink('en'),
    unplaceableLink: unplaceableLink('fr'),
    crossLink: crossEditionLink('en'),
    bible: 'lsg',
    stoneLink: /^wmb:\/\/book\/2\/fr\/225\/\d+$/,
    stoneTab: /^101B$/,
};

async function libraryExpectations(ctx: CaseContext): Promise<LibraryExpectations> {
    const language = await ctx.page.evaluate<string | null>('window.api.app.getContentLanguage()');
    return language === 'fr' ? FRENCH_BOOKS : ENGLISH_BOOKS;
}

async function checkDisabledChip(ctx: CaseContext, href: string): Promise<void> {
    const tabsBefore = await ctx.page.evaluate<string[]>(TAB_TITLES);
    await ctx.page.open();
    await ctx.page.clickElement(
        `[...document.querySelectorAll('.ai-reference-tag')].find((tag) => tag.dataset.href === ${JSON.stringify(href)})`,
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
}

async function checkBookLinks(ctx: CaseContext, expected: LibraryExpectations): Promise<void> {
    await ctx.page.send(expected.message);
    const final = await ctx.waitForRunEnd();
    const answer = lastAssistantText(final);
    ctx.check('the answer is shown in full', answer.includes('MOCK-BOOK-LINKS-DONE'), {
        answer: answer.slice(-300),
    });
    const chips = await poll<ChipFact[]>(ctx, READ_CHIPS, (value) =>
        value.every((chip) => !chip.pending),
    );
    await ctx.shot('answer');

    const [line, repaired, unplaceable, ...rest] = chips;
    const cross = expected.crossLink ? rest.shift() : undefined;
    const [bible, sermon, stone] = rest;
    ctx.check(
        'the answer shows a chip for every reference',
        chips.length === (expected.crossLink ? 7 : 6),
        chips,
    );
    ctx.check(
        'the Building Stone chip keeps the link the tool gave',
        expected.stoneLink.test(stone?.href ?? ''),
        stone,
    );
    ctx.check(
        'the copied book link keeps its target and is cited like the app cites it',
        expected.lineLink.test(line?.href ?? '') && expected.lineLabel.test(line?.text ?? ''),
        line,
    );
    ctx.check(
        'the owner’s link to chapter 13 is repaired to the Sardis chapter its label names',
        repaired?.href === expected.chapterSeven.href &&
            repaired.text === expected.chapterSeven.label &&
            !repaired.disabled,
        repaired,
    );
    ctx.check(
        'a link the catalogue cannot place is a disabled chip that says why',
        unplaceable?.href === expected.unplaceableLink &&
            unplaceable.disabled &&
            unplaceable.text === 'p. 91' &&
            unplaceable.ariaLabel.startsWith('p. 91 ('),
        unplaceable,
    );
    if (expected.crossLink) {
        ctx.check(
            'a valid link into the English edition opens the French edition at the chapter start',
            cross?.href === expected.chapterSeven.href &&
                cross.text === expected.chapterSeven.label,
            cross,
        );
    }
    ctx.check(
        'no chip points at the missing chapter any more',
        !chips.some((chip) => chip.href === expected.brokenLink),
        chips,
    );
    ctx.check(
        'the Bible and sermon chips keep the links the tools gave',
        new RegExp(`^wmb://bible/66N/3/1/${expected.bible}/`).test(bible?.href ?? '') &&
            /^wmb:\/\/sermon\/[^/]+\/[^/]+\/\d+\/2$/.test(sermon?.href ?? ''),
        { bible, sermon },
    );
    if (!line || !repaired || !bible || !sermon) return;

    const lineIndex = Number(line.href.split('/').at(-1));
    const isSardis = (title: string) => expected.sardisTab.test(title);
    const lineTab = await openChip(ctx, line, 'book-line', isSardis);
    ctx.check('the book chip opens the Sardis chapter', isSardis(lineTab?.title ?? ''), lineTab);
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
    await checkDisabledChip(ctx, expected.unplaceableLink);

    const isRevelationThree = (title: string) => title.startsWith(`${bible.text.split(' ')[0]} 3 `);
    const bibleTab = await openChip(ctx, bible, 'bible', isRevelationThree);
    ctx.check(
        'the Bible chip opens Revelation 3',
        isRevelationThree(bibleTab?.title ?? ''),
        bibleTab,
    );
    ctx.check('the Bible chip marks verse 1', await poll<boolean>(ctx, blinks(1), Boolean, 3000));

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
    if (!stone) return;

    const stoneLine = Number(stone.href.split('/').at(-1));
    await openChip(ctx, stone, 'stone', () => true);
    const marker = await poll<string>(ctx, ACTIVE_TAB_MARKER, (value) =>
        expected.stoneTab.test(value),
    );
    ctx.check('the Stone chip opens that very Stone', expected.stoneTab.test(marker), marker);
    ctx.check(
        `the Stone chip marks line ${stoneLine}`,
        await poll<boolean>(ctx, blinks(stoneLine), Boolean, 3000),
    );
}

const bookLinks: E2eCase = {
    name: 'book-links',
    description:
        'Book, Bible and sermon chips of an answer open the right tab and line; broken book links are repaired or disabled',
    async run(ctx) {
        const before = await readAppState(ctx);
        const expected = await libraryExpectations(ctx);
        await runThenRestore(ctx, before, () => checkBookLinks(ctx, expected));
    },
};

export const bookCases: E2eCase[] = [books, bookLinks];
