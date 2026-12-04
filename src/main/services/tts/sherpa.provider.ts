import { existsSync, readdirSync, readFileSync, mkdirSync, type Dirent } from 'node:fs';
import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import log from 'electron-log';
import type { TtsProvider } from './provider';
import type {
    TtsProviderType,
    TtsProviderInfo,
    TtsProviderSettings,
    TtsSynthesizeRequest,
    TtsSynthesizeResult,
    TtsModelInfo,
    TtsVoice,
    TtsCompatibilityResult,
} from '@shared/tts.types';
import { normalizeLanguageCode, voiceLanguageCode } from '@shared/tts.types';
import { sherpaVoiceId, sherpaVoiceModel, sherpaVoiceSpeaker } from '@shared/sherpa-voice-id';
import {
    entrySupportsLang,
    normalizeLangCodes,
    resolveSpeakerCount,
    resolveEngineLanguage,
} from './sherpa-catalog';
import { findModelDependencies, orphanedDependencies } from './sherpa-catalog-dependencies';
import { isLoadableModel, type SherpaModelOptions } from './sherpa-model-files';
import { listSherpaModels } from './sherpa-model-list';
import type { ArchiveModelRequest, DependencyFile, InstallReport } from './sherpa-installer';
import { SimpleCache } from '@main/lib/simple-cache';
import { getAllCatalogModels, findCatalogModelByModelName } from './sherpa-catalog-data';
import { refreshSherpaCatalog } from './sherpa-catalog-remote';
import { getTtsModelsDir } from '@main/lib/app-paths';
import { WorkerRpc } from './worker-rpc';
import type { TtsProviderDownloadProgress } from './provider';
import workerPath from './sherpa.worker?modulePath';
import { trimWavSilence } from './silence';
import { normalizeForSpeech, speechTextVersion } from './text-normalizer';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function getSherpaModelsDir(): string {
    const dir = join(getTtsModelsDir(), 'sherpa');
    mkdirSync(dir, { recursive: true });
    return dir;
}

/** Files several models share, kept apart so deleting one model never takes them away. */
function getSherpaSharedDir(): string {
    return join(getTtsModelsDir(), 'sherpa-shared');
}

function dependencyFiles(modelName: string): DependencyFile[] {
    return findModelDependencies(modelName).map((dep) => ({
        url: dep.url,
        path: join(getSherpaSharedDir(), dep.fileName),
        sizeBytes: dep.sizeBytes,
        sha256: dep.sha256,
    }));
}

function modelOptions(modelName: string, language?: string): SherpaModelOptions {
    const entry = findCatalogModelByModelName(modelName);
    const companions = Object.fromEntries(
        findModelDependencies(modelName).map((dep) => [
            dep.role,
            join(getSherpaSharedDir(), dep.fileName),
        ]),
    );
    return { engine: entry?.engine, language: resolveEngineLanguage(entry, language), companions };
}

/** Installed means it loads: a model still missing a shared file is offered for download again. */
function isModelInstalled(modelName: string): boolean {
    return isLoadableModel(join(getSherpaModelsDir(), modelName), modelOptions(modelName));
}

interface ModelMeta {
    numSpeakers: number;
    speakerIdMap: Record<string, number>;
}

/** The engine reports its speaker count once loaded; remember it so the list is right after. */
const speakerCountCache = (modelName: string) =>
    new SimpleCache<number>(`sherpa-speakers:${modelName}`);

function getLearnedSpeakerCount(modelName: string): number | undefined {
    const value = speakerCountCache(modelName).getStale();
    return typeof value === 'number' && value > 0 ? value : undefined;
}

function rememberSpeakerCount(modelName: string, count: number): void {
    if (count > 0) speakerCountCache(modelName).set(count);
}

function readModelMeta(modelName: string): ModelMeta {
    const dir = join(getSherpaModelsDir(), modelName);
    try {
        const metaFile = readdirSync(dir).find((f) => f.endsWith('.onnx.json'));
        if (!metaFile) return { numSpeakers: 1, speakerIdMap: {} };
        const meta = JSON.parse(readFileSync(join(dir, metaFile), 'utf-8'));
        return {
            numSpeakers: meta.num_speakers ?? 1,
            speakerIdMap: meta.speaker_id_map ?? {},
        };
    } catch {
        return { numSpeakers: 1, speakerIdMap: {} };
    }
}

function listFolder(dir: string, keep: (entry: Dirent) => boolean): string[] {
    try {
        return readdirSync(dir, { withFileTypes: true })
            .filter(keep)
            .map((entry) => entry.name);
    } catch {
        return [];
    }
}

function getModelFolderNames(): string[] {
    return listFolder(getSherpaModelsDir(), (entry) => entry.isDirectory());
}

function getInstalledModelNames(): string[] {
    return getModelFolderNames().filter(isModelInstalled);
}

function getLangCodesForModel(modelName: string): string[] {
    if (modelName.startsWith('mms-')) return [normalizeLanguageCode(modelName.slice(4))];
    const entry = findCatalogModelByModelName(modelName);
    if (entry) {
        return normalizeLangCodes(entry.langCode);
    }
    const parts = modelName.split('-');
    if (parts.length >= 3) {
        const langPart = parts[2].split('_')[0];
        if (langPart.length === 2 || langPart.length === 3) {
            return [normalizeLanguageCode(langPart)];
        }
    }
    return ['en'];
}

// ---------------------------------------------------------------------------
// Provider
// ---------------------------------------------------------------------------

export class SherpaProvider implements TtsProvider {
    readonly type: TtsProviderType = 'sherpa';
    readonly trimSilence = trimWavSilence;
    private speakerId = 0;
    private speed = 1.0;
    private activeModel = '';
    private initialized = false;
    private initPromise: Promise<void> | null = null;
    private readonly rpc = new WorkerRpc(workerPath, 'sherpa');

    audioPipelineVersion(): string {
        return `sherpa-${speechTextVersion()}`;
    }

    async getInfo(): Promise<TtsProviderInfo> {
        const installed = getInstalledModelNames();
        const installedSet = new Set(installed);
        const voices: TtsVoice[] = [];

        for (const name of installed) {
            const langCodes = getLangCodesForModel(name);
            const entry = findCatalogModelByModelName(name);
            const meta = readModelMeta(name);
            const speakerIdMap = meta.speakerIdMap;
            const numSpeakers = resolveSpeakerCount(getLearnedSpeakerCount(name), meta.numSpeakers);

            if (numSpeakers <= 1) {
                voices.push({
                    id: sherpaVoiceId(name),
                    name: entry?.name ?? name.replace(/[-_]/g, ' '),
                    languageCodes: langCodes,
                });
            } else {
                const speakerNames = Object.keys(speakerIdMap);
                for (let i = 0; i < numSpeakers; i++) {
                    const speakerName = speakerNames.find((k) => speakerIdMap[k] === i);
                    voices.push({
                        // Unnamed speakers are numbered by the interface, in its own language.
                        id: sherpaVoiceId(name, i),
                        name: speakerName ?? '',
                        languageCodes: langCodes,
                    });
                }
            }
        }

        const supportedLangs = [...new Set(installed.flatMap(getLangCodesForModel))];

        return {
            type: 'sherpa',
            locality: 'local',
            displayName: 'Sherpa-ONNX TTS',
            supportedLanguages: supportedLangs,
            supportsVoiceCloning: false,
            supportsStreaming: false,
            voices,
            defaultModel: installed[0] ?? null,
            availableModels: installed,
            requiresApiKey: false,
            requiresModelDownload: true,
            modelDownloaded: installedSet.size > 0,
        };
    }

    async checkCompatibility(
        langCode: string,
        cfg?: TtsProviderSettings,
    ): Promise<TtsCompatibilityResult> {
        const code = voiceLanguageCode(langCode);
        const installed = getInstalledModelNames();

        if (installed.length === 0) {
            return { supported: false, reason: 'model_not_downloaded' };
        }

        // If a specific voice is configured, validate that model's language
        if (cfg?.model) {
            const modelName = cfg.model;
            if (modelName && installed.includes(modelName)) {
                return getLangCodesForModel(modelName).includes(code)
                    ? { supported: true }
                    : { supported: false, reason: 'no_model_for_language' };
            }
        }

        // No voice configured: check if any installed model supports the language
        return installed.some((name) => getLangCodesForModel(name).includes(code))
            ? { supported: true }
            : { supported: false, reason: 'no_model_for_language' };
    }

    async synthesize(request: TtsSynthesizeRequest): Promise<TtsSynthesizeResult> {
        // A voice id names its own model, so auditioning one needs no `model` alongside it.
        const modelName = request.voiceId ? sherpaVoiceModel(request.voiceId) : request.model;
        const sid = request.voiceId ? sherpaVoiceSpeaker(request.voiceId) : this.speakerId;

        await this.ensureInitialized(modelName, request.language);
        const speed = request.rate ?? this.speed;
        const lang = resolveEngineLanguage(
            findCatalogModelByModelName(this.activeModel),
            request.language,
        );
        const text = normalizeForSpeech(request.text, request.language);
        log.debug(`Sherpa reads (${request.language}): ${text}`);
        const audioBase64 = await this.rpc.call<string>('synthesize', text, sid, speed, lang);
        return { audioBase64, mimeType: 'audio/wav' };
    }

    async downloadModel(
        onProgress: (progress: TtsProviderDownloadProgress) => void,
        modelName?: string,
    ): Promise<void> {
        if (!modelName) {
            throw new Error('Le nom du modèle est requis pour le téléchargement Sherpa.');
        }

        this.rpc.onProgressEvent = (event) => {
            onProgress({
                percentage: event.percentage,
                phase: event.phase as TtsProviderDownloadProgress['phase'],
            });
        };

        try {
            onProgress({ percentage: 0, phase: 'downloading' });

            if (modelName.startsWith('mms-')) {
                const langCode = modelName.slice(4);
                await this.rpc.call<void>('downloadMmsModel', langCode, getSherpaModelsDir());
            } else {
                const entry = findCatalogModelByModelName(modelName);
                if (!entry) {
                    throw new Error('Modèle Sherpa inconnu.');
                }

                const request: ArchiveModelRequest = {
                    url: entry.url,
                    modelName: entry.modelName,
                    modelsDir: getSherpaModelsDir(),
                    archiveSizeBytes: entry.filesizeMb * 1024 * 1024,
                    dependencies: dependencyFiles(entry.modelName),
                };
                const report = await this.rpc.call<InstallReport>('downloadModel', request);
                for (const warning of report.warnings) log.warn(warning);
            }

            // Worker already sends 100% progress via RPC — no need to call again
            await this.learnVoices(modelName);
        } finally {
            this.rpc.onProgressEvent = null;
        }
    }

    /**
     * Loads a freshly installed model once so the engine can report how many voices it
     * holds. Only the loaded engine knows: an asset name never carries the count, so
     * without this a multi-voice model offers a single voice until it is first spoken.
     */
    private async learnVoices(modelName: string): Promise<void> {
        try {
            await this.ensureInitialized(modelName);
        } catch (error) {
            log.warn(`Lecture des voix de ${modelName} impossible`, error);
        }
    }

    async isModelReady(): Promise<boolean> {
        return getInstalledModelNames().length > 0;
    }

    getAvailableModels(): TtsModelInfo[] {
        // Only this screen needs the upstream list, so this is where it is worth fetching.
        void refreshSherpaCatalog();

        const folders = getModelFolderNames();
        return listSherpaModels(getAllCatalogModels(), findCatalogModelByModelName, {
            installed: new Set(folders.filter(isModelInstalled)),
            unpacked: new Set(
                folders.filter((name) => isLoadableModel(join(getSherpaModelsDir(), name))),
            ),
            sharedFiles: new Set(listFolder(getSherpaSharedDir(), (entry) => entry.isFile())),
        });
    }

    async deleteModel(modelName: string): Promise<void> {
        // The engine holds the model files open, and Windows refuses to unlink an open file.
        if (this.activeModel === modelName) {
            this.initialized = false;
            this.activeModel = '';
            await this.rpc.call('dispose').catch(() => {});
        }

        const dir = join(getSherpaModelsDir(), modelName);
        if (existsSync(dir)) {
            await rm(dir, { recursive: true, force: true });
        }

        for (const dep of orphanedDependencies(modelName, getModelFolderNames())) {
            await rm(join(getSherpaSharedDir(), dep.fileName), { force: true });
        }
    }

    setConfig(settings: TtsProviderSettings): void {
        if (settings.voiceId) {
            this.speakerId = sherpaVoiceSpeaker(settings.voiceId);
        }
        if (settings.model && settings.model !== this.activeModel) {
            this.activeModel = settings.model;
            this.initialized = false;
        }
    }

    resolveConfigForLanguage(
        langCode: string,
        cfg?: TtsProviderSettings,
    ): Partial<TtsProviderSettings> | null {
        const code = voiceLanguageCode(langCode);
        const installed = getInstalledModelNames();

        // If the configured model already serves this language, no change needed
        if (cfg?.model) {
            const modelName = cfg.model;
            if (modelName && installed.includes(modelName)) {
                if (getLangCodesForModel(modelName).includes(code)) {
                    return null;
                }
            }
        }

        // Find the first installed model whose language matches
        const compatibleModel = installed.find((name) => getLangCodesForModel(name).includes(code));

        if (!compatibleModel) {
            // No installed model for this language — clear voice so UI reflects incompatibility
            return { voiceId: '', model: '' };
        }

        return { voiceId: sherpaVoiceId(compatibleModel), model: compatibleModel };
    }

    async previewVoice(request: TtsSynthesizeRequest): Promise<TtsSynthesizeResult> {
        return this.synthesize(request);
    }

    dispose(): void {
        this.rpc.call('dispose').catch(() => {});
        this.rpc.dispose();
        this.initialized = false;
        log.info('Sherpa-ONNX TTS provider disposed');
    }

    private async ensureInitialized(modelName?: string, language?: string): Promise<void> {
        // If already initializing, wait for it to finish
        if (this.initPromise) {
            await this.initPromise;
        }

        const target = modelName || this.findModelForLanguage(language) || this.activeModel;
        if (this.initialized && (!target || target === this.activeModel)) return;

        const model = target || getInstalledModelNames()[0];
        if (!model) throw new Error('Aucun modèle Sherpa-ONNX installé');

        // Serialize: only one initialization at a time
        this.initPromise = this.initializeModel(model, language).finally(() => {
            this.initPromise = null;
        });
        await this.initPromise;
    }

    private findModelForLanguage(language?: string): string | undefined {
        if (!language) return undefined;
        const code = voiceLanguageCode(language);
        const installed = getInstalledModelNames();

        // Prefer non-MMS model (typically higher quality)
        const nonMms = getAllCatalogModels().find(
            (m) =>
                m.engine !== 'mms' && entrySupportsLang(m, code) && installed.includes(m.modelName),
        );
        if (nonMms) return nonMms.modelName;

        return installed.find((name) => getLangCodesForModel(name).includes(code));
    }

    private async initializeModel(modelName: string, language?: string): Promise<void> {
        if (!isModelInstalled(modelName)) {
            throw new Error(`Modèle Sherpa-ONNX non trouvé: ${modelName}`);
        }
        const ok = await this.rpc.call<boolean>(
            'initialize',
            join(getSherpaModelsDir(), modelName),
            modelOptions(modelName, language),
        );
        if (!ok) throw new Error(`Échec d'initialisation du modèle: ${modelName}`);
        this.activeModel = modelName;
        this.initialized = true;

        // The loaded engine is the only exact source; remember it so the voice list is
        // right from now on, whatever the model shipped as metadata.
        try {
            rememberSpeakerCount(modelName, await this.rpc.call<number>('getNumSpeakers'));
        } catch {
            // A model that cannot report its speakers keeps the catalog estimate.
        }
    }
}
