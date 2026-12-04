import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { AppProcess } from './driver/app-process';
import { ensureCachedArchive, setUpApp } from './driver/app-setup';
import type { CdpSession } from './driver/cdp';
import { SettingsPage } from './driver/settings-page';
import { MOCK_MODEL_ID } from './mock-llm/scenario';
import { startMockLlmServer } from './mock-llm/server';
import {
    OPENAI_CARD,
    OpenAiServerRun,
    READ_ALOUD,
    SPOKEN,
    repoRoot,
    setFile,
    sleep,
} from './openai-tts-page';

/**
 * Live check of the "OpenAI-compatible server" voice against a real Pocket TTS server: one that
 * asks for consent before cloning and one that does not. Not part of `pnpm test:e2e`. Run after
 * `pnpm build`, with both servers started:
 * node --import ./scripts/ts-aliases.mjs tests/e2e/openai-compatible-real-run.ts \
 *   --consent http://localhost:8077/v1 --open http://localhost:8078/v1 [--out dir] [--cache-dir dir]
 */

const IS_READING = `Boolean(${READ_ALOUD}?.querySelector('.anticon-pause'))`;
const VOICE_DROPDOWN = `.ant-select-dropdown:not(.ant-select-dropdown-hidden)`;

interface ServerVoice {
    id: string;
    type?: string;
}

async function serverVoices(baseUrl: string): Promise<ServerVoice[]> {
    const response = await fetch(`${baseUrl}/audio/voices`);
    return ((await response.json()) as { data: ServerVoice[] }).data;
}

/** A spoken clip made by the server itself, so cloning gets real speech. */
async function speechWav(baseUrl: string, model: string, voice: string, text: string) {
    const response = await fetch(`${baseUrl}/audio/speech`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model, voice, input: text, response_format: 'wav' }),
    });
    if (!response.ok) throw new Error(`Speech for the sample failed: ${response.status}`);
    return Buffer.from(await response.arrayBuffer());
}

class RealServerRun extends OpenAiServerRun {
    private readonly page: CdpSession;
    private readonly out: string;

    constructor(cdp: CdpSession, outDir: string) {
        super(cdp, outDir);
        this.page = cdp;
        this.out = outDir;
    }

    async settings<T>(path: string): Promise<T> {
        return this.page.evaluate<T>(
            `window.api.tts.getSettings().then((s) => s.providers['openai-compatible']${path})`,
        );
    }

    /** Picks the provider and types the address the way a reader does. */
    async configureThroughUi(baseUrl: string, language: string): Promise<void> {
        await this.setProvider('openai', `{}`);
        await this.openOpenAiSettings().catch(() => undefined);
        const settings = new SettingsPage(this.page);
        await settings.click('.ant-card:has(.settings-doc-button) .ant-select');
        await settings.clickText(
            `${VOICE_DROPDOWN} .ant-select-item-option`,
            language === 'fr' ? 'Serveur compatible OpenAI' : 'OpenAI-compatible server',
        );
        await this.page.waitFor(
            `Boolean(document.getElementById('tts-openai-base-url'))`,
            'address',
        );
        await settings.paste('#tts-openai-base-url', baseUrl);
        await settings.pressTab();
        const answers = language === 'fr' ? 'Le serveur répond' : 'The server answers';
        await this.page.waitFor(
            `(${OPENAI_CARD}?.innerText ?? '').includes(${JSON.stringify(answers)})`,
            'the server lists',
            30_000,
        );
        await settings.clickText(
            'button',
            language === 'fr' ? 'Tester la connexion' : 'Test connection',
        );
        await this.page.waitFor(
            `(${OPENAI_CARD}?.innerText ?? '').includes(${JSON.stringify(answers)})`,
            'the connection test',
            30_000,
        );
        const text = await this.cardText();
        this.check(
            `${language} the connection test lists models and voices`,
            /\d+ mod/.test(text) || /\d+ model/.test(text),
            text.slice(0, 400),
        );
        this.check(
            `${language} a local server is tagged Local`,
            text.includes('Local'),
            text.slice(0, 200),
        );
        this.check(
            `${language} the address is saved`,
            (await this.settings<string>('.baseUrl')) === baseUrl,
        );
    }

    async voiceGroups(language: string): Promise<void> {
        await this.page.evaluate(`document.getElementById('tts-openai-voice').focus()`);
        await this.page.evaluate(
            `document.getElementById('tts-openai-voice').dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))`,
        );
        await this.page.waitFor(
            `Boolean(document.querySelector('${VOICE_DROPDOWN} .ant-select-item-option'))`,
            'voices',
        );
        await sleep(500);
        const groups = await this.page.evaluate<string[]>(
            `[...document.querySelectorAll('${VOICE_DROPDOWN} .ant-select-item-group')].map((g) => g.innerText.trim())`,
        );
        this.check(
            `${language} the voices are grouped by language, the reading language first`,
            groups.length >= 2 && /Français|French/.test(groups[0]),
            groups,
        );
        await this.shotBothThemes(`voice-list-${language}`);
        await this.page.evaluate(`document.activeElement?.blur()`);
        await sleep(300);
    }

    async play(label: string): Promise<void> {
        const title = await this.openSermon();
        console.log(`${label}: reading "${title}"`);
        await this.page
            .waitFor(`Boolean(${READ_ALOUD} && !${READ_ALOUD}.disabled)`, 'read aloud')
            .catch(async (error: unknown) => {
                await this.shot(`no-read-aloud-${label}`);
                const state = await this.page.evaluate<string>(
                    `JSON.stringify({ label: ${READ_ALOUD}?.outerHTML?.slice(0, 300), text: document.body.innerText.slice(0, 600) })`,
                );
                writeFileSync(join(this.out, `no-read-aloud-${label}.json`), state);
                throw error;
            });
        await this.page.evaluate(`${READ_ALOUD}.click()`);
        const first = await this.page
            .waitFor<string>(SPOKEN, `${label} first highlight`, 90_000)
            .catch(() => null);
        this.check(`${label}: the first sentence is highlighted`, Boolean(first));
        const second = await this.highlightMovesFrom(first, 60_000);
        this.check(`${label}: the highlight moves on`, Boolean(second), { first });
        await this.shot(`reading-${label}`);
        const error = await this.page.evaluate<string | null>(
            `document.querySelector('.ant-message-error')?.innerText ?? null`,
        );
        this.check(`${label}: no error while reading`, error === null, error);
    }

    async pauseAndResume(label: string): Promise<void> {
        const paused = await this.page.evaluate<string | null>(SPOKEN);
        await this.page.evaluate(`${READ_ALOUD}.click()`);
        await this.page.waitFor(`!${IS_READING}`, 'paused', 5_000);
        await sleep(2_000);
        this.check(
            `${label}: nothing is highlighted while paused`,
            (await this.page.evaluate(SPOKEN)) === null,
        );
        await this.page.evaluate(`${READ_ALOUD}.click()`);
        await this.page.waitFor(IS_READING, 'playing again', 5_000);
        const back = await this.page.evaluate<string | null>(SPOKEN);
        this.check(`${label}: resumes on the paused sentence`, back === paused, { paused, back });
        this.check(
            `${label}: moves on after resume`,
            Boolean(await this.highlightMovesFrom(back, 60_000)),
        );
        await this.page.evaluate(`${READ_ALOUD}.click()`);
        await sleep(500);
    }

    async autoVoice(label: string, model: string, voices: ServerVoice[], language: string) {
        const voiceId = await this.settings<string | undefined>('?.voiceId');
        const savedModel = await this.settings<string | undefined>('?.model');
        const listed = voices.find((v) => v.id === voiceId) as
            (ServerVoice & { language?: string }) | undefined;
        this.check(
            `${label}: the voice of the language was picked (${voiceId}, ${savedModel})`,
            listed?.language === language && (savedModel === undefined || savedModel === model),
            { voiceId, savedModel, language: listed?.language },
        );
    }

    /** Creates a voice through the dialog, reads with it, then deletes it. */
    async cloneOn(
        label: string,
        baseUrl: string,
        consent: boolean,
        files: { sample: string; consent: string },
    ): Promise<void> {
        const settings = new SettingsPage(this.page);
        await this.setOpenAi(
            `{ baseUrl: ${JSON.stringify(baseUrl)}, model: undefined, voiceId: undefined }`,
        );
        await this.openOpenAiSettings();
        await this.page.waitFor(
            `[...document.querySelectorAll('button')].some((b) => b.innerText.includes('Ajouter une voix clonée'))`,
            `${label} add button`,
            20_000,
        );
        await this.openCloneDialog();
        const text = await this.modalText();
        if (consent) {
            this.check(
                `${label}: the dialog shows the French consent phrase from the server`,
                text.includes("Je suis le propriétaire de cette voix et j'autorise"),
                text.slice(0, 500),
            );
            await setFile(this.page, '#tts-clone-consent', files.consent);
        } else {
            this.check(
                `${label}: one step, no consent recording`,
                !text.includes('Enregistrement du consentement') &&
                    text.includes("J'ai l'autorisation"),
                text.slice(0, 500),
            );
        }
        await setFile(this.page, '#tts-clone-sample', files.sample);
        await settings.click('#tts-clone-permission');
        await sleep(300);
        await this.shotBothThemes(`clone-dialog-${label}-fr`);
        const before = (await serverVoices(baseUrl)).filter((v) => v.type === 'audio_sample');
        await settings.clickText('.ant-modal button', 'Créer la voix');
        await this.page.waitFor(
            `!document.querySelector('.ant-modal-wrap:not([style*="display: none"]) #tts-clone-name')`,
            `${label} the dialog closed`,
            120_000,
        );
        const after = (await serverVoices(baseUrl)).filter((v) => v.type === 'audio_sample');
        const created = after.find((v) => !before.some((b) => b.id === v.id));
        this.check(`${label}: the server created the voice`, Boolean(created), after);
        await this.page
            .waitFor(
                `document.getElementById('tts-openai-voice')?.value === ${JSON.stringify(created?.id ?? '')}`,
                `${label} the new voice chosen`,
                20_000,
            )
            .catch(() => undefined);
        await sleep(800);
        await this.shotBothThemes(`cloned-voice-${label}-fr`);

        const preview = await this.page.evaluate<{ bytes?: number; error?: string }>(
            `window.api.tts.previewVoice('fr').then((r) => ({ bytes: r.audioBase64.length }), (e) => ({ error: e.message }))`,
            120_000,
        );
        writeFileSync(join(this.out, `preview-${label}.json`), JSON.stringify(preview, null, 2));
        const serverLimit = /gated weights/.test(preview.error ?? '');
        this.check(
            `${label}: reading with the cloned voice gives audio, or the server's own reason`,
            Boolean(preview.bytes) || serverLimit,
            preview,
        );
        if (serverLimit) {
            await this.setOpenAi(
                `{ baseUrl: ${JSON.stringify(baseUrl)}, model: 'africa-swh', voiceId: ${JSON.stringify(created?.id)} }`,
            );
            const swahili = await this.page.evaluate<{ bytes?: number; error?: string }>(
                `window.api.tts.previewVoice('fr').then((r) => ({ bytes: r.audioBase64.length }), (e) => ({ error: e.message }))`,
                120_000,
            );
            this.check(
                `${label}: the cloned voice reads with a model that can clone`,
                Boolean(swahili.bytes),
                swahili,
            );
            await this.openOpenAiSettings();
            await settings.clickText('button', 'Tester la voix');
            await this.page
                .waitFor(
                    `Boolean(document.querySelector('.ant-message-error, .ant-message-notice'))`,
                    'preview message',
                    30_000,
                )
                .catch(() => undefined);
        }

        await this.openOpenAiSettings();
        await this.page.waitFor(
            `Boolean(document.querySelector('.tts-openai-cloned-voices button[aria-label]'))`,
            'cloned list',
        );
        await settings.click('.tts-openai-cloned-voices button[aria-label]');
        await settings.clickText('.ant-popconfirm button', 'Oui');
        let gone = false;
        for (let i = 0; i < 50 && !gone; i++) {
            await sleep(200);
            gone = !(await serverVoices(baseUrl)).some((v) => v.id === created?.id);
        }
        this.check(`${label}: deleting after confirmation removes it from the server`, gone);
    }
}

async function installLanguage(cdp: CdpSession, app: AppProcess, cacheDir: string, code: string) {
    const archive = await ensureCachedArchive({ repoRoot, cacheDir }, code);
    const indexesDir = join(app.appDataDir, 'indexes');
    mkdirSync(indexesDir, { recursive: true });
    copyFileSync(archive, join(indexesDir, `.tmp-${code}.primary.zip.download`));
    await cdp.evaluate(`window.api.languages.install(${JSON.stringify(code)})`, 300_000);
}

async function main(): Promise<void> {
    const { values } = parseArgs({
        options: {
            out: { type: 'string' },
            'cache-dir': { type: 'string' },
            consent: { type: 'string', default: 'http://localhost:8077/v1' },
            open: { type: 'string', default: 'http://localhost:8078/v1' },
        },
    });
    const consentServer = values.consent!;
    const openServer = values.open!;
    const outDir = resolve(values.out ?? join(repoRoot, 'tmp/e2e-output/openai-compatible-real'));
    const cacheDir = resolve(values['cache-dir'] ?? join(repoRoot, 'tmp/e2e-cache'));
    mkdirSync(outDir, { recursive: true });

    const sample = join(outDir, 'sample.wav');
    const consentClip = join(outDir, 'consent.wav');
    writeFileSync(
        sample,
        await speechWav(
            openServer,
            'french',
            'estelle',
            "Bonjour à tous. Voici un enregistrement assez long pour servir d'exemple de voix. Nous lisons quelques phrases calmement, l'une après l'autre, afin d'obtenir un extrait d'une quinzaine de secondes. Merci pour votre attention.",
        ),
    );
    writeFileSync(
        consentClip,
        await speechWav(
            openServer,
            'french',
            'estelle',
            "Je suis le propriétaire de cette voix et j'autorise l'utilisation de cette voix pour créer un modèle de voix synthétique.",
        ),
    );

    const llm = await startMockLlmServer({ logFile: join(outDir, 'llm-requests.jsonl') });
    const app = new AppProcess({ repoRoot, profileParent: join(repoRoot, 'tmp/e2e-profiles') });
    let run: RealServerRun | null = null;
    try {
        const cdp = await app.start();
        await setUpApp(cdp, app, {
            repoRoot,
            cacheDir,
            mockBaseUrl: llm.baseUrl,
            mockModelId: MOCK_MODEL_ID,
            languageCode: 'fr',
        });
        run = new RealServerRun(cdp, outDir);
        await cdp.send('Emulation.setDeviceMetricsOverride', {
            width: 1280,
            height: 900,
            deviceScaleFactor: 1,
            mobile: false,
        });
        await cdp.evaluate(
            `window.api.tts.updateSettings({ readIntroduction: false, autoSwitchVoice: true, highlightMode: 'sentence', rate: 1.3, segmentGapMs: 100 })`,
        );
        const voices = (await serverVoices(consentServer)) as (ServerVoice & {
            language?: string;
        })[];

        console.log('Set up through the settings, French');
        await run.configureThroughUi(consentServer, 'fr');
        await run.voiceGroups('fr');
        await run.shotBothThemes('configured-fr');

        console.log('French sermon');
        await run.play('fr-sermon');
        await run.autoVoice('fr-sermon', 'french', voices, 'fr');
        console.log('Pause and resume');
        await run.pauseAndResume('fr-sermon');

        console.log('English sermon');
        await installLanguage(cdp, app, cacheDir, 'en');
        await cdp.evaluate(`window.api.app.setContentLanguage('en')`);
        await cdp.reload();
        await run.play('en-sermon');
        await run.autoVoice('en-sermon', 'english', voices, 'en');
        await run.pauseAndResume('en-sermon');
        await cdp.evaluate(`window.api.app.setContentLanguage('fr')`);

        console.log('Settings in English');
        await run.setLanguage('en');
        await run.openOpenAiSettings();
        await cdp.waitFor(
            `(${OPENAI_CARD}?.innerText ?? '').includes('The server answers')`,
            'en lists',
            30_000,
        );
        await run.shotBothThemes('configured-en');
        await run.voiceGroups('en');
        await run.setLanguage('fr');

        console.log('Cloning with consent');
        await run.cloneOn('consent', consentServer, true, { sample, consent: consentClip });
        console.log('Cloning in one step');
        await run.cloneOn('open', openServer, false, { sample, consent: consentClip });

        console.log('Errors');
        for (const language of ['fr', 'en'] as const) {
            await run.setLanguage(language);
            await run.setOpenAi(
                `{ baseUrl: 'http://localhost:8099/v1', model: undefined, voiceId: undefined }`,
            );
            await run.captureState(
                'wrong-port',
                language,
                `Boolean(${OPENAI_CARD}?.querySelector('.ant-alert-error'))`,
                (t) => [
                    [
                        'says the server cannot be reached',
                        t.includes(
                            language === 'fr'
                                ? 'Le serveur de voix est injoignable'
                                : 'The voice server cannot be reached',
                        ),
                    ],
                    ['is still tagged Local', t.includes('Local')],
                ],
            );
        }
        await run.setLanguage('fr');
        await run.setOpenAi(`{ baseUrl: 'http://localhost:8099/v1' }`);
        const playError = await cdp.evaluate<string>(
            `window.api.tts.previewVoice('fr').then(() => 'no error', (e) => e.message)`,
            120_000,
        );
        run.check(
            'reading from a stopped server fails with the server-down message',
            playError.includes('injoignable'),
            playError,
        );
    } finally {
        const passed = run?.results.filter((r) => r.passed).length ?? 0;
        const total = run?.results.length ?? 0;
        writeFileSync(join(outDir, 'results.json'), JSON.stringify(run?.results ?? [], null, 2));
        writeFileSync(join(outDir, 'main.log'), app.mainLog());
        console.log(`\n${passed}/${total} checks passed. Output: ${outDir}`);
        await app.stop();
        await llm.close();
        if (!run || passed !== total || total === 0) process.exitCode = 1;
    }
}

await main();
