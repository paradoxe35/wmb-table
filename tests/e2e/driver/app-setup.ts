import {
    copyFileSync,
    existsSync,
    mkdirSync,
    readdirSync,
    renameSync,
    writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { GITHUB_RELEASE_DOWNLOAD_BASE } from '@shared/constants';
import type { AppProcess } from './app-process';
import type { CdpSession } from './cdp';

export const MOCK_PROVIDER_ID = 'mock-llm';

const REMINDER_SNOOZE_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * The "did you know" reminders open over the sidebar once a session has run 90 s, at any point
 * of a case, so the run snoozes them in the store their close button writes to.
 */
function snoozeFeatureReminders(): string {
    const stored = {
        state: {
            used: { ai: false, tts: false, backup: false },
            hiddenUntilByKey: { ai: null, tts: null, backup: null },
            sessionHiddenUntil: Date.now() + REMINDER_SNOOZE_MS,
        },
        version: 0,
    };
    return `localStorage.setItem('wmb-feature-reminders', ${JSON.stringify(JSON.stringify(stored))})`;
}

export interface AppSetupOptions {
    repoRoot: string;
    cacheDir: string;
    mockBaseUrl: string;
    mockModelId: string;
    languageCode?: string;
}

interface AvailableLanguage {
    code: string;
    filesize: number;
}

async function pickSmallestLanguage(cdp: CdpSession): Promise<string> {
    const available = await cdp.evaluate<AvailableLanguage[]>(
        'window.api.languages.getAvailable()',
    );
    const [smallest] = [...available].sort((a, b) => a.filesize - b.filesize);
    return smallest.code;
}

function languageArchiveUrl(repoRoot: string, code: string): string {
    const db = new DatabaseSync(join(repoRoot, 'resources/database/data.sqlite'), {
        readOnly: true,
    });
    try {
        const row = db.prepare('SELECT url FROM language WHERE code = ?').get(code) as
            { url: string } | undefined;
        if (!row) throw new Error(`Language "${code}" is not in the reference database`);
        return row.url;
    } finally {
        db.close();
    }
}

export async function ensureCachedArchive(
    options: Pick<AppSetupOptions, 'repoRoot' | 'cacheDir'>,
    code: string,
): Promise<string> {
    const cached = join(options.cacheDir, `index-${code}.zip`);
    if (existsSync(cached)) return cached;
    mkdirSync(options.cacheDir, { recursive: true });
    const response = await fetch(languageArchiveUrl(options.repoRoot, code));
    if (!response.ok) {
        throw new Error(`Language pack download failed: HTTP ${response.status}`);
    }
    const partial = `${cached}.part`;
    writeFileSync(partial, Buffer.from(await response.arrayBuffer()));
    renameSync(partial, cached);
    return cached;
}

/**
 * The app reuses a finished download it finds at its temporary archive path (when the size
 * matches the remote file), so seeding that path skips the download on every run.
 */
async function installLanguagePack(
    cdp: CdpSession,
    app: AppProcess,
    options: AppSetupOptions,
): Promise<string> {
    const code = options.languageCode ?? (await pickSmallestLanguage(cdp));
    const archive = await ensureCachedArchive(options, code);
    const indexesDir = join(app.appDataDir, 'indexes');
    mkdirSync(indexesDir, { recursive: true });
    copyFileSync(archive, join(indexesDir, `.tmp-${code}.primary.zip.download`));
    await cdp.evaluate(`window.api.languages.install(${JSON.stringify(code)})`, 300_000);
    return code;
}

/**
 * Book packs are never downloaded by the app on its own; the e2e run seeds the English one, and
 * the library language's when the repo has it, the way an install leaves them: the zip's
 * `index/` folder flattened, without Tantivy lock files.
 */
function seedBookPack(app: AppProcess, options: AppSetupOptions, language: string): boolean {
    const source = join(options.repoRoot, `tmp/books-packs/${language}/index`);
    if (!existsSync(join(source, 'meta.json'))) return false;
    const target = join(app.appDataDir, 'books', language);
    mkdirSync(target, { recursive: true });
    for (const file of readdirSync(source)) {
        if (!file.startsWith('.tantivy-')) copyFileSync(join(source, file), join(target, file));
    }
    return true;
}

interface BibleIndexEntry {
    langCode: string;
    abbreviation: string;
    fileName: string;
}

/**
 * Bibles are never downloaded by the app on its own; the run seeds the one the Bible tab offers
 * for the library language (King James without one), cached once like the language packs.
 */
async function seedBible(
    app: AppProcess,
    options: Pick<AppSetupOptions, 'cacheDir'>,
    language: string,
): Promise<void> {
    const response = await fetch(`${GITHUB_RELEASE_DOWNLOAD_BASE}/bible-index.json`);
    if (!response.ok) throw new Error(`Bible index download failed: HTTP ${response.status}`);
    const index = (await response.json()) as BibleIndexEntry[];
    const version =
        index.find((entry) => entry.langCode === language) ??
        index.find((entry) => entry.abbreviation === 'kjv');
    if (!version) throw new Error(`No Bible for "${language}" in the release index`);

    const cached = join(options.cacheDir, version.fileName);
    if (!existsSync(cached)) {
        mkdirSync(options.cacheDir, { recursive: true });
        const file = await fetch(`${GITHUB_RELEASE_DOWNLOAD_BASE}/${version.fileName}`);
        if (!file.ok) throw new Error(`Bible download failed: HTTP ${file.status}`);
        writeFileSync(`${cached}.part`, Buffer.from(await file.arrayBuffer()));
        renameSync(`${cached}.part`, cached);
    }
    const biblesDir = join(app.appDataDir, 'databases', 'bibles');
    mkdirSync(biblesDir, { recursive: true });
    copyFileSync(cached, join(biblesDir, version.fileName));
}

/** Lists the models like the settings page does, which is also how the app learns their limits. */
async function configureMockProvider(cdp: CdpSession, options: AppSetupOptions): Promise<void> {
    const provider = {
        id: MOCK_PROVIDER_ID,
        name: 'Mock LLM',
        baseUrl: options.mockBaseUrl,
        apiKey: 'mock-key',
        defaultModel: options.mockModelId,
        model: options.mockModelId,
    };
    await cdp.evaluate(
        `window.api.ai.updateSettings(${JSON.stringify({
            enabled: true,
            activeProvider: MOCK_PROVIDER_ID,
            customProviders: [provider],
        })})`,
    );
    const models = await cdp.evaluate<{ id: string }[]>(
        `window.api.ai.fetchProviderModels({ providerId: ${JSON.stringify(MOCK_PROVIDER_ID)} })`,
    );
    if (!models.some((model) => model.id === options.mockModelId)) {
        throw new Error(`The app did not list the mock model: ${JSON.stringify(models)}`);
    }
}

/** Prepares a fresh profile through the app's own preload API, then reloads the window. */
export async function setUpApp(
    cdp: CdpSession,
    app: AppProcess,
    options: AppSetupOptions,
): Promise<{ languageCode: string; bookPackSeeded: boolean }> {
    await cdp.waitFor('typeof window.api?.app?.isInitialized === "function"', 'preload API');
    const languageCode = await installLanguagePack(cdp, app, options);
    const bookPackSeeded = seedBookPack(app, options, 'en');
    if (languageCode !== 'en') seedBookPack(app, options, languageCode);
    await seedBible(app, options, languageCode);
    await cdp.evaluate(snoozeFeatureReminders());
    await cdp.evaluate(`(async () => {
        await window.api.app.setUiLanguage('fr');
        await window.api.app.setContentLanguage(${JSON.stringify(languageCode)});
        await window.api.app.setThemeMode('system');
        await window.api.app.initialize();
    })()`);
    await configureMockProvider(cdp, options);
    await cdp.reload();
    await cdp.waitFor('window.api.bible.getActiveVersion()', 'the seeded Bible');
    return { languageCode, bookPackSeeded };
}
