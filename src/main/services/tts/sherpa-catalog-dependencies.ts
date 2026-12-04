import { toMegabytes } from './sherpa-catalog-parser';

/**
 * Files a model needs that its own archive does not ship, downloaded once into a shared
 * folder and used by every model that declares them.
 *
 * To add one: describe the file in a constant below (its release URL, byte size and
 * SHA-256), then list each model that needs it in `MODEL_DEPENDENCIES`, by its exact model
 * name. The role names the slot the engine loads the file into; a new role also needs a place
 * in `sherpa-model-files.ts`.
 *
 * A family listed in `FAMILIES_NEEDING_DEPENDENCIES` is never offered for a model name missing
 * from `MODEL_DEPENDENCIES`: a new upstream Matcha model stays hidden until someone checks
 * which vocoder matches its sample rate and adds it here (with `[]` if it ships its own).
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

/** Matcha archives hold only the acoustic model, and a vocoder of the wrong rate garbles it. */
const FAMILIES_NEEDING_DEPENDENCIES = ['matcha-'];

const MODEL_DEPENDENCIES: Record<string, SherpaModelDependency[]> = {
    'matcha-icefall-en_US-ljspeech': [VOCOS_22KHZ],
    'matcha-icefall-zh-baker': [VOCOS_22KHZ],
    'matcha-icefall-zh-en': [VOCOS_16KHZ],
    'matcha-tts-fa_en-khadijah': [VOCOS_22KHZ],
    'matcha-tts-fa_en-musa': [VOCOS_22KHZ],
};

export function findModelDependencies(modelName: string): SherpaModelDependency[] {
    return Object.hasOwn(MODEL_DEPENDENCIES, modelName) ? MODEL_DEPENDENCIES[modelName] : [];
}

/** A model of a family that needs shared files, whose files nobody has declared yet. */
export function lacksDeclaredDependencies(modelName: string): boolean {
    return (
        FAMILIES_NEEDING_DEPENDENCIES.some((family) => modelName.startsWith(family)) &&
        !Object.hasOwn(MODEL_DEPENDENCIES, modelName)
    );
}

/** What is left to download for the shared files, counting only those not yet on disk. */
export function missingDependencyMb(modelName: string, presentFiles: Set<string>): number {
    const bytes = findModelDependencies(modelName)
        .filter((dep) => !presentFiles.has(dep.fileName))
        .reduce((sum, dep) => sum + dep.sizeBytes, 0);
    return toMegabytes(bytes);
}

/**
 * Shared files no other model folder needs once `removedModel` is gone. Every folder counts,
 * installed or not: one still waiting for its repair needs the files it already has.
 */
export function orphanedDependencies(
    removedModel: string,
    otherModelFolders: string[],
): SherpaModelDependency[] {
    const stillUsed = new Set(
        otherModelFolders.flatMap(findModelDependencies).map((dep) => dep.fileName),
    );
    return findModelDependencies(removedModel).filter((dep) => !stillUsed.has(dep.fileName));
}
