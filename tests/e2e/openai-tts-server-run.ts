import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { AppProcess } from './driver/app-process';
import { setUpApp } from './driver/app-setup';
import type { CdpSession } from './driver/cdp';
import { SettingsPage } from './driver/settings-page';
import { MOCK_MODEL_ID } from './mock-llm/scenario';
import { startMockLlmServer } from './mock-llm/server';
import { startMockTtsServer, type MockTtsServer } from './mock-tts/server';

/**
 * Live check of the OpenAI voice pointed at an OpenAI-compatible server: a sermon is read aloud
 * from the mock voice server, and the OpenAI settings are captured in each state, in French and
 * English, light and dark. Not part of `pnpm test:e2e`. Run after `pnpm build`:
 * node --import ./scripts/ts-aliases.mjs tests/e2e/openai-tts-server-run.ts [--out dir] [--cache-dir dir]
 */

const repoRoot = resolve(import.meta.dirname, '../..');
const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));
const READ_ALOUD = `[...document.querySelectorAll('button[aria-label]')].find((b) => b.getAttribute('aria-label') === 'Lire à voix haute')`;
const SPOKEN = `(() => {
    const marks = [...document.querySelectorAll('.tts-active-sentence')];
    return marks.length ? marks.map((m) => m.textContent).join('') : null;
})()`;
const OPENAI_CARD = `document.getElementById('tts-openai-base-url')?.closest('.ant-card')`;
const SERVER_KEY = 'server-secret';

type Theme = 'light' | 'dark';

class OpenAiServerRun {
    readonly results: { label: string; passed: boolean; details?: unknown }[] = [];

    private readonly cdp: CdpSession;
    private readonly outDir: string;

    constructor(cdp: CdpSession, outDir: string) {
        this.cdp = cdp;
        this.outDir = outDir;
    }

    check(label: string, passed: boolean, details?: unknown): void {
        this.results.push({ label, passed, details: passed ? undefined : details });
        console.log(
            `  ${passed ? 'ok  ' : 'FAIL'} ${label}${passed ? '' : ` ${JSON.stringify(details)}`}`,
        );
    }

    async shot(name: string): Promise<string> {
        const path = join(this.outDir, `${name}.png`);
        writeFileSync(path, await this.cdp.screenshot());
        return path;
    }

    async setOpenAi(openai: string, extra = ''): Promise<void> {
        await this.cdp.evaluate(`(async () => {
            const current = await window.api.tts.getSettings();
            await window.api.tts.updateSettings({
                activeProvider: 'openai',
                ${extra}
                providers: { ...current.providers, openai: ${openai} },
            });
        })()`);
    }

    async openSermon(): Promise<string> {
        const title = await this.cdp.evaluate<string>(`(async () => {
            const lang = await window.api.app.getContentLanguage();
            const [sermon] = await window.api.documents.getTitles(lang);
            await window.api.documents.saveTabs(lang, [
                { type: 'sermon', title: sermon.title, documentId: sermon.sermonId, translationId: sermon.translationId, languageCode: lang, active: true },
            ]);
            return sermon.title;
        })()`);
        await this.cdp.reload();
        await this.cdp.waitFor(`Boolean(document.querySelector('.layout__sidebar'))`, 'layout');
        await this.cdp.evaluate(
            `document.querySelector('.app-header [data-menu-id$="-document"]')?.click()`,
        );
        await this.cdp.waitFor(
            `(document.getElementById('page-container')?.innerText ?? '').length > 500`,
            'the sermon text',
            30_000,
        );
        return title;
    }

    async highlightMovesFrom(from: string | null, timeoutMs: number): Promise<string | null> {
        const start = Date.now();
        while (Date.now() - start < timeoutMs) {
            const now = await this.cdp.evaluate<string | null>(SPOKEN);
            if (now && now !== from) return now;
            await sleep(200);
        }
        return null;
    }

    async readSermon(server: MockTtsServer): Promise<void> {
        const title = await this.openSermon();
        console.log(`Reading "${title}" from ${server.baseUrl}`);
        await this.cdp.waitFor(`Boolean(${READ_ALOUD} && !${READ_ALOUD}.disabled)`, 'read aloud');
        await this.cdp.evaluate(`${READ_ALOUD}.click()`);
        const first = await this.cdp
            .waitFor<string>(SPOKEN, 'the first highlight', 60_000)
            .catch(() => null);
        this.check('the first sentence is highlighted', Boolean(first));
        await this.shot('reading-sermon');
        const second = await this.highlightMovesFrom(first, 30_000);
        const third = await this.highlightMovesFrom(second, 30_000);
        this.check('the highlight moves on twice', Boolean(second && third), { first, second });

        const speech = server.requests.filter((r) => r.path === '/v1/audio/speech');
        this.check(
            `the app asked the server for audio (${speech.length} requests)`,
            speech.length >= 3,
        );
        this.check(
            'no key reached the open server',
            speech.every((r) => r.authorization === null),
            speech.map((r) => r.authorization),
        );
        this.check(
            'the reading used a French voice of the server',
            speech.every((r) => r.body?.voice === 'fr_anne' && r.body?.model === 'pocket-tts'),
            speech.slice(0, 2).map((r) => r.body),
        );
        const error = await this.cdp.evaluate<string | null>(
            `document.querySelector('.ant-message-error')?.innerText ?? null`,
        );
        this.check('no error message during the reading', error === null, error);
        await this.cdp.evaluate(`${READ_ALOUD}.click()`);
        await sleep(500);
    }

    async setLanguage(language: string): Promise<void> {
        await this.cdp.evaluate(`(async () => {
            await window.api.app.setUiLanguage(${JSON.stringify(language)});
            const stored = JSON.parse(localStorage.getItem('wmb-theme') ?? '{"state":{}}');
            stored.state.uiLanguagePreference = ${JSON.stringify(language)};
            localStorage.setItem('wmb-theme', JSON.stringify(stored));
        })()`);
    }

    async setTheme(theme: Theme): Promise<void> {
        await this.cdp.send('Emulation.setEmulatedMedia', {
            features: [{ name: 'prefers-color-scheme', value: theme }],
        });
        await this.cdp.waitFor(
            `document.documentElement.getAttribute('data-theme') === '${theme}'`,
            `${theme} theme`,
        );
        await sleep(400);
    }

    async openOpenAiSettings(): Promise<void> {
        await this.cdp.send('Emulation.setEmulatedMedia', { features: [] });
        await this.cdp.reload();
        await this.cdp.waitFor(`Boolean(document.querySelector('.layout__sidebar'))`, 'layout');
        await new SettingsPage(this.cdp).openTab('tts');
        await this.cdp.waitFor(`Boolean(${OPENAI_CARD})`, 'the OpenAI settings');
        await this.cdp.evaluate(`(() => {
            const card = ${OPENAI_CARD};
            let scroller = card.parentElement;
            while (scroller && !/auto|scroll/.test(getComputedStyle(scroller).overflowY)) scroller = scroller.parentElement;
            scroller.scrollTop += card.getBoundingClientRect().top - 150;
        })()`);
    }

    cardText(): Promise<string> {
        return this.cdp.evaluate<string>(`${OPENAI_CARD}?.innerText ?? ''`);
    }

    async captureState(
        name: string,
        language: string,
        ready: string,
        expectations: (text: string) => [string, boolean][],
    ): Promise<void> {
        await this.openOpenAiSettings();
        await this.cdp.waitFor(ready, `${name} ready`, 20_000);
        await sleep(300);
        const text = await this.cardText();
        for (const [label, passed] of expectations(text)) {
            this.check(`${language} ${name}: ${label}`, passed, text.slice(0, 600));
        }
        for (const theme of ['light', 'dark'] as const) {
            await this.setTheme(theme);
            await this.shot(`${name}-${language}-${theme}`);
        }
    }
}

const TEXT = {
    fr: {
        restore: 'Rétablir la valeur par défaut',
        serverKey: 'Clé API du serveur',
        openAiKey: 'Clé API OpenAI',
        getKey: 'Obtenir une clé API',
        answers: 'Le serveur répond',
        unreachable: 'Le serveur de voix est injoignable',
    },
    en: {
        restore: 'Restore default',
        serverKey: 'Server API key',
        openAiKey: 'OpenAI API Key',
        getKey: 'Get API key',
        answers: 'The server answers',
        unreachable: 'The voice server cannot be reached',
    },
} as const;

async function main(): Promise<void> {
    const { values } = parseArgs({
        options: { out: { type: 'string' }, 'cache-dir': { type: 'string' } },
    });
    const outDir = resolve(values.out ?? join(repoRoot, 'tmp/e2e-output/openai-tts-server'));
    mkdirSync(outDir, { recursive: true });
    const llm = await startMockLlmServer({ logFile: join(outDir, 'llm-requests.jsonl') });
    const openServer = await startMockTtsServer({ format: 'wav' });
    const lockedServer = await startMockTtsServer({ format: 'mp3', apiKey: SERVER_KEY });
    const app = new AppProcess({ repoRoot, profileParent: join(repoRoot, 'tmp/e2e-profiles') });
    let run: OpenAiServerRun | null = null;
    try {
        const cdp = await app.start();
        await setUpApp(cdp, app, {
            repoRoot,
            cacheDir: resolve(values['cache-dir'] ?? join(repoRoot, 'tmp/e2e-cache')),
            mockBaseUrl: llm.baseUrl,
            mockModelId: MOCK_MODEL_ID,
            languageCode: 'fr',
        });
        run = new OpenAiServerRun(cdp, outDir);
        await cdp.send('Emulation.setDeviceMetricsOverride', {
            width: 1280,
            height: 900,
            deviceScaleFactor: 1,
            mobile: false,
        });

        await run.setOpenAi(
            `{ apiKey: 'sk-official-never-sent', baseUrl: ${JSON.stringify(openServer.baseUrl)} }`,
            `readIntroduction: false, autoSwitchVoice: true, highlightMode: 'sentence', rate: 1.5, segmentGapMs: 100,`,
        );
        await run.readSermon(openServer);
        run.check(
            'the OpenAI key never reached a custom server',
            !JSON.stringify([...openServer.requests, ...lockedServer.requests]).includes(
                'sk-official-never-sent',
            ),
        );

        for (const language of ['fr', 'en'] as const) {
            const text = TEXT[language];
            await run.setLanguage(language);

            await run.setOpenAi(
                `{ apiKey: 'sk-official-never-sent', baseUrl: undefined, model: undefined, voiceId: undefined }`,
            );
            await run.captureState(
                'official',
                language,
                `document.getElementById('tts-openai-base-url')?.value === 'https://api.openai.com/v1'`,
                (t) => [
                    [
                        'shows the OpenAI key and its link',
                        t.includes(text.openAiKey) && t.includes(text.getKey),
                    ],
                    ['has no Restore default', !t.includes(text.restore)],
                    ['is tagged Internet', t.includes('Internet')],
                ],
            );

            await run.setOpenAi(
                `{ apiKey: 'sk-official-never-sent', baseUrl: ${JSON.stringify(lockedServer.baseUrl)}, serverApiKey: '${SERVER_KEY}' }`,
            );
            await run.captureState(
                'custom-voices',
                language,
                `(${OPENAI_CARD}?.innerText ?? '').includes(${JSON.stringify(text.answers)})`,
                (t) => [
                    [
                        'shows Restore default and the server key',
                        t.includes(text.restore) && t.includes(text.serverKey),
                    ],
                    ['hides the OpenAI key link', !t.includes(text.getKey)],
                    ['is tagged Local', t.includes('Local')],
                ],
            );
            await cdp.evaluate(`document.getElementById('tts-openai-voice').focus()`);
            await cdp.evaluate(
                `document.getElementById('tts-openai-voice').dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))`,
            );
            await cdp
                .waitFor(
                    `Boolean(document.querySelector('.ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option'))`,
                    'the voice list',
                )
                .catch(() => undefined);
            await sleep(400);
            await run.shot(`custom-voices-list-${language}-dark`);

            await run.setOpenAi(
                `{ apiKey: 'sk-official-never-sent', baseUrl: 'http://127.0.0.1:9/v1' }`,
            );
            await run.captureState(
                'custom-error',
                language,
                `Boolean(${OPENAI_CARD}?.querySelector('.ant-alert-error'))`,
                (t) => [['explains the server cannot be reached', t.includes(text.unreachable)]],
            );

            await run.setOpenAi(
                `{ apiKey: 'sk-official-never-sent', baseUrl: ${JSON.stringify(openServer.baseUrl)}, serverApiKey: undefined }`,
            );
            await run.captureState(
                'custom-no-key',
                language,
                `(${OPENAI_CARD}?.innerText ?? '').includes(${JSON.stringify(text.answers)})`,
                (t) => [['lists the voices without a key', t.includes(text.answers)]],
            );
        }
        await run.setLanguage('fr');

        const locked = lockedServer.requests.filter((r) => r.path !== '/v1/audio/speech');
        run.check(
            'the locked server only ever got its own key',
            locked.length > 0 && locked.every((r) => r.authorization === `Bearer ${SERVER_KEY}`),
            locked.map((r) => r.authorization),
        );
    } finally {
        const passed = run?.results.filter((r) => r.passed).length ?? 0;
        const total = run?.results.length ?? 0;
        writeFileSync(join(outDir, 'results.json'), JSON.stringify(run?.results ?? [], null, 2));
        writeFileSync(join(outDir, 'main.log'), app.mainLog());
        console.log(`\n${passed}/${total} checks passed. Output: ${outDir}`);
        await app.stop();
        await Promise.all([llm.close(), openServer.close(), lockedServer.close()]);
        if (!run || passed !== total || total === 0) process.exitCode = 1;
    }
}

await main();
