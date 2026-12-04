import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

const RESOURCES = resolve(import.meta.dirname, '../../../../../resources/tts');
const ROOT = mkdtempSync(join(tmpdir(), 'sherpa-provider-'));
const MODELS = join(ROOT, 'sherpa');
const SHARED = join(ROOT, 'sherpa-shared');

const rpcCalls: { method: string; args: unknown[] }[] = [];
let installWarnings: string[] = [];
const warn = vi.hoisted(() => vi.fn());

vi.mock('electron-log', () => ({
    default: { info: vi.fn(), warn, error: vi.fn(), debug: vi.fn() },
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
            if (method === 'downloadModel') return { warnings: installWarnings };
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
    installWarnings = [];
    warn.mockClear();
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

    it('logs what the install reported without failing it', async () => {
        installWarnings = ['vocos no longer matches its pinned checksum'];

        await new SherpaProvider().downloadModel(() => {}, MATCHA);

        expect(warn).toHaveBeenCalledWith('vocos no longer matches its pinned checksum');
    });

    describe('download size', () => {
        const catalogSize = () => findCatalogModelByModelName(MATCHA)!.filesizeMb;

        it('adds the vocoder while it is missing', () => {
            expect(modelInfo(new SherpaProvider(), MATCHA)?.filesizeMb).toBeCloseTo(
                catalogSize() + 51.39,
                1,
            );
        });

        it('leaves the vocoder out once another model brought it', () => {
            installVocoder();

            expect(modelInfo(new SherpaProvider(), MATCHA)?.filesizeMb).toBe(catalogSize());
        });

        it('shows only the vocoder for a repair', () => {
            installFiles(MATCHA, ['model-steps-3.onnx', 'tokens.txt']);

            expect(modelInfo(new SherpaProvider(), MATCHA)?.filesizeMb).toBeCloseTo(51.39, 1);
        });

        it('is the catalog size for a self-contained model', () => {
            expect(modelInfo(new SherpaProvider(), PIPER)?.filesizeMb).toBe(
                findCatalogModelByModelName(PIPER)!.filesizeMb,
            );
        });
    });

    it('keeps the vocoder while another installed model uses it', async () => {
        installFiles(MATCHA, ['model-steps-3.onnx', 'tokens.txt']);
        installFiles(MATCHA_FA, ['model.onnx', 'tokens.txt']);
        installVocoder();

        await new SherpaProvider().deleteModel(MATCHA);

        expect(existsSync(join(MODELS, MATCHA))).toBe(false);
        expect(existsSync(VOCODER)).toBe(true);
    });

    it('keeps the vocoder for another Matcha folder, even an incomplete one', async () => {
        installFiles(MATCHA, ['model-steps-3.onnx', 'tokens.txt']);
        installFiles('matcha-icefall-zh-baker', ['tokens.txt']);
        installVocoder();

        await new SherpaProvider().deleteModel(MATCHA);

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

describe('SherpaProvider with an installed voice the catalog no longer offers', () => {
    const RETIRED = 'vits-piper-fr_FR-siwis-low-int8';

    it('lists it as installed and not recommended, under its catalog name', async () => {
        installFiles(RETIRED, ['fr_FR-siwis-low.onnx', 'tokens.txt']);
        const provider = new SherpaProvider();

        expect(modelInfo(provider, RETIRED)).toMatchObject({
            installed: true,
            notRecommended: true,
            voiceName: 'siwis',
        });
        expect((await provider.getInfo()).voices).toContainEqual(
            expect.objectContaining({ id: `${RETIRED}:0`, name: 'siwis' }),
        );
    });

    it('lists a redundant half-precision build the same way', () => {
        const FP16 = 'vits-piper-fr_FR-tom-medium-fp16';
        installFiles(FP16, ['fr_FR-tom-medium.onnx', 'tokens.txt']);

        expect(modelInfo(new SherpaProvider(), FP16)).toMatchObject({
            installed: true,
            notRecommended: true,
        });
    });

    it('is not listed once deleted', async () => {
        installFiles(RETIRED, ['fr_FR-siwis-low.onnx', 'tokens.txt']);
        const provider = new SherpaProvider();

        await provider.deleteModel(RETIRED);

        expect(modelInfo(provider, RETIRED)).toBeUndefined();
    });
});
