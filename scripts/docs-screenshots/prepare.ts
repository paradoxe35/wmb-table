import { cpSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import type { ResolvedTheme } from '@shared/theme';
import { MOCK_MODEL_ID } from '../../tests/e2e/mock-llm/scenario';
import type { StudyContent } from './content/types';
import type { DocsApp } from './docs-app';
import { StudySeeder, type SeedResult } from './seed';

export const STUDY_PROVIDER_ID = 'study-assistant';

/** The assistant used by the chat screenshots: the mock LLM, under a plain name. */
export async function enableStudyAssistant(app: DocsApp, mockBaseUrl: string): Promise<void> {
    await app.evaluate(
        `window.api.ai.updateSettings(${JSON.stringify({
            enabled: true,
            activeProvider: STUDY_PROVIDER_ID,
            customProviders: [
                {
                    id: STUDY_PROVIDER_ID,
                    name: 'Assistant',
                    baseUrl: mockBaseUrl,
                    apiKey: '',
                    defaultModel: MOCK_MODEL_ID,
                    model: MOCK_MODEL_ID,
                },
            ],
        })})`,
    );
    await app.evaluate(
        `window.api.ai.fetchProviderModels({ providerId: ${JSON.stringify(STUDY_PROVIDER_ID)} })`,
    );
}

/**
 * A local Sherpa voice for the page language, so "Read from here" and the voice settings show
 * as they do once a reader has picked a voice. The model is cached next to the sermon packs.
 */
async function installVoice(app: DocsApp, cacheDir: string): Promise<void> {
    const cachedModels = join(cacheDir, 'tts-models');
    const appModels = join(app.process.appDataDir, 'tts-models');
    if (existsSync(cachedModels)) cpSync(cachedModels, appModels, { recursive: true });
    await app.evaluate(
        `(async () => {
            const models = await window.api.tts.getProviderModels('sherpa');
            const [smallest] = models
                .filter((model) => model.langCode.includes(${JSON.stringify(app.lang)}))
                .sort((a, b) => (a.filesizeMb ?? 1e9) - (b.filesizeMb ?? 1e9));
            if (!smallest) throw new Error('No Sherpa voice for ${app.lang}');
            if (!smallest.installed) await window.api.tts.downloadModel('sherpa', smallest.modelName);
            await window.api.tts.updateSettings({ activeProvider: 'sherpa' });
        })()`,
        600_000,
    );
    cpSync(appModels, cachedModels, { recursive: true });
    await removeOtherLanguageVoices(app);
}

/** The shared cache holds the voices of every guide language; a reader has only their own. */
async function removeOtherLanguageVoices(app: DocsApp): Promise<void> {
    await app.evaluate(
        `(async () => {
            const models = await window.api.tts.getProviderModels('sherpa');
            for (const model of models) {
                if (model.installed && !model.langCode.includes(${JSON.stringify(app.lang)})) {
                    await window.api.tts.deleteProviderModel('sherpa', model.modelName);
                }
            }
        })()`,
    );
}

/** Downloads the content language's Bible when the app does not bundle one, as a reader would. */
async function installBible(app: DocsApp, abbreviation: string): Promise<void> {
    await app.evaluate(
        `(async () => {
            const abbreviation = ${JSON.stringify(abbreviation)};
            if ((await window.api.bible.getActiveVersion())?.abbreviation === abbreviation) return;
            const versions = await window.api.bible.refreshIndex();
            const version = versions.find((candidate) => candidate.abbreviation === abbreviation);
            if (!version) throw new Error('No Bible ' + abbreviation + ' in the Bible list');
            if (!version.available) await window.api.bible.downloadVersion(abbreviation);
            await window.api.bible.switchVersion(abbreviation);
        })()`,
        600_000,
    );
}

/** Installs the library and books, picks the languages and theme, and seeds the study data. */
export async function prepareProfile(
    app: DocsApp,
    content: StudyContent,
    mockBaseUrl: string,
    theme: ResolvedTheme,
): Promise<SeedResult> {
    const { lang } = content;
    console.log(`\ninstalling the ${lang} sermon library...`);
    await app.installLanguagePack();
    if (!app.installBookPack(lang)) {
        throw new Error(
            `No book pack in tmp/books-packs/${lang}/index (unzip index-books-${lang}.zip there)`,
        );
    }
    await app.evaluate(`(async () => {
        await window.api.app.setUiLanguage('auto');
        await window.api.app.setContentLanguage(${JSON.stringify(lang)});
        await window.api.app.setThemeMode(${JSON.stringify(theme)});
        await window.api.app.setSidebarStatus(false);
        await window.api.app.initialize();
        const stored = JSON.parse(localStorage.getItem('wmb-theme') ?? '{"state":{}}');
        stored.state.uiLanguagePreference = 'auto';
        stored.state.themeMode = ${JSON.stringify(theme)};
        localStorage.setItem('wmb-theme', JSON.stringify(stored));
        const used = { ai: true, tts: true, backup: true };
        localStorage.setItem('wmb-feature-reminders', JSON.stringify({
            state: { used, hiddenUntilByKey: { ai: null, tts: null, backup: null }, sessionHiddenUntil: null },
            version: 0,
        }));
    })()`);
    if (content.bibleVersion) {
        console.log(`installing the ${content.bibleVersion} Bible...`);
        await installBible(app, content.bibleVersion);
    }
    await enableStudyAssistant(app, mockBaseUrl);
    console.log('installing a voice...');
    await installVoice(app, app.options.cacheDir);
    console.log('seeding the study profile...');
    const seed = await new StudySeeder(app, content).seed();
    await app.reload();
    return seed;
}
