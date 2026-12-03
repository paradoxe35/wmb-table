import { byText, padClip, VIEWPORT, type Clip, type DocsApp } from '../docs-app';
import { enableStudyAssistant } from '../prepare';
import { around, openTool } from './navigation';
import type { Shot, ShotContext, ShotImages } from './types';
import { uiText } from './ui-text';

const OPEN_SELECT = `document.querySelector('.ant-select-dropdown:not(.ant-select-dropdown-hidden)')`;
const OPEN_TABS_MENU = `document.querySelector('.ant-tabs-dropdown:not(.ant-tabs-dropdown-hidden)')`;
const SETTINGS_PAGE = `document.querySelector('.settings-page')`;
const SCROLLER = `document.querySelector('.settings__option__content')`;
const FIRST_SELECT = `[...document.querySelectorAll('.settings-page .ant-select')].find((el) => el.getBoundingClientRect().width > 0)`;
const AI_PROVIDER_FIELD = `document.querySelector('.ant-select:has(#ai-active-provider)')`;

export async function openSettingsTab(app: DocsApp, key: string): Promise<void> {
    await openTool(app, 'settings');
    await app.waitFor(
        `(() => {
            const tab = document.querySelector('.settings-page__tabs [data-node-key="${key}"] .ant-tabs-tab-btn');
            tab?.click();
            return Boolean(tab);
        })()`,
        `the ${key} tab`,
    );
    await app.waitFor(
        `document.querySelector('.settings-page__tabs [data-node-key="${key}"].ant-tabs-tab-active')`,
        `the ${key} tab`,
    );
    await app.evaluate(`${SCROLLER}?.scrollTo(0, 0)`);
    await app.settle(700);
}

/** The settings page, from its title down to `bottom` (the end of its content by default). */
export async function settingsClip(app: DocsApp, bottom?: number): Promise<Clip> {
    const page = await app.boxOf(SETTINGS_PAGE, 'the settings page');
    const end = bottom ?? Math.min(page.y + page.height, 900);
    return padClip({ x: page.x, y: page.y, width: page.width, height: end - page.y }, 24);
}

/**
 * A settings tab taller than the window, in one picture: the window is made taller for the
 * capture only, so nothing is cut or stitched.
 */
async function wholeSettingsTab(app: DocsApp): Promise<Clip | ShotImages> {
    const extra = await app.evaluate<number>(`${SCROLLER}.scrollHeight - ${SCROLLER}.clientHeight`);
    if (extra <= 0) return settingsClip(app);
    await app.setViewport(VIEWPORT.height + extra);
    await app.settle(600);
    try {
        const page = await app.boxOf(SETTINGS_PAGE, 'the settings page');
        const image = await app.screenshot(
            padClip({ x: page.x, y: page.y, width: page.width, height: page.height }, 24),
        );
        return { images: [image], whiteMargin: false };
    } finally {
        await app.setViewport();
        await app.settle(300);
    }
}

async function selectDropdownClip(app: DocsApp, field: string): Promise<Clip> {
    const page = await app.boxOf(SETTINGS_PAGE, 'the settings page');
    const list = await app.boxOf(OPEN_SELECT, 'the list');
    const anchor = await app.boxOf(field, 'the field');
    const top = Math.max(page.y, anchor.y - 140);
    return padClip(
        { x: page.x, y: top, width: page.width, height: list.y + list.height - top },
        24,
    );
}

/**
 * The provider screenshots show a reader's own choice, so the study assistant used by the chat
 * screenshots is set aside and a built-in provider is chosen, with no key.
 */
async function chooseBuiltInProvider(ctx: ShotContext, provider: string): Promise<void> {
    await ctx.app.evaluate(
        `window.api.ai.updateSettings(${JSON.stringify({
            enabled: true,
            activeProvider: provider,
            customProviders: [],
        })})`,
    );
    await ctx.app.reload();
    await openSettingsTab(ctx.app, 'ai');
}

async function restoreStudyAssistant(ctx: ShotContext): Promise<void> {
    await ctx.app.pressEscape();
    await enableStudyAssistant(ctx.app, ctx.mockBaseUrl);
    await ctx.app.reload();
}

/** From the active provider field down to the end of the chosen provider's own settings. */
async function providerClip(ctx: ShotContext): Promise<Clip> {
    const test = byText('.settings-page button', uiText(ctx.content.lang, 'Tester la connexion'));
    return around(
        ctx.app,
        [`${AI_PROVIDER_FIELD}?.closest('.ant-card')`, `${test}?.closest('.ant-card')`],
        24,
    );
}

export const settingsShots: Shot[] = [
    {
        name: 'settings-overview-page',
        async run(ctx) {
            const { app } = ctx;
            await openSettingsTab(app, 'general');
            const more = `document.querySelector('.settings-page__tabs > .ant-tabs-nav .ant-tabs-nav-more')`;
            if (!(await app.exists(`${more} && ${more}.getBoundingClientRect().width > 0`))) {
                return settingsClip(app);
            }
            await app.hover(more, 'the more tabs button');
            await app.waitFor(OPEN_TABS_MENU, 'the other tabs');
            await app.settle(400);
            return around(app, [SETTINGS_PAGE, OPEN_TABS_MENU], 24);
        },
        async cleanup(ctx) {
            await ctx.app.moveMouseAway();
            await ctx.app.settle(400);
        },
    },
    {
        name: 'settings-general-tab',
        async run(ctx) {
            await openSettingsTab(ctx.app, 'general');
            return settingsClip(ctx.app);
        },
    },
    {
        name: 'settings-document-view-tab',
        async run(ctx) {
            await openSettingsTab(ctx.app, 'documentView');
            return settingsClip(ctx.app);
        },
    },
    {
        name: 'settings-assistant-tab',
        async run(ctx) {
            await chooseBuiltInProvider(ctx, 'ollama');
            return wholeSettingsTab(ctx.app);
        },
        cleanup: restoreStudyAssistant,
    },
    {
        name: 'settings-assistant-provider-selector',
        async run(ctx) {
            const { app } = ctx;
            await chooseBuiltInProvider(ctx, 'openrouter');
            await app.click(AI_PROVIDER_FIELD, 'the provider field');
            await app.waitFor(OPEN_SELECT, 'the providers');
            await app.settle(400);
            return selectDropdownClip(app, AI_PROVIDER_FIELD);
        },
        cleanup: restoreStudyAssistant,
    },
    {
        name: 'settings-assistant-cloud-provider',
        async run(ctx) {
            await chooseBuiltInProvider(ctx, 'openrouter');
            return providerClip(ctx);
        },
        cleanup: restoreStudyAssistant,
    },
    {
        name: 'settings-assistant-local-models',
        async run(ctx) {
            await chooseBuiltInProvider(ctx, 'ollama');
            return providerClip(ctx);
        },
        cleanup: restoreStudyAssistant,
    },
    {
        name: 'settings-tts-tab',
        async run(ctx) {
            await openSettingsTab(ctx.app, 'tts');
            return wholeSettingsTab(ctx.app);
        },
    },
    {
        name: 'settings-tts-provider-list',
        async run(ctx) {
            const { app } = ctx;
            await openSettingsTab(app, 'tts');
            await app.click(FIRST_SELECT, 'the voice provider field');
            await app.waitFor(OPEN_SELECT, 'the providers');
            await app.settle(400);
            return selectDropdownClip(app, FIRST_SELECT);
        },
        async cleanup(ctx) {
            await ctx.app.pressEscape();
        },
    },
    {
        name: 'settings-backup-tab',
        async run(ctx) {
            await openSettingsTab(ctx.app, 'backup');
            return settingsClip(ctx.app);
        },
    },
];
