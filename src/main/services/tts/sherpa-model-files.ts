import { existsSync, readdirSync } from 'node:fs';
import { basename, extname, join } from 'node:path';
import type { SherpaDependencyRole } from './sherpa-catalog-dependencies';

/**
 * Reads a model folder and works out which sherpa engine loads it and with which files.
 * The installer, the provider and the worker all ask this one place, so "installed" and
 * "loads" can never disagree.
 */

export type SherpaCompanionFiles = Partial<Record<SherpaDependencyRole, string>>;

export interface SherpaModelOptions {
    /** The catalog engine: Kitten and Kokoro ship the same files and only this tells them apart. */
    engine?: string;
    language?: string;
    /** Shared files the catalog declares for this model, by role. */
    companions?: SherpaCompanionFiles;
}

export type SherpaEngineKind = 'supertonic' | 'kitten' | 'kokoro' | 'matcha' | 'vits';

export interface SherpaModelSetup {
    engine: SherpaEngineKind;
    /** The `offlineTtsModelConfig` fields that select and feed the engine. */
    config: Record<string, Record<string, string | number>>;
}

const VOCODER_NAME = /vocos|vocoder|hifigan/i;

function listFiles(dir: string): string[] {
    try {
        return readdirSync(dir);
    } catch {
        return [];
    }
}

/**
 * Supertonic splits the voice across four models and carries no `tokens.txt`, so it is the
 * one engine that cannot be recognised by the files every other engine shares.
 */
function supertonicConfig(dir: string, onnx: string[]): Record<string, string> | null {
    const parts = {
        durationPredictor: 'duration_predictor',
        textEncoder: 'text_encoder',
        vectorEstimator: 'vector_estimator',
        vocoder: 'vocoder',
    };
    const config: Record<string, string> = {
        ttsJson: join(dir, 'tts.json'),
        unicodeIndexer: join(dir, 'unicode_indexer.bin'),
        voiceStyle: join(dir, 'voice.bin'),
    };

    if (!Object.values(config).every((path) => existsSync(path))) return null;

    for (const [key, prefix] of Object.entries(parts)) {
        const file = onnx.find((path) => basename(path).startsWith(prefix));
        if (!file) return null;
        config[key] = file;
    }

    return config;
}

function kokoroLexicons(dir: string, files: string[]): string {
    return files
        .filter((name) => /^lexicon.*\.txt$/i.test(name))
        .sort((a, b) => a.localeCompare(b))
        .map((name) => join(dir, name))
        .join(',');
}

/** A vocoder the catalog declares wins; without one, a vocoder shipped in the folder is used. */
function resolveVocoder(onnx: string[], companions: SherpaCompanionFiles): string | null {
    if (companions.vocoder !== undefined) {
        return existsSync(companions.vocoder) ? companions.vocoder : null;
    }
    return onnx.find((path) => VOCODER_NAME.test(basename(path))) ?? null;
}

/** How sherpa should load the model in `dir`, or null when the folder cannot be loaded. */
export function resolveModelSetup(
    dir: string,
    options: SherpaModelOptions = {},
): SherpaModelSetup | null {
    const files = listFiles(dir);
    const onnx = files.filter((name) => extname(name) === '.onnx').map((name) => join(dir, name));
    const companions = options.companions ?? {};

    const supertonic = supertonicConfig(dir, onnx);
    if (supertonic) {
        return { engine: 'supertonic', config: { offlineTtsSupertonicModelConfig: supertonic } };
    }

    const tokens = join(dir, 'tokens.txt');
    if (!files.includes('tokens.txt') || onnx.length === 0) return null;

    const acousticModel = onnx.find((path) => !VOCODER_NAME.test(basename(path)));
    const dataDir = files.includes('espeak-ng-data') ? join(dir, 'espeak-ng-data') : '';
    const lexicon = files.includes('lexicon.txt') ? join(dir, 'lexicon.txt') : '';

    if (files.includes('voices.bin')) {
        if (!acousticModel) return null;
        const voices = join(dir, 'voices.bin');

        if (options.engine === 'kitten') {
            // Kitten ships a `voices.bin` like Kokoro but reads its speaker styles differently;
            // loaded as Kokoro it aborts the process with `style_dim should be 3-d`.
            return {
                engine: 'kitten',
                config: {
                    offlineTtsKittenModelConfig: {
                        model: acousticModel,
                        voices,
                        tokens,
                        dataDir,
                        lengthScale: 1.0,
                    },
                },
            };
        }

        return {
            engine: 'kokoro',
            config: {
                offlineTtsKokoroModelConfig: {
                    model: acousticModel,
                    voices,
                    tokens,
                    dataDir,
                    lengthScale: 1.0,
                    lexicon: kokoroLexicons(dir, files),
                    // Only Kokoro takes its language at load time; supertonic reads one per sentence.
                    lang: options.engine === 'kokoro' ? (options.language ?? '') : '',
                },
            },
        };
    }

    const declaresVocoder = companions.vocoder !== undefined;
    const vocoder = resolveVocoder(onnx, companions);
    if (declaresVocoder && !vocoder) return null;

    if (vocoder) {
        if (!acousticModel) return null;
        return {
            engine: 'matcha',
            config: {
                offlineTtsMatchaModelConfig: {
                    acousticModel,
                    vocoder,
                    tokens,
                    lexicon,
                    dataDir,
                    noiseScale: 0.667,
                    lengthScale: 1.0,
                },
            },
        };
    }

    return {
        engine: 'vits',
        config: {
            offlineTtsVitsModelConfig: {
                model: onnx[0],
                tokens,
                lexicon,
                dataDir,
                noiseScale: 0.667,
                noiseScaleW: 0.8,
                lengthScale: 1.0,
            },
        },
    };
}

export function isLoadableModel(dir: string, options?: SherpaModelOptions): boolean {
    return resolveModelSetup(dir, options) !== null;
}
