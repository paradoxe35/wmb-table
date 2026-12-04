import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { AppProcess } from './driver/app-process';
import { setUpApp } from './driver/app-setup';
import type { CdpSession } from './driver/cdp';
import { SettingsPage } from './driver/settings-page';
import { MOCK_MODEL_ID } from './mock-llm/scenario';
import { startMockLlmServer } from './mock-llm/server';
import { startMockTtsServer, toneWav, type MockTtsServer } from './mock-tts/server';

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
const OPENAI_CARD = `document.querySelector('#tts-openai-key, #tts-openai-base-url')?.closest('.ant-card')`;
const OPENAI_KEY = 'sk-official-never-sent';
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

    /** Makes the OpenAI-compatible server active with `server` settings; OpenAI keeps its key. */
    async setOpenAi(server: string, extra = ''): Promise<void> {
        await this.setProvider('openai-compatible', server, extra);
    }

    async setProvider(provider: string, settings: string, extra = ''): Promise<void> {
        await this.cdp.evaluate(`(async () => {
            const current = await window.api.tts.getSettings();
            await window.api.tts.updateSettings({
                activeProvider: '${provider}',
                ${extra}
                providers: {
                    ...current.providers,
                    openai: { apiKey: '${OPENAI_KEY}' },
                    '${provider}': ${settings},
                },
            });
        })()`);
    }

    async shotProviderList(language: string): Promise<void> {
        await this.openOpenAiSettings();
        await new SettingsPage(this.cdp).click('.ant-card:has(.settings-doc-button) .ant-select');
        await this.cdp.waitFor(
            `[...document.querySelectorAll('.ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option')].length >= 7`,
            'the provider list',
        );
        await this.cdp.evaluate(
            `document.querySelector('.ant-select-dropdown:not(.ant-select-dropdown-hidden) .rc-virtual-list-holder')?.scrollTo(0, 1000)`,
        );
        await sleep(400);
        const listed = await this.cdp.evaluate<string>(
            `document.querySelector('.ant-select-dropdown:not(.ant-select-dropdown-hidden)')?.innerText ?? ''`,
        );
        this.check(
            `${language} the provider list shows OpenAI TTS and the compatible server`,
            listed.includes('OpenAI TTS') &&
                listed.includes(
                    language === 'fr' ? 'Serveur compatible OpenAI' : 'OpenAI-compatible server',
                ),
            listed,
        );
        await this.shotBothThemes(`provider-list-${language}`);
        await this.cdp.send('Input.dispatchKeyEvent', {
            type: 'keyDown',
            key: 'Escape',
            code: 'Escape',
            windowsVirtualKeyCode: 27,
        });
        await sleep(300);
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
        await this.cdp.waitFor(`Boolean(${OPENAI_CARD})`, 'the provider settings');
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
        await this.shotBothThemes(`${name}-${language}`);
    }

    async shotBothThemes(name: string): Promise<void> {
        for (const theme of ['light', 'dark'] as const) {
            await this.setTheme(theme);
            await this.shot(`${name}-${theme}`);
        }
        await this.setTheme('light');
    }

    modalText(): Promise<string> {
        return this.cdp.evaluate<string>(`document.querySelector('.ant-modal')?.innerText ?? ''`);
    }

    async openCloneDialog(): Promise<void> {
        const settings = new SettingsPage(this.cdp);
        await settings.clickText('button', 'Ajouter une voix clonée');
        await this.cdp.waitFor(`Boolean(document.getElementById('tts-clone-name'))`, 'the dialog');
        await settings.paste('#tts-clone-name', 'Voix de Maman');
        await sleep(300);
    }

    async cloneWithConsent(server: MockTtsServer, sample: string): Promise<void> {
        await this.setOpenAi(
            `{ baseUrl: ${JSON.stringify(server.baseUrl)}, apiKey: '${SERVER_KEY}', voiceId: 'voice_papa' }`,
        );
        await this.openOpenAiSettings();
        await this.cdp.waitFor(
            `(${OPENAI_CARD}?.innerText ?? '').includes('voice_papa')`,
            'the cloned voices',
        );
        await this.shotBothThemes('cloned-voices-fr');
        await this.openCloneDialog();
        const text = await this.modalText();
        this.check(
            'the consent dialog shows the French consent phrase',
            text.includes("Je, soussigné, autorise la création d'une voix"),
            text.slice(0, 400),
        );
        await setFile(this.cdp, '#tts-clone-sample', sample);
        await setFile(this.cdp, '#tts-clone-consent', sample);
        await sleep(300);
        await this.shotBothThemes('clone-dialog-consent-fr');
        await new SettingsPage(this.cdp).clickText('.ant-modal button', 'Annuler');
        await sleep(500);
    }

    /** One step on a server that needs no consent: created, chosen, heard, then deleted. */
    async cloneWithoutConsent(server: MockTtsServer, sample: string): Promise<void> {
        const settings = new SettingsPage(this.cdp);
        await this.setOpenAi(`{ baseUrl: ${JSON.stringify(server.baseUrl)} }`);
        await this.openOpenAiSettings();
        await this.openCloneDialog();
        const text = await this.modalText();
        this.check(
            'a server without consent asks only for the sample and the permission box',
            !text.includes('Enregistrement du consentement') &&
                text.includes("J'ai l'autorisation"),
            text.slice(0, 400),
        );
        await setFile(this.cdp, '#tts-clone-sample', sample);
        await settings.click('#tts-clone-permission');
        await sleep(300);
        await this.shotBothThemes('clone-dialog-open-fr');
        await settings.clickText('.ant-modal button', 'Créer la voix');

        const createdOnServer = await until(() => server.clonedVoices.length === 1, 20_000);
        const created = server.clonedVoices[0];
        this.check(
            'the server created the voice',
            createdOnServer && created?.name === 'Voix de Maman',
            server.clonedVoices,
        );
        const upload = server.requests.find(
            (r) => r.method === 'POST' && r.path === '/v1/audio/voices',
        );
        this.check(
            'the sample went up as a file, without a consent id',
            typeof upload?.form?.audio_sample === 'object' && upload?.form?.consent === undefined,
            upload?.form,
        );
        await this.cdp.waitFor(
            `document.getElementById('tts-openai-voice')?.value === ${JSON.stringify(created?.id ?? '')}`,
            'the new voice chosen',
            10_000,
        );
        await sleep(800);
        await this.shotBothThemes('cloned-voice-created-fr');

        await settings.clickText('button', 'Tester la voix');
        const usedAsId = () =>
            server.requests.some(
                (r) =>
                    r.path === '/v1/audio/speech' &&
                    JSON.stringify(r.body?.voice) === JSON.stringify({ id: created?.id }),
            );
        this.check(
            'the preview speaks with the cloned voice as { id }',
            await until(usedAsId, 15_000),
        );

        await settings.click('.tts-openai-cloned-voices button[aria-label]');
        await settings.clickText('.ant-popconfirm button', 'Oui');
        this.check(
            'deleting after confirmation removes the voice from the server',
            await until(() => server.clonedVoices.length === 0, 10_000),
        );
        const cleared = await this.cdp
            .waitFor(`document.getElementById('tts-openai-voice')?.value === ''`, 'cleared', 10_000)
            .then(() => true)
            .catch(() => false);
        this.check('the deleted voice is no longer chosen', cleared);
    }

    async cloneFlow(lockedServer: MockTtsServer, openServer: MockTtsServer): Promise<void> {
        const sample = join(this.outDir, 'sample.wav');
        writeFileSync(sample, toneWav(12_000));
        await this.cloneWithConsent(lockedServer, sample);
        await this.cloneWithoutConsent(openServer, sample);
    }
}

async function setFile(cdp: CdpSession, selector: string, path: string): Promise<void> {
    const { root } = (await cdp.send('DOM.getDocument')) as { root: { nodeId: number } };
    const { nodeId } = (await cdp.send('DOM.querySelector', {
        nodeId: root.nodeId,
        selector,
    })) as { nodeId: number };
    await cdp.send('DOM.setFileInputFiles', { nodeId, files: [path] });
}

async function until(condition: () => boolean, timeoutMs: number): Promise<boolean> {
    const deadline = Date.now() + timeoutMs;
    while (!condition() && Date.now() < deadline) await sleep(200);
    return condition();
}

const TEXT = {
    fr: {
        compatible: 'Serveur compatible OpenAI',
        openAiKey: 'Clé API OpenAI',
        getKey: 'Obtenir une clé API',
        answers: 'Le serveur répond',
        unreachable: 'Le serveur de voix est injoignable',
        setUp: "Indiquez l'adresse de votre serveur de voix pour commencer",
    },
    en: {
        compatible: 'OpenAI-compatible server',
        openAiKey: 'OpenAI API Key',
        getKey: 'Get API key',
        answers: 'The server answers',
        unreachable: 'The voice server cannot be reached',
        setUp: 'Enter the address of your voice server to start',
    },
} as const;

async function main(): Promise<void> {
    const { values } = parseArgs({
        options: { out: { type: 'string' }, 'cache-dir': { type: 'string' } },
    });
    const outDir = resolve(values.out ?? join(repoRoot, 'tmp/e2e-output/openai-tts-server'));
    mkdirSync(outDir, { recursive: true });
    const llm = await startMockLlmServer({ logFile: join(outDir, 'llm-requests.jsonl') });
    const openServer = await startMockTtsServer({ format: 'wav', cloning: 'open' });
    const lockedServer = await startMockTtsServer({
        format: 'mp3',
        apiKey: SERVER_KEY,
        cloning: 'consent',
    });
    lockedServer.clonedVoices.push({
        id: 'voice_papa',
        name: 'Papa',
        language: 'fr',
        type: 'cloned',
        created_at: 1_700_000_000,
    });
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
            `{ baseUrl: ${JSON.stringify(openServer.baseUrl)} }`,
            `readIntroduction: false, autoSwitchVoice: true, highlightMode: 'sentence', rate: 1.5, segmentGapMs: 100,`,
        );
        await run.readSermon(openServer);

        for (const language of ['fr', 'en'] as const) {
            const text = TEXT[language];
            await run.setLanguage(language);
            await run.shotProviderList(language);

            await run.setProvider('openai', `{ apiKey: '${OPENAI_KEY}' }`);
            await run.captureState(
                'official',
                language,
                `Boolean(document.getElementById('tts-openai-key'))`,
                (t) => [
                    [
                        'shows the OpenAI key and its link',
                        t.includes(text.openAiKey) && t.includes(text.getKey),
                    ],
                    ['has no server address', !t.includes('http://')],
                    ['is tagged Internet', t.includes('Internet')],
                ],
            );

            await run.setOpenAi(`{ baseUrl: undefined, apiKey: undefined, voiceId: undefined }`);
            await run.captureState(
                'compatible-not-configured',
                language,
                `(${OPENAI_CARD}?.innerText ?? '').includes(${JSON.stringify(text.setUp)})`,
                (t) => [
                    [
                        'says how to set it up, with an example',
                        t.includes('http://localhost:8000/v1'),
                    ],
                    ['names the provider', t.includes(text.compatible)],
                ],
            );

            await run.setOpenAi(
                `{ baseUrl: ${JSON.stringify(lockedServer.baseUrl)}, apiKey: '${SERVER_KEY}' }`,
            );
            await run.captureState(
                'compatible-voices',
                language,
                `(${OPENAI_CARD}?.innerText ?? '').includes(${JSON.stringify(text.answers)})`,
                (t) => [
                    [
                        'hides the OpenAI key and its link',
                        !t.includes(text.getKey) && !t.includes(text.openAiKey),
                    ],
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
            await run.shot(`compatible-voices-list-${language}-dark`);

            await run.setOpenAi(`{ baseUrl: 'http://127.0.0.1:9/v1' }`);
            await run.captureState(
                'compatible-error',
                language,
                `Boolean(${OPENAI_CARD}?.querySelector('.ant-alert-error'))`,
                (t) => [['explains the server cannot be reached', t.includes(text.unreachable)]],
            );

            await run.setOpenAi(`{ baseUrl: ${JSON.stringify(openServer.baseUrl)} }`);
            await run.captureState(
                'compatible-no-key',
                language,
                `(${OPENAI_CARD}?.innerText ?? '').includes(${JSON.stringify(text.answers)})`,
                (t) => [['lists the voices without a key', t.includes(text.answers)]],
            );
        }
        await run.setLanguage('fr');
        await run.cloneFlow(lockedServer, openServer);

        run.check(
            'the OpenAI key never reached either OpenAI-compatible server',
            !JSON.stringify([...openServer.requests, ...lockedServer.requests]).includes(
                OPENAI_KEY,
            ),
        );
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
