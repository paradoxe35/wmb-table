import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { AppProcess } from './driver/app-process';
import { setUpApp } from './driver/app-setup';
import { MOCK_MODEL_ID } from './mock-llm/scenario';
import { startMockLlmServer } from './mock-llm/server';
import { startMockTtsServer } from './mock-tts/server';
import {
    OPENAI_CARD,
    OPENAI_KEY,
    OpenAiServerRun,
    SERVER_KEY,
    repoRoot,
    sleep,
} from './openai-tts-page';

/**
 * Live check of the OpenAI voice pointed at an OpenAI-compatible server: a sermon is read aloud
 * from the mock voice server, and the OpenAI settings are captured in each state, in French and
 * English, light and dark. Not part of `pnpm test:e2e`. Run after `pnpm build`:
 * node --import ./scripts/ts-aliases.mjs tests/e2e/openai-tts-server-run.ts [--out dir] [--cache-dir dir]
 */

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
