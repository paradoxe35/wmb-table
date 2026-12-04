import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

const RESOURCES = resolve(import.meta.dirname, '../../../../../resources/tts');
const ROOT = mkdtempSync(join(tmpdir(), 'sherpa-provider-'));
const MODELS = join(ROOT, 'sherpa');
const SHARED = join(ROOT, 'sherpa-shared');

const rpcCalls: { method: string; args: unknown[] }[] = [];

vi.mock('electron-log', () => ({
    default: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('@main/lib/app-paths', () => ({
    getTtsModelsDir: () => ROOT,
    getTtsResourceDir: () => RESOURCES,
}));
vi.mock('@main/lib/simple-cache', () => ({
    SimpleCache: class {
        getStale() {
            return null;
        }
        get() {
            return null;
        }
        set() {}
    },
}));
vi.mock('@main/services/tts/sherpa-catalog-remote', () => ({
    getRemoteCatalogEntries: () => [],
    refreshSherpaCatalog: () => Promise.resolve(),
}));
vi.mock('@main/services/tts/sherpa.worker?modulePath', () => ({ default: 'sherpa.worker.js' }));
vi.mock('@main/services/tts/silence', () => ({ trimWavSilence: vi.fn() }));
vi.mock('@main/services/tts/worker-rpc', () => ({
    WorkerRpc: class {
        onProgressEvent = null;
        async call(method: string, ...args: unknown[]) {
            rpcCalls.push({ method, args });
            if (method === 'initialize') return true;
            if (method === 'getNumSpeakers') return 1;
            return undefined;
        }
        dispose() {}
    },
}));

const { SherpaProvider } = await import('@main/services/tts/sherpa.provider');
const { findCatalogModelByModelName } = await import('@main/services/tts/sherpa-catalog-data');

const MATCHA = 'matcha-icefall-en_US-ljspeech';
const MATCHA_FA = 'matcha-tts-fa_en-musa';
const PIPER = 'vits-piper-fr_FR-siwis-medium';
const VOCODER = join(SHARED, 'vocos-22khz-univ.onnx');

function installFiles(modelName: string, files: string[]) {
    const dir = join(MODELS, modelName);
    mkdirSync(dir, { recursive: true });
    for (const file of files) writeFileSync(join(dir, file), '');
}

function installVocoder() {
    mkdirSync(SHARED, { recursive: true });
    writeFileSync(VOCODER, '');
}

const modelInfo = (provider: InstanceType<typeof SherpaProvider>, name: string) =>
    provider.getAvailableModels().find((m) => m.modelName === name);

beforeEach(() => {
    rmSync(MODELS, { recursive: true, force: true });
    rmSync(SHARED, { recursive: true, force: true });
    rpcCalls.length = 0;
});

afterAll(() => {
    rmSync(ROOT, { recursive: true, force: true });
});

describe('SherpaProvider with shared model files', () => {
    it('does not count a Matcha model without its vocoder as installed', async () => {
        installFiles(MATCHA, ['model-steps-3.onnx', 'tokens.txt']);
        const provider = new SherpaProvider();

        expect(modelInfo(provider, MATCHA)?.installed).toBe(false);
        expect((await provider.getInfo()).availableModels).toEqual([]);
        expect(await provider.isModelReady()).toBe(false);
    });

    it('counts it installed once the vocoder is in the shared folder', async () => {
        installFiles(MATCHA, ['model-steps-3.onnx', 'tokens.txt']);
        installVocoder();
        const provider = new SherpaProvider();

        expect(modelInfo(provider, MATCHA)?.installed).toBe(true);
        expect((await provider.getInfo()).availableModels).toEqual([MATCHA]);
    });

    it('loads the model with the shared vocoder handed to the worker', async () => {
        installFiles(MATCHA, ['model-steps-3.onnx', 'tokens.txt']);
        installVocoder();
        const provider = new SherpaProvider();

        await provider.synthesize({ text: 'Hello', language: 'en', model: MATCHA } as never);

        const init = rpcCalls.find((call) => call.method === 'initialize');
        expect(init?.args).toEqual([
            join(MODELS, MATCHA),
            { engine: 'icefall', language: 'en', companions: { vocoder: VOCODER } },
        ]);
    });

    it('asks the worker for the archive and the vocoder in one install', async () => {
        const provider = new SherpaProvider();

        await provider.downloadModel(() => {}, MATCHA);

        const download = rpcCalls.find((call) => call.method === 'downloadModel');
        expect(download?.args).toEqual([
            expect.objectContaining({
                modelName: MATCHA,
                modelsDir: MODELS,
                url: findCatalogModelByModelName(MATCHA)?.url,
                dependencies: [expect.objectContaining({ path: VOCODER, sizeBytes: 53_884_024 })],
            }),
        ]);
    });

    it('asks for no shared file for a self-contained model', async () => {
        const provider = new SherpaProvider();

        await provider.downloadModel(() => {}, PIPER);

        const download = rpcCalls.find((call) => call.method === 'downloadModel');
        expect(download?.args[0]).toMatchObject({ modelName: PIPER, dependencies: [] });
    });

    it('shows the vocoder in the download size', () => {
        const provider = new SherpaProvider();
        const catalogSize = findCatalogModelByModelName(MATCHA)!.filesizeMb;

        expect(modelInfo(provider, MATCHA)?.filesizeMb).toBeCloseTo(catalogSize + 51.39, 1);
        expect(modelInfo(provider, PIPER)?.filesizeMb).toBe(
            findCatalogModelByModelName(PIPER)!.filesizeMb,
        );
    });

    it('keeps the vocoder while another installed model uses it', async () => {
        installFiles(MATCHA, ['model-steps-3.onnx', 'tokens.txt']);
        installFiles(MATCHA_FA, ['model.onnx', 'tokens.txt']);
        installVocoder();

        await new SherpaProvider().deleteModel(MATCHA);

        expect(existsSync(join(MODELS, MATCHA))).toBe(false);
        expect(existsSync(VOCODER)).toBe(true);
    });

    it('removes the vocoder with the last model that used it', async () => {
        installFiles(MATCHA, ['model-steps-3.onnx', 'tokens.txt']);
        installFiles(PIPER, ['fr_FR-siwis-medium.onnx', 'tokens.txt']);
        installVocoder();

        await new SherpaProvider().deleteModel(MATCHA);

        expect(existsSync(VOCODER)).toBe(false);
        expect(existsSync(join(MODELS, PIPER))).toBe(true);
    });
});
