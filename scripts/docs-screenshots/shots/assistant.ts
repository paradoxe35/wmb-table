import { byText, padClip, type DocsApp } from '../docs-app';
import { expandLeftMenu, MENU, openTool } from './navigation';
import type { Shot, ShotContext } from './types';

const INPUT = `document.querySelector('textarea.ai-chat__input-textarea')`;
const STOP = `document.querySelector('button.ai-chat__stop-button')`;
const LAST_ANSWER = `[...document.querySelectorAll('.ai-chat__bubble--assistant')].at(-1)`;

interface Conversation {
    id: string;
    title: string;
}

async function conversations(app: DocsApp): Promise<Conversation[]> {
    const page = await app.evaluate<{ conversations: Conversation[] }>(
        'window.api.ai.getConversationsPage({ limit: 50 })',
    );
    return page.conversations;
}

/** Earlier conversations, so the list on the left looks like a few weeks of use. */
async function seedEarlierConversations(ctx: ShotContext): Promise<void> {
    const existing = (await conversations(ctx.app)).map((item) => item.title);
    for (const title of ctx.content.chat.otherTitles) {
        if (existing.includes(title)) continue;
        await ctx.app.evaluate(
            `window.api.ai.createConversation({ title: ${JSON.stringify(title)} })`,
        );
    }
}

async function askQuestion(ctx: ShotContext): Promise<void> {
    const { app, content } = ctx;
    await seedEarlierConversations(ctx);
    await app.reload();
    await openTool(app, 'ai-chat');
    await app.click(
        `document.querySelector('button.ai-chat__new-conversation')`,
        'new conversation',
    );
    await app.waitFor(`!document.querySelector('.ai-chat__bubble')`, 'an empty conversation');
    await app.click(INPUT, 'the question field');
    await app.typeText(content.chat.question);
    await app.pressKey('Enter', 'Enter', 13);
    await app.waitFor(STOP, 'the answer to start', 30_000);
}

/** The finished study conversation, open, under the title a reader would give it. */
async function openFinishedConversation(ctx: ShotContext): Promise<void> {
    const { app, content } = ctx;
    let study = (await conversations(app)).find((item) => item.title === content.chat.title);
    if (!study) {
        if (!(await app.exists(STOP))) await askQuestion(ctx);
        await app.waitFor(`!${STOP}`, 'the answer to finish', 120_000);
        const [latest] = await conversations(app);
        await app.evaluate(
            `window.api.ai.renameConversation(${JSON.stringify(latest.id)}, ${JSON.stringify(content.chat.title)})`,
        );
        study = { ...latest, title: content.chat.title };
        await app.reload();
    }
    await openTool(app, 'ai-chat');
    await app.click(byText('.ai-chat__conv-title', content.chat.title), 'the study conversation');
    await app.waitFor(
        `${LAST_ANSWER}?.querySelector('.ai-reference-tag')`,
        'the answer with references',
    );
    await app.settle(800);
}

export const assistantShots: Shot[] = [
    {
        name: 'ai-chat-tool-results',
        async run(ctx) {
            const { app } = ctx;
            await openTool(app, 'ai-chat');
            await askQuestion(ctx);
            await app.waitFor(
                `${LAST_ANSWER}?.querySelector('.ai-chat__tool-results') && (${LAST_ANSWER}.querySelector('.ai-chat__bubble-content')?.innerText.length ?? 0) > 420`,
                'the answer being written with its tool tags',
                120_000,
            );
            const more = `${LAST_ANSWER}.querySelector('.ai-chat__tool-results-more')`;
            if (await app.exists(more)) await app.click(more, 'the other tags');
            await app.settle(200);
            const answer = await app.boxOf(LAST_ANSWER, 'the answer');
            return padClip(
                { ...answer, y: Math.max(88, answer.y - 110), height: answer.height + 110 },
                16,
            );
        },
    },
    {
        name: 'ai-chat-main-screen',
        async run(ctx) {
            await openFinishedConversation(ctx);
        },
    },
    {
        name: 'ai-chat-reference-links',
        async run(ctx) {
            const { app } = ctx;
            await openFinishedConversation(ctx);
            const answer = await app.boxOf(LAST_ANSWER, 'the answer');
            return {
                x: answer.x - 16,
                y: answer.y - 6,
                width: answer.width + 32,
                height: answer.height + 22,
            };
        },
    },
    {
        name: 'ai-chat-sidebar-entry',
        async run(ctx) {
            const { app } = ctx;
            await openFinishedConversation(ctx);
            await expandLeftMenu(app);
            const menu = await app.boxOf(MENU('ai-chat'), 'the Assistant entry');
            return padClip({ x: 0, y: 64, width: 520, height: menu.y + menu.height - 64 + 120 }, 0);
        },
    },
];
