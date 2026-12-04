import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { AppProcess } from './driver/app-process';
import { setUpApp } from './driver/app-setup';
import type { CdpSession } from './driver/cdp';
import { SettingsPage } from './driver/settings-page';
import { MOCK_MODEL_ID } from './mock-llm/scenario';
import { startMockLlmServer } from './mock-llm/server';
import { startLoggingProxy, type LoggedRequest } from './mock-tts/logging-proxy';
import { OpenAiServerRun, repoRoot, sleep, type Theme } from './openai-tts-page';

/**
 * Puts the ElevenLabs and OpenAI-compatible settings side by side, "Paramètres avancés" closed
 * and open, and clones the bundled reference voice on a server that needs no consent. Not part
 * of `pnpm test:e2e`. Run after `pnpm build`:
 * node --import ./scripts/ts-aliases.mjs tests/e2e/openai-compatible-layout-run.ts \
 *   --open http://127.0.0.1:8078/v1 --consent https://tts.example.org/v1 --key KEY [--out dir]
 */

const CARD_OF = (fieldId: string) =>
    `document.getElementById(${JSON.stringify(fieldId)})?.closest('.ant-card')`;
const ELEVENLABS_CARD = `[...document.querySelectorAll('.ant-card')].find((card) => /Clé API ElevenLabs|ElevenLabs API Key/.test(card.innerText))`;
const COMPATIBLE_CARD = CARD_OF('tts-openai-base-url');
const REFERENCE = 'François Lepicard';
const TEXT = {
    fr: { ready: 'Le serveur répond', advanced: 'Paramètres avancés', clone: 'Cloner une voix' },
    en: { ready: 'The server answers', advanced: 'Advanced settings', clone: 'Clone a voice' },
};
type UiLanguage = keyof typeof TEXT;

class LayoutRun extends OpenAiServerRun {
    private readonly page: CdpSession;
    private readonly out: string;

    constructor(cdp: CdpSession, outDir: string) {
        super(cdp, outDir);
        this.page = cdp;
        this.out = outDir;
    }

    async showProvider(provider: string, settings: string, card: string): Promise<void> {
        await this.setProvider(provider, settings);
        await this.page.send('Emulation.setEmulatedMedia', { features: [] });
        await this.page.reload();
        await this.page.waitFor(`Boolean(document.querySelector('.layout__sidebar'))`, 'layout');
        await new SettingsPage(this.page).openTab('tts');
        await this.page.waitFor(`Boolean(${card})`, `${provider} card`, 20_000);
        await this.page.evaluate(`(() => {
            const card = ${card};
            let scroller = card.parentElement;
            while (scroller && !/auto|scroll/.test(getComputedStyle(scroller).overflowY)) scroller = scroller.parentElement;
            scroller.scrollTop += card.getBoundingClientRect().top - 80;
        })()`);
        await sleep(600);
    }

    async openAdvanced(card: string, language: UiLanguage = 'fr'): Promise<void> {
        await this.page.evaluate(
            `[...${card}.querySelectorAll('.ant-collapse-header')].find((h) => h.innerText.includes(${JSON.stringify(TEXT[language].advanced)}))?.click()`,
        );
        await sleep(800);
    }

    cardText(card: string): Promise<string> {
        return this.page.evaluate<string>(`${card}?.innerText ?? ''`);
    }

    async cardShot(card: string): Promise<string> {
        const rect = await this.page.evaluate<{ x: number; y: number; w: number; h: number }>(
            `(() => { const r = ${card}.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })()`,
        );
        const shot = (await this.page.send('Page.captureScreenshot', {
            format: 'png',
            clip: { x: rect.x, y: rect.y, width: rect.w, height: rect.h, scale: 1 },
        })) as { data: string };
        return shot.data;
    }

    /** Shows two card images next to each other over the app, then captures the whole view. */
    async sideBySide(name: string, left: string, right: string): Promise<void> {
        await this.page.evaluate(`(() => {
            const sheet = document.createElement('div');
            sheet.id = 'layout-side-by-side';
            sheet.style.cssText = 'position:fixed;inset:0;z-index:100000;display:flex;gap:16px;padding:16px;align-items:flex-start;background:var(--ant-color-bg-layout, #888);overflow:hidden';
            for (const [title, data] of [['ElevenLabs', ${JSON.stringify(left)}], ['Serveur compatible OpenAI', ${JSON.stringify(right)}]]) {
                const column = document.createElement('figure');
                column.style.cssText = 'margin:0;flex:1;min-width:0';
                const caption = document.createElement('figcaption');
                caption.textContent = title;
                caption.style.cssText = 'font:600 14px sans-serif;margin-bottom:6px;color:var(--ant-color-text, #000)';
                const image = document.createElement('img');
                image.src = 'data:image/png;base64,' + data;
                image.style.cssText = 'max-width:100%;display:block';
                column.append(caption, image);
                sheet.append(column);
            }
            document.body.append(sheet);
        })()`);
        await sleep(500);
        writeFileSync(join(this.out, `${name}.png`), await this.page.screenshot());
        await this.page.evaluate(`document.getElementById('layout-side-by-side')?.remove()`);
    }

    async compareInTheme(
        theme: Theme,
        compatible: string,
        label: string,
        language: UiLanguage = 'fr',
    ): Promise<void> {
        const shots: Record<string, string> = {};
        for (const [key, provider, settings, card] of [
            ['eleven', 'elevenlabs', `{ apiKey: 'xi-layout-check' }`, ELEVENLABS_CARD],
            ['server', 'openai-compatible', compatible, COMPATIBLE_CARD],
        ] as const) {
            await this.showProvider(provider, settings, card);
            await this.setTheme(theme);
            if (key === 'server') await this.waitForServer(language);
            shots[`${key}-closed`] = await this.cardShot(card);
            await this.openAdvanced(card, language);
            if (key === 'server') {
                await this.page
                    .waitFor(
                        `(${card}?.innerText ?? '').includes(${JSON.stringify(TEXT[language].clone)})`,
                        'form',
                        15_000,
                    )
                    .catch(() => undefined);
            }
            shots[`${key}-open`] = await this.cardShot(card);
        }
        await this.sideBySide(
            `${label}-closed-${language}-${theme}`,
            shots['eleven-closed'],
            shots['server-closed'],
        );
        await this.sideBySide(
            `${label}-open-${language}-${theme}`,
            shots['eleven-open'],
            shots['server-open'],
        );
    }

    async waitForServer(language: UiLanguage = 'fr'): Promise<void> {
        await this.page.waitFor(
            `(${COMPATIBLE_CARD}?.innerText ?? '').includes(${JSON.stringify(TEXT[language].ready)})`,
            'the server lists',
            30_000,
        );
        await sleep(500);
    }

    addConsentBox(): string {
        return `document.getElementById('tts-clone-add-consent')`;
    }

    /** The titles inside "Paramètres avancés", in order. */
    sections(card: string): Promise<string[]> {
        return this.page.evaluate<string[]>(
            `[...(${card}.querySelector('.ant-collapse-body')?.querySelectorAll('.ant-typography > strong') ?? [])].map((l) => l.innerText.trim())`,
        );
    }

    referenceCloneButton(card: string): string {
        return `[...${card}.querySelectorAll('button')].find((b) => b.innerText.trim() === 'Cloner' && !b.closest('.tts-voice-clone-form'))`;
    }
}

async function serverVoices(baseUrl: string, key?: string) {
    const response = await fetch(`${baseUrl}/audio/voices`, {
        headers: key ? { Authorization: `Bearer ${key}` } : {},
    });
    return ((await response.json()) as { data: { id: string; name: string; type: string }[] }).data;
}

async function consentPhrases(baseUrl: string, key?: string): Promise<string[]> {
    const response = await fetch(`${baseUrl}/audio/consent_phrases`, {
        headers: key ? { Authorization: `Bearer ${key}` } : {},
    });
    const { data } = (await response.json()) as { data: { text: string }[] };
    return data.map((phrase) => phrase.text);
}

async function modelsThatClone(baseUrl: string, key?: string): Promise<string[]> {
    const response = await fetch(`${baseUrl}/models`, {
        headers: key ? { Authorization: `Bearer ${key}` } : {},
    });
    const { data } = (await response.json()) as { data: { id: string; voice_cloning?: boolean }[] };
    return data.filter((model) => model.voice_cloning).map((model) => model.id);
}

async function main(): Promise<void> {
    const { values } = parseArgs({
        options: {
            open: { type: 'string', default: 'http://127.0.0.1:8078/v1' },
            'open-key': { type: 'string' },
            consent: { type: 'string' },
            key: { type: 'string' },
            out: { type: 'string' },
            'cache-dir': { type: 'string' },
        },
    });
    const outDir = resolve(values.out ?? join(repoRoot, 'tmp/e2e-output/openai-compatible-layout'));
    const cacheDir = resolve(values['cache-dir'] ?? join(repoRoot, 'tmp/e2e-cache'));
    mkdirSync(outDir, { recursive: true });
    const openServer = values.open!;
    const proxy = await startLoggingProxy(openServer);
    const openKey = values['open-key'];
    const openSettings = `{ baseUrl: ${JSON.stringify(proxy.url)}, apiKey: ${JSON.stringify(openKey)}, voiceId: undefined, model: undefined }`;
    const consentSettings = `{ baseUrl: ${JSON.stringify(values.consent ?? '')}, apiKey: ${JSON.stringify(values.key ?? '')}, voiceId: undefined, model: undefined }`;

    const llm = await startMockLlmServer({ logFile: join(outDir, 'llm-requests.jsonl') });
    const app = new AppProcess({ repoRoot, profileParent: join(repoRoot, 'tmp/e2e-profiles') });
    let run: LayoutRun | null = null;
    let created: { id: string; name: string } | undefined;
    try {
        const cdp = await app.start();
        await setUpApp(cdp, app, {
            repoRoot,
            cacheDir,
            mockBaseUrl: llm.baseUrl,
            mockModelId: MOCK_MODEL_ID,
            languageCode: 'fr',
        });
        run = new LayoutRun(cdp, outDir);
        await cdp.send('Emulation.setDeviceMetricsOverride', {
            width: 1400,
            height: 1500,
            deviceScaleFactor: 1,
            mobile: false,
        });

        console.log('Side by side, one-step server');
        for (const theme of ['light', 'dark'] as const) {
            await run.compareInTheme(theme, openSettings, 'elevenlabs-vs-compatible');
        }
        await run.setLanguage('en');
        for (const theme of ['light', 'dark'] as const) {
            await run.compareInTheme(theme, openSettings, 'elevenlabs-vs-compatible', 'en');
        }
        await run.setLanguage('fr');

        console.log('Same sections, same order');
        await run.showProvider('elevenlabs', `{ apiKey: 'xi-layout-check' }`, ELEVENLABS_CARD);
        await run.openAdvanced(ELEVENLABS_CARD);
        const eleven = await run.sections(ELEVENLABS_CARD);
        await run.showProvider('openai-compatible', openSettings, COMPATIBLE_CARD);
        await run.waitForServer();
        const closed = await run.cardText(COMPATIBLE_CARD);
        run.check(
            'the compatible server keeps cloning and the model in the closed collapse',
            !closed.includes(REFERENCE) &&
                !closed.includes('Cloner une voix') &&
                closed.includes('Paramètres avancés'),
            closed.slice(0, 600),
        );
        await run.openAdvanced(COMPATIBLE_CARD);
        await cdp.waitFor(
            `(${COMPATIBLE_CARD}?.innerText ?? '').includes('Cloner une voix')`,
            'form',
            15_000,
        );
        const server = await run.sections(COMPATIBLE_CARD);
        const order = ['Modèle', 'Cloner une voix', 'Voix fournies', 'Votre enregistrement'];
        run.check(
            'ElevenLabs and the compatible server show the same sections in the same order',
            JSON.stringify(eleven.filter((s) => order.includes(s))) ===
                JSON.stringify(server.filter((s) => order.includes(s))),
            { eleven, server },
        );

        console.log('The consent recording is optional');
        const consentBox = await cdp.evaluate<{ checked: boolean; disabled: boolean } | null>(
            `(() => { const box = ${run.addConsentBox()}; return box ? { checked: box.checked, disabled: box.disabled } : null; })()`,
        );
        const unchecked = await run.cardText(COMPATIBLE_CARD);
        run.check(
            'the clone form shows the consent box unchecked, with no consent part',
            consentBox?.checked === false &&
                consentBox.disabled === false &&
                unchecked.includes('Ajouter un enregistrement du consentement') &&
                !unchecked.includes('Enregistrement du consentement') &&
                !(await cdp.evaluate<boolean>(
                    `Boolean(document.getElementById('tts-clone-consent'))`,
                )),
            consentBox,
        );
        await run.shotBothThemes('clone-consent-unchecked-fr');
        await cdp.evaluate(`${run.addConsentBox()}.click()`);
        await sleep(400);
        const checked = await run.cardText(COMPATIBLE_CARD);
        const phrases = await consentPhrases(openServer, openKey);
        run.check(
            "checking it shows one of the server's consent phrases and the recording picker",
            checked.includes('Enregistrement du consentement') &&
                phrases.some((phrase) => checked.includes(phrase)) &&
                (await cdp.evaluate<boolean>(
                    `Boolean(document.getElementById('tts-clone-consent'))`,
                )),
            checked.slice(0, 1200),
        );
        await run.shotBothThemes('clone-consent-checked-fr');
        await cdp.evaluate(`${run.addConsentBox()}.click()`);
        await sleep(300);

        console.log('Reference voice, one-step server');
        const before = (await serverVoices(openServer, openKey)).filter(
            (v) => v.type !== 'builtin',
        );
        const enabled = await cdp.evaluate<boolean>(
            `!(${run.referenceCloneButton(COMPATIBLE_CARD)})?.disabled`,
        );
        run.check('the reference voice can be cloned in one click', enabled);
        await cdp.evaluate(`${run.referenceCloneButton(COMPATIBLE_CARD)}.click()`);
        for (let i = 0; i < 150 && !created; i++) {
            await sleep(400);
            const after = (await serverVoices(openServer, openKey)).filter(
                (v) => v.type !== 'builtin',
            );
            created = after.find((v) => !before.some((b) => b.id === v.id));
        }
        run.check(
            'the server created the reference voice',
            created?.name === 'francois_lepicard',
            created,
        );
        const chosen = await cdp
            .waitFor<boolean>(
                `window.api.tts.getSettings().then((s) => s.providers['openai-compatible'].voiceId === ${JSON.stringify(created?.id ?? '')})`,
                'chosen',
                15_000,
            )
            .then(() => true)
            .catch(() => false);
        run.check('the new voice is chosen', chosen);
        await sleep(1000);
        await run.shotBothThemes('reference-cloned-fr');
        const cloningModels = await modelsThatClone(openServer, openKey);
        const spokenBefore = proxy.log.filter((r) => r.path.startsWith('/audio/speech')).length;
        await new SettingsPage(cdp).clickText('button', 'Tester la voix');
        let preview: LoggedRequest | undefined;
        for (let i = 0; i < 600 && !preview; i++) {
            await sleep(300);
            preview = proxy.log.filter((r) => r.path.startsWith('/audio/speech'))[spokenBefore];
        }
        const frenchClones = cloningModels.includes('french');
        const expectedVoice = frenchClones ? (created?.id ?? '?') : 'estelle';
        run.check(
            frenchClones
                ? 'the real Preview on a French library reads with the cloned voice and the french model'
                : "the real Preview on a French library reads with french and estelle, since french can't use the cloned voice",
            JSON.stringify(preview?.body?.voice).includes(expectedVoice) &&
                preview?.body?.model === 'french' &&
                preview?.status === 200,
            preview,
        );
        await sleep(1500);
        const errors = await cdp.evaluate<string>(
            `[...document.querySelectorAll('.ant-message-error')].map((m) => m.innerText).join(' | ')`,
        );
        run.check('the Preview shows no error', errors === '', errors);
        const after = await cdp.evaluate<{ voiceId?: string; model?: string }>(
            `window.api.tts.getSettings().then((s) => s.providers['openai-compatible'])`,
        );
        run.check(
            'the saved choice is what the Preview read',
            after.voiceId === expectedVoice && after.model === 'french',
            after,
        );
        if (values.consent) {
            console.log('Reference voice, server that asks for consent');
            await run.showProvider('openai-compatible', consentSettings, COMPATIBLE_CARD);
            await run.waitForServer();
            await run.openAdvanced(COMPATIBLE_CARD);
            await cdp.waitFor(
                `(${COMPATIBLE_CARD}?.innerText ?? '').includes('Cloner une voix')`,
                'form',
                20_000,
            );
            const disabled = await cdp.evaluate<boolean>(
                `Boolean((${run.referenceCloneButton(COMPATIBLE_CARD)})?.disabled)`,
            );
            const box = await cdp.evaluate<{ checked: boolean; disabled: boolean } | null>(
                `(() => { const box = ${run.addConsentBox()}; return box ? { checked: box.checked, disabled: box.disabled } : null; })()`,
            );
            run.check(
                'with consent required, the reference voice is disabled and the consent box is checked and locked',
                disabled && box?.checked === true && box.disabled === true,
                box,
            );
            await cdp.evaluate(`(() => {
                const button = ${run.referenceCloneButton(COMPATIBLE_CARD)};
                const box = button.parentElement.getBoundingClientRect();
                button.parentElement.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, clientX: box.x + 4, clientY: box.y + 4 }));
            })()`);
            const tooltip = await cdp
                .waitFor<boolean>(
                    `[...document.querySelectorAll('.ant-tooltip')].some((t) => t.innerText.includes("Le clonage demande l'enregistrement du consentement"))`,
                    'tooltip',
                    5_000,
                )
                .then(() => true)
                .catch(() => false);
            run.check('the disabled reference voice says why in its tooltip', tooltip);
            await run.shotBothThemes('reference-consent-fr');
        }
    } finally {
        if (created) {
            const removed = await fetch(
                `${openServer}/audio/voices/${encodeURIComponent(created.id)}`,
                {
                    method: 'DELETE',
                    headers: openKey ? { Authorization: `Bearer ${openKey}` } : {},
                },
            );
            const left = (await serverVoices(openServer, openKey)).filter(
                (v) => v.type !== 'builtin',
            );
            console.log(
                `Deleted ${created.id}: HTTP ${removed.status}; cloned voices left: ${left.length}`,
            );
            run?.check('the cloned voice is deleted from the server', removed.ok, removed.status);
        }
        const passed = run?.results.filter((r) => r.passed).length ?? 0;
        const total = run?.results.length ?? 0;
        writeFileSync(join(outDir, 'results.json'), JSON.stringify(run?.results ?? [], null, 2));
        console.log(`\n${passed}/${total} checks passed. Output: ${outDir}`);
        await app.stop();
        await llm.close();
        proxy.server.close();
        writeFileSync(join(outDir, 'requests.json'), JSON.stringify(proxy.log, null, 2));
        if (!run || passed !== total || total === 0) process.exitCode = 1;
    }
}

await main();
