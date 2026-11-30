import { padClip } from '../docs-app';
import { closeModals, OPEN_MODAL, openSidebarTab, showReading, waitForModal } from './navigation';
import type { Shot } from './types';
import { uiText } from './ui-text';

interface AvailableLanguage {
    code: string;
    language: string;
    enLanguage: string;
}

export const setupShots: Shot[] = [
    {
        name: 'first-start-language-manager',
        beforeSetup: true,
        async run(ctx) {
            const { app } = ctx;
            await waitForModal(app, 'the first-start language window');
            const languages = await app.evaluate<AvailableLanguage[]>(
                'window.api.languages.getAvailable()',
            );
            const language = languages.find((item) => item.code === app.lang);
            if (!language) throw new Error(`${app.lang} is not offered for download`);
            await app.stageLanguageArchive();
            const row = `[...${OPEN_MODAL}.querySelectorAll('*')].filter((el) => el.querySelector?.('button') && el.innerText?.startsWith(${JSON.stringify(language.language)})).at(-1)`;
            await app.evaluate(`${row}.scrollIntoView({ block: 'center' })`);
            await app.settle(400);
            await app.click(
                `${row}.querySelector('button')`,
                `the download button of ${language.language}`,
            );
            await app.waitFor(
                `${OPEN_MODAL}?.querySelector('.anticon-check-circle')`,
                'the installed language',
                600_000,
            );
            await app.evaluate(
                `[...${OPEN_MODAL}.querySelectorAll('*')].forEach((el) => { if (el.scrollHeight > el.clientHeight) el.scrollTop = 0; })`,
            );
            await app.waitFor(
                `!document.querySelector('.ant-message-notice')`,
                'the message to fade',
                15_000,
            );
            await app.moveMouseAway();
            await app.settle(500);
            return padClip(await app.boxOf(OPEN_MODAL, 'the window'), 40);
        },
    },
    {
        name: 'languages-manager',
        async run(ctx) {
            const { app } = ctx;
            await showReading(app);
            await openSidebarTab(app, 0);
            await app.click(
                `document.querySelector('.anticon-global')?.closest('button')`,
                'the library language button',
            );
            await waitForModal(app, 'the language manager');
            await app.waitFor(
                `${OPEN_MODAL}?.innerText.includes(${JSON.stringify(uiText(ctx.content.lang, 'Actif'))})`,
                'the active language',
            );
            return padClip(await app.boxOf(OPEN_MODAL, 'the window'), 40);
        },
        async cleanup(ctx) {
            await closeModals(ctx.app);
        },
    },
];
