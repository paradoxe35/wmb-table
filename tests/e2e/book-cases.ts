import { lastAssistantText, type E2eCase } from './case-runner';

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

export const bookCases: E2eCase[] = [books];
