import { toMegabytes } from './sherpa-catalog-parser';

/**
 * Files a model needs that its own archive does not ship, downloaded once into a shared
 * folder and used by every model that declares them.
 *
 * To add one: describe the file in a constant below (its release URL, byte size and
 * SHA-256, which the installer checks before using it), then add a `[model name prefix,
 * files]` rule to `MODEL_DEPENDENCIES`. Rules are read top to bottom and the first prefix
 * that matches wins, so put a specific model above the family rule it is an exception to.
 * The role names the slot the engine loads the file into; a new role also needs a place in
 * `sherpa-model-files.ts`.
 */

export type SherpaDependencyRole = 'vocoder';

export interface SherpaModelDependency {
    role: SherpaDependencyRole;
    fileName: string;
    url: string;
    sizeBytes: number;
    sha256: string;
}

const VOCODER_RELEASE = 'https://github.com/k2-fsa/sherpa-onnx/releases/download/vocoder-models';

// Upstream publishes no checksum for the vocos files; these are of the release assets as
// downloaded on 2026-12-04, whose sizes match what the release API reports.
const VOCOS_22KHZ: SherpaModelDependency = {
    role: 'vocoder',
    fileName: 'vocos-22khz-univ.onnx',
    url: `${VOCODER_RELEASE}/vocos-22khz-univ.onnx`,
    sizeBytes: 53_884_024,
    sha256: '0574a135aa1db2de6e181050db2ec528496cacd4a4701fc5d7faf9f9804c0081',
};

const VOCOS_16KHZ: SherpaModelDependency = {
    role: 'vocoder',
    fileName: 'vocos-16khz-univ.onnx',
    url: `${VOCODER_RELEASE}/vocos-16khz-univ.onnx`,
    sizeBytes: 53_882_848,
    sha256: 'b599142a1fb8ff03de3e84ac35ff537c619e56f4267a6fe894851a42844acf9e',
};

/** Matcha archives hold only the acoustic model; the vocoder that turns it into audio is separate. */
const MODEL_DEPENDENCIES: [string, SherpaModelDependency[]][] = [
    ['matcha-icefall-zh-en', [VOCOS_16KHZ]],
    ['matcha-', [VOCOS_22KHZ]],
];

export function findModelDependencies(modelName: string): SherpaModelDependency[] {
    return MODEL_DEPENDENCIES.find(([prefix]) => modelName.startsWith(prefix))?.[1] ?? [];
}

export function dependencyDownloadMb(modelName: string): number {
    const bytes = findModelDependencies(modelName).reduce((sum, dep) => sum + dep.sizeBytes, 0);
    return toMegabytes(bytes);
}

/** Shared files that no model in `remainingModels` needs any more once `removedModel` is gone. */
export function orphanedDependencies(
    removedModel: string,
    remainingModels: string[],
): SherpaModelDependency[] {
    const stillUsed = new Set(
        remainingModels.flatMap(findModelDependencies).map((dep) => dep.fileName),
    );
    return findModelDependencies(removedModel).filter((dep) => !stillUsed.has(dep.fileName));
}
