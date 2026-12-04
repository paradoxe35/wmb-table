import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { AppProcess } from './driver/app-process';
import { setUpApp } from './driver/app-setup';
import type { CdpSession } from './driver/cdp';
import { SettingsPage } from './driver/settings-page';
import { MOCK_MODEL_ID } from './mock-llm/scenario';
import { startMockLlmServer } from './mock-llm/server';
import { OPENAI_CARD, OpenAiServerRun, READ_ALOUD, repoRoot, sleep } from './openai-tts-page';

/**
 * Live check of the chosen voice and model against a real OpenAI-compatible server, through a
 * local proxy that logs what the app sends. Not part of `pnpm test:e2e`. Run after `pnpm build`:
 * node --import ./scripts/ts-aliases.mjs tests/e2e/openai-compatible-live-run.ts \
 *   --server https://tts.example.org/v1 --key KEY [--out dir] [--cache-dir dir]
 */

interface Logged {
    method: string;
    path: string;
    status: number;
    body?: { model?: string; voice?: unknown; input?: string };
    audioHash?: string;
}

async function startLoggingProxy(
    target: string,
): Promise<{ server: Server; url: string; log: Logged[] }> {
    const log: Logged[] = [];
    const targetUrl = new URL(target);
    const server = createServer(async (req, res) => {
        const chunks: Buffer[] = [];
        for await (const chunk of req) chunks.push(chunk as Buffer);
        const body = Buffer.concat(chunks);
        const path = (req.url ?? '/').replace(/^\/v1/, '');
        const headers = Object.fromEntries(
            Object.entries(req.headers).filter(
                ([name]) => !['host', 'connection', 'content-length'].includes(name),
            ),
        ) as Record<string, string>;
        const response = await fetch(`${targetUrl.href.replace(/\/$/, '')}${path}`, {
            method: req.method,
            headers,
            body: body.length > 0 ? body : undefined,
        });
        const answer = Buffer.from(await response.arrayBuffer());
        const isSpeech = path.startsWith('/audio/speech');
        log.push({
            method: req.method ?? 'GET',
            path,
            status: response.status,
            ...(isSpeech ? { body: JSON.parse(body.toString()) } : {}),
            ...(isSpeech && response.ok
                ? { audioHash: createHash('sha1').update(answer).digest('hex').slice(0, 12) }
                : {}),
        });
        res.writeHead(response.status, {
            'content-type': response.headers.get('content-type') ?? 'application/octet-stream',
        });
        res.end(answer);
    });
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    const { port } = server.address() as AddressInfo;
    return { server, url: `http://127.0.0.1:${port}/v1`, log };
}

class LiveRun extends OpenAiServerRun {
    private readonly page: CdpSession;
    private readonly log: Logged[];

    constructor(cdp: CdpSession, outDir: string, log: Logged[]) {
        super(cdp, outDir);
        this.page = cdp;
        this.log = log;
    }

    /** Only the given choice is kept: an absent voice or model is cleared, not left as it was. */
    async useServer(
        baseUrl: string,
        apiKey: string,
        choice: { voiceId?: string; model?: string },
    ): Promise<void> {
        const fields = JSON.stringify({ baseUrl, apiKey, ...choice });
        await this.setOpenAi(`{ voiceId: undefined, model: undefined, ...${fields} }`);
    }

    speech(): Logged[] {
        return this.log.filter((entry) => entry.path.startsWith('/audio/speech'));
    }

    async saved(): Promise<{ voiceId?: string; model?: string }> {
        return this.page.evaluate(
            `window.api.tts.getSettings().then((s) => s.providers['openai-compatible'])`,
        );
    }

    async waitForServer(answers: string): Promise<void> {
        await this.page.waitFor(
            `(${OPENAI_CARD}?.innerText ?? '').includes(${JSON.stringify(answers)})`,
            'the server lists',
            30_000,
        );
    }

    /** Types into the voice field and picks the option, the way a reader does. */
    async pickVoice(id: string, optionText: string): Promise<void> {
        const settings = new SettingsPage(this.page);
        await settings.clear('#tts-openai-voice');
        await settings.type('#tts-openai-voice', id, 40);
        await settings.clickText(
            '.ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option',
            optionText,
        );
        await this.page.waitFor(
            `window.api.tts.getSettings().then((s) => s.providers['openai-compatible'].voiceId === ${JSON.stringify(id)})`,
            `${id} saved`,
            10_000,
        );
    }

    async testVoice(label: string): Promise<Logged | undefined> {
        const before = this.speech().length;
        await new SettingsPage(this.page).clickText('button', label);
        for (let i = 0; i < 300 && this.speech().length === before; i++) await sleep(200);
        await sleep(500);
        return this.speech().at(-1);
    }

    async messages(kind: 'warning' | 'error'): Promise<string> {
        return this.page.evaluate<string>(
            `[...document.querySelectorAll('.ant-message-${kind}')].map((m) => m.innerText).join(' | ')`,
        );
    }
}

async function main(): Promise<void> {
    const { values } = parseArgs({
        options: {
            server: { type: 'string' },
            key: { type: 'string' },
            out: { type: 'string' },
            'cache-dir': { type: 'string' },
        },
    });
    const outDir = resolve(values.out ?? join(repoRoot, 'tmp/e2e-output/openai-compatible-live'));
    const cacheDir = resolve(values['cache-dir'] ?? join(repoRoot, 'tmp/e2e-cache'));
    mkdirSync(outDir, { recursive: true });
    const proxy = await startLoggingProxy(values.server!);
    const apiKey = values.key ?? '';

    const llm = await startMockLlmServer({ logFile: join(outDir, 'llm-requests.jsonl') });
    const app = new AppProcess({ repoRoot, profileParent: join(repoRoot, 'tmp/e2e-profiles') });
    let run: LiveRun | null = null;
    try {
        const cdp = await app.start();
        await setUpApp(cdp, app, {
            repoRoot,
            cacheDir,
            mockBaseUrl: llm.baseUrl,
            mockModelId: MOCK_MODEL_ID,
            languageCode: 'fr',
        });
        run = new LiveRun(cdp, outDir, proxy.log);
        await cdp.send('Emulation.setDeviceMetricsOverride', {
            width: 1280,
            height: 900,
            deviceScaleFactor: 1,
            mobile: false,
        });
        await cdp.evaluate(
            `window.api.tts.updateSettings({ readIntroduction: false, autoSwitchVoice: true, highlightMode: 'paragraph' })`,
        );
        await run.useServer(proxy.url, apiKey, {});

        console.log('A new setup fills in the model and voice of the library language');
        await run.openOpenAiSettings();
        await run.waitForServer('Le serveur répond');
        await cdp
            .waitFor(
                `window.api.tts.getSettings().then((s) => s.providers['openai-compatible'].model === 'french')`,
                'filled in',
                15_000,
            )
            .catch(() => undefined);
        const filled = await run.saved();
        run.check(
            'the French model and its voice are saved on setup',
            filled.model === 'french' && filled.voiceId === 'estelle',
            filled,
        );
        const card = await run.cardText();
        run.check(
            'the settings show real values, with no Automatique and no warning',
            card.includes('Estelle (estelle) · Femme') &&
                !card.includes('Automatique') &&
                !(await cdp.evaluate<boolean>(
                    `Boolean(${OPENAI_CARD}?.querySelector('.ant-alert-warning'))`,
                )),
            card.slice(0, 800),
        );
        await run.shotBothThemes('setup-fr');

        console.log('jane, then michael, through the settings');
        await run.pickVoice('jane', 'Jane (jane)');
        const jane = await run.testVoice('Tester la voix');
        run.check(
            'Test voice sends voice "jane" with the French model',
            jane?.body?.voice === 'jane' && jane?.body?.model === 'french',
            jane,
        );
        run.check(
            'jane is still the saved voice after the test',
            (await run.saved()).voiceId === 'jane',
        );
        await run.shotBothThemes('jane-fr');
        await run.pickVoice('michael', 'Michael (michael)');
        const michael = await run.testVoice('Tester la voix');
        run.check(
            'Test voice then sends voice "michael"',
            michael?.body?.voice === 'michael',
            michael,
        );
        run.check(
            'michael sounds different from jane (audio hash)',
            Boolean(michael?.audioHash && jane?.audioHash && michael.audioHash !== jane.audioHash),
            { jane: jane?.audioHash, michael: michael?.audioHash },
        );

        console.log('Reading a French sermon with jane');
        await run.useServer(proxy.url, apiKey, { model: 'french', voiceId: 'jane' });
        await run.openSermon();
        const before = run.speech().length;
        await cdp.waitFor(`Boolean(${READ_ALOUD} && !${READ_ALOUD}.disabled)`, 'read aloud');
        await cdp.evaluate(`${READ_ALOUD}.click()`);
        for (let i = 0; i < 300 && run.speech().length < before + 2; i++) await sleep(200);
        const reading = run.speech().slice(before);
        run.check(
            `the sermon is read with jane and the French model (${reading.length} requests)`,
            reading.length >= 1 &&
                reading.every(
                    (r) =>
                        r.body?.voice === 'jane' && r.body?.model === 'french' && r.status === 200,
                ),
            reading.map((r) => [r.body?.model, r.body?.voice, r.status]),
        );
        run.check(
            'no warning or error while reading',
            !(await run.messages('warning')) && !(await run.messages('error')),
            [await run.messages('warning'), await run.messages('error')],
        );
        await run.shot('reading-jane-fr');
        await cdp.evaluate(`${READ_ALOUD}.click()`);
        run.check(
            'the saved voice is still jane after reading',
            (await run.saved()).voiceId === 'jane',
        );

        console.log('The automatic switch follows the library language');
        await cdp.evaluate(`window.api.tts.resolveConfigForLanguage('en')`, 60_000);
        const english = await run.saved();
        run.check(
            'English: the english model, keeping jane',
            english.model === 'english' && english.voiceId === 'jane',
            english,
        );
        await cdp.evaluate(`window.api.tts.resolveConfigForLanguage('sw')`, 60_000);
        const swahili = await run.saved();
        run.check(
            "Swahili: the africa-swh model with its own voice, since jane can't use it",
            swahili.model === 'africa-swh' && swahili.voiceId === 'swh',
            swahili,
        );

        console.log('Real failures stay plain errors');
        await run.useServer(proxy.url, apiKey, { model: 'french', voiceId: 'swh' });
        await cdp.evaluate(`window.api.tts.updateSettings({ autoSwitchVoice: false })`);
        await run.openOpenAiSettings();
        await run.waitForServer('Le serveur répond');
        await run.testVoice('Tester la voix');
        await cdp
            .waitFor(
                `Boolean(document.querySelector('.ant-message-error'))`,
                'preview error',
                30_000,
            )
            .catch(() => undefined);
        const refusal = await run.messages('error');
        run.check(
            "Test voice shows the server's refusal of swh with french",
            refusal.includes('Le serveur de voix a répondu'),
            refusal,
        );
        await run.shotBothThemes('error-server-fr');
        await cdp.evaluate(`window.api.tts.updateSettings({ autoSwitchVoice: true })`);

        await run.useServer(proxy.url, 'wrong-key', {});
        await run.openOpenAiSettings();
        await cdp.waitFor(
            `Boolean(${OPENAI_CARD}?.querySelector('.ant-alert-error'))`,
            'auth error',
            30_000,
        );
        const auth = await run.cardText();
        run.check(
            'Test connection shows a refused key',
            auth.includes('a refusé la clé API'),
            auth.slice(0, 600),
        );
        await run.shotBothThemes('error-key-fr');

        console.log('English settings');
        await run.setLanguage('en');
        await run.useServer(proxy.url, apiKey, { model: 'french', voiceId: 'jane' });
        await run.openOpenAiSettings();
        await run.waitForServer('The server answers');
        await run.shotBothThemes('jane-en');
        await run.setLanguage('fr');
    } finally {
        const passed = run?.results.filter((r) => r.passed).length ?? 0;
        const total = run?.results.length ?? 0;
        writeFileSync(join(outDir, 'results.json'), JSON.stringify(run?.results ?? [], null, 2));
        writeFileSync(join(outDir, 'requests.json'), JSON.stringify(proxy.log, null, 2));
        writeFileSync(join(outDir, 'main.log'), app.mainLog());
        console.log(
            `\n${passed}/${total} checks passed, ${proxy.log.length} server requests. Output: ${outDir}`,
        );
        await app.stop();
        await llm.close();
        proxy.server.close();
        if (!run || passed !== total || total === 0) process.exitCode = 1;
    }
}

await main();
