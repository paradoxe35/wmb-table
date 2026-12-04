import { parentPort } from 'node:worker_threads';
import { encodeWav } from './wav';
import { generateAudio } from './sherpa-generate';
import type { TtsModelDownloadProgress } from '@shared/tts.types';
import { resolveModelSetup, type SherpaModelOptions } from './sherpa-model-files';
import { installArchiveModel, installMmsModel, type ArchiveModelRequest } from './sherpa-installer';

interface WorkerRequest {
    id: number;
    method: string;
    args: unknown[];
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let ttsInstance: any = null;
let currentModelDir = '';
let currentConfigKey = '';

function sendProgress(
    percentage: number,
    phase: TtsModelDownloadProgress['phase'] = 'downloading',
): void {
    parentPort!.postMessage({ id: -1, result: { type: 'progress', percentage, phase } });
}

// ---------------------------------------------------------------------------
// WASM module loading
// Uses sherpa-onnx (WASM) instead of sherpa-onnx-node (native addon)
// to avoid Electron's external buffer restriction (electron/issues/35801).
// ---------------------------------------------------------------------------

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let sherpaModule: any = null;

function loadSherpa(): void {
    if (!sherpaModule) {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const sherpa = require('sherpa-onnx');
        sherpaModule = sherpa;
    }
}

// ---------------------------------------------------------------------------
// Worker methods
// ---------------------------------------------------------------------------

function initialize(modelDir: string, options: SherpaModelOptions = {}): boolean {
    const setup = resolveModelSetup(modelDir, options);
    if (!setup) return false;

    const configKey = JSON.stringify(setup.config);
    if (ttsInstance && currentConfigKey === configKey) return true;

    loadSherpa();

    // Dispose previous model only when switching to a different one
    if (ttsInstance?.free) {
        ttsInstance.free();
        ttsInstance = null;
    }

    return createTts(
        { numThreads: 1, debug: 0, provider: 'cpu', ...setup.config },
        modelDir,
        configKey,
    );
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function createTts(offlineTtsModelConfig: any, modelDir: string, configKey: string): boolean {
    ttsInstance = sherpaModule.createOfflineTts({
        offlineTtsModelConfig,
        maxNumSentences: 2,
        ruleFsts: '',
        ruleFars: '',
    });
    currentModelDir = modelDir;
    currentConfigKey = configKey;
    return true;
}

function getNumSpeakers(): number {
    return ttsInstance?.numSpeakers ?? 1;
}

function synthesize(text: string, speakerId: number, speed: number, lang?: string): string {
    if (!ttsInstance) throw new Error('Sherpa-ONNX TTS not initialized');
    const audio = generateAudio(ttsInstance, text, speakerId, speed, lang);
    const wavBuffer = encodeWav(audio.samples, audio.sampleRate);
    return wavBuffer.toString('base64');
}

function isReady(): boolean {
    return ttsInstance !== null;
}

function getModelDir(): string {
    return currentModelDir;
}

function dispose(): void {
    if (ttsInstance?.free) ttsInstance.free();
    ttsInstance = null;
    currentModelDir = '';
    currentConfigKey = '';
}

/** sherpa throws a raw pointer when it refuses a model, which reaches the reader as
 * `Error: 15029440`. Nothing is recoverable from the number, so say what happened instead. */
function serializeWorkerError(err: unknown): string {
    if (err instanceof Error) {
        return err.message;
    }

    if (typeof err === 'string') {
        return err;
    }

    return 'Cette voix ne peut pas être lue sur cet ordinateur.';
}

// ---------------------------------------------------------------------------
// Message dispatch
// ---------------------------------------------------------------------------

const methods: Record<string, (...args: never[]) => unknown> = {
    initialize,
    synthesize,
    isReady,
    getNumSpeakers,
    getModelDir,
    dispose,
    downloadModel: (request: ArchiveModelRequest) => installArchiveModel(request, sendProgress),
    downloadMmsModel: (langCode: string, modelsDir: string) =>
        installMmsModel(langCode, modelsDir, sendProgress),
};

parentPort?.on('message', async (msg: WorkerRequest) => {
    const { id, method, args } = msg;
    try {
        const fn = methods[method];
        if (!fn) throw new Error(`Unknown Sherpa worker method: ${method}`);
        const result = await fn(...(args as never[]));
        parentPort!.postMessage({ id, result });
    } catch (err) {
        parentPort!.postMessage({
            id,
            error: serializeWorkerError(err),
        });
    }
});
