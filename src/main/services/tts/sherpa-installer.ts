import { createHash } from 'node:crypto';
import { createReadStream, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { rename, rm, stat, unlink } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { extract as tarExtract } from 'tar';
import unbzip2 from 'unbzip2-stream';
import type { TtsModelDownloadProgress } from '@shared/tts.types';
import { downloadResumableFile } from '@main/lib/resumable-download';
import { isLoadableModel } from './sherpa-model-files';

/**
 * Puts a model's files on disk: the release archive unpacked into `<modelsDir>/<modelName>`,
 * and the shared files the catalog declares for it checked against their size and checksum.
 * Runs in the Sherpa worker, so bunzip2 never blocks the main process. Error messages are
 * French i18n keys, which the settings screen translates.
 */

export type InstallPhase = NonNullable<TtsModelDownloadProgress['phase']>;
export type InstallProgress = (percentage: number, phase: InstallPhase) => void;

export interface DependencyFile {
    url: string;
    path: string;
    sizeBytes: number;
    sha256: string;
}

export interface InstallReport {
    /** Things worth logging that did not stop the install. */
    warnings: string[];
}

export interface ArchiveModelRequest {
    url: string;
    modelName: string;
    modelsDir: string;
    archiveSizeBytes: number;
    dependencies: DependencyFile[];
}

export const INCOMPLETE_MODEL_ERROR = 'Le modèle téléchargé est incomplet. Réessayez.';
export const INCOMPLETE_FILE_ERROR = 'Le fichier téléchargé est incomplet. Réessayez.';

const MMS_BASE_URL =
    'https://huggingface.co/willwade/mms-tts-multilingual-models-onnx/resolve/main';

/** A bar that never moves back, whichever step reports. */
function monotonic(onProgress: InstallProgress): InstallProgress {
    let highest = 0;
    return (percentage, phase) => {
        highest = Math.max(highest, percentage);
        onProgress(highest, phase);
    };
}

/** Maps a step's own 0–100 onto its slice of the whole install. */
function within(onProgress: InstallProgress, start: number, end: number): InstallProgress {
    return (percentage, phase) =>
        onProgress(Math.round(start + (percentage / 100) * (end - start)), phase);
}

async function downloadFile(
    url: string,
    destinationPath: string,
    onProgress: InstallProgress,
): Promise<number | null> {
    const result = await downloadResumableFile({
        url,
        destinationPath,
        reuseExistingFile: true,
        onProgress: (progress) => {
            if (progress.totalBytes) onProgress(progress.percentage, 'downloading');
        },
    });
    return result.totalBytes;
}

function countingTransform(totalBytes: number, onProgress: InstallProgress): Transform {
    let processedBytes = 0;

    return new Transform({
        transform(chunk: Buffer, _encoding, callback) {
            processedBytes += chunk.length;
            const percentage = totalBytes > 0 ? (processedBytes / totalBytes) * 100 : 100;
            onProgress(Math.min(100, percentage), 'extracting');
            callback(null, chunk);
        },
    });
}

/** Archives either hold the model at their root or inside one folder, usually its own name. */
function findExtractedModelDir(rootDir: string, modelName: string): string | null {
    const named = join(rootDir, modelName);
    if (isLoadableModel(named)) return named;
    if (isLoadableModel(rootDir)) return rootDir;

    const children = readdirSync(rootDir, { withFileTypes: true }).filter((entry) =>
        entry.isDirectory(),
    );
    if (children.length !== 1) return null;

    const nested = join(rootDir, children[0].name);
    return isLoadableModel(nested) ? nested : null;
}

async function installArchive(
    request: ArchiveModelRequest,
    onProgress: InstallProgress,
): Promise<void> {
    const { url, modelName, modelsDir } = request;
    const archivePath = join(modelsDir, `${modelName}.download.tar.bz2`);
    const partialDir = join(modelsDir, `${modelName}.partial`);
    const finalDir = join(modelsDir, modelName);

    try {
        await downloadFile(url, archivePath, within(onProgress, 5, 78));

        await rm(partialDir, { recursive: true, force: true });
        mkdirSync(partialDir, { recursive: true });
        const archiveSize = (await stat(archivePath)).size;
        onProgress(80, 'extracting');
        await pipeline(
            createReadStream(archivePath),
            countingTransform(archiveSize, within(onProgress, 80, 94)),
            unbzip2(),
            tarExtract({ cwd: partialDir }),
        );

        const extractedDir = findExtractedModelDir(partialDir, modelName);
        if (!extractedDir) {
            await unlink(archivePath).catch(() => {});
            throw new Error(INCOMPLETE_MODEL_ERROR);
        }

        onProgress(96, 'finalizing');
        await rm(finalDir, { recursive: true, force: true });
        await rename(extractedDir, finalDir);
        await unlink(archivePath).catch(() => {});
    } finally {
        await rm(partialDir, { recursive: true, force: true }).catch(() => {});
    }
}

async function sha256Of(path: string): Promise<string> {
    const hash = createHash('sha256');
    await pipeline(createReadStream(path), hash);
    return hash.digest('hex');
}

/**
 * Downloads beside the target and only moves into place once complete. The size the server
 * reports (or, failing that, the pinned one) must match: anything shorter is a broken
 * download. A different checksum is only a warning, because upstream may replace the file
 * and a pinned hash must never lock every reader out of the model.
 */
async function installDependency(
    file: DependencyFile,
    onProgress: InstallProgress,
    warnings: string[],
): Promise<void> {
    const partialPath = `${file.path}.download`;
    mkdirSync(dirname(file.path), { recursive: true });

    const reportedBytes = await downloadFile(file.url, partialPath, within(onProgress, 0, 90));
    onProgress(95, 'finalizing');

    const { size } = await stat(partialPath);
    if (size !== (reportedBytes || file.sizeBytes)) {
        await unlink(partialPath).catch(() => {});
        throw new Error(INCOMPLETE_FILE_ERROR);
    }

    if ((await sha256Of(partialPath)) !== file.sha256) {
        warnings.push(`${file.url} no longer matches its pinned checksum; kept on its size alone`);
    }

    await rename(partialPath, file.path);
}

/**
 * Installs whatever is missing. A model whose own files are already in place only fetches
 * its shared files, which is how a model installed before it declared one gets repaired.
 */
export async function installArchiveModel(
    request: ArchiveModelRequest,
    reportProgress: InstallProgress,
): Promise<InstallReport> {
    const onProgress = monotonic(reportProgress);
    const warnings: string[] = [];
    mkdirSync(request.modelsDir, { recursive: true });
    onProgress(2, 'downloading');

    const needsArchive = !isLoadableModel(join(request.modelsDir, request.modelName));
    const missing = request.dependencies.filter((file) => !existsSync(file.path));

    const steps = [
        ...(needsArchive
            ? [
                  {
                      bytes: request.archiveSizeBytes,
                      run: (progress: InstallProgress) => installArchive(request, progress),
                  },
              ]
            : []),
        ...missing.map((file) => ({
            bytes: file.sizeBytes,
            run: (progress: InstallProgress) => installDependency(file, progress, warnings),
        })),
    ];
    const totalBytes = steps.reduce((sum, step) => sum + Math.max(step.bytes, 1), 0);

    let start = 2;
    for (const step of steps) {
        const end = start + (Math.max(step.bytes, 1) / totalBytes) * 94;
        await step.run(within(onProgress, start, end));
        start = end;
    }

    onProgress(100, 'finalizing');
    return { warnings };
}

/**
 * MMS voices are two loose files in a HuggingFace repo rather than a release archive. A failed
 * download keeps its partial folder so the next attempt resumes.
 */
export async function installMmsModel(
    langCode: string,
    modelsDir: string,
    reportProgress: InstallProgress,
): Promise<void> {
    const onProgress = monotonic(reportProgress);
    const modelName = `mms-${langCode}`;
    const partialDir = join(modelsDir, `${modelName}.partial`);
    mkdirSync(partialDir, { recursive: true });
    onProgress(2, 'downloading');

    await downloadFile(
        `${MMS_BASE_URL}/${langCode}/model.onnx`,
        join(partialDir, 'model.onnx'),
        within(onProgress, 2, 86),
    );
    await downloadFile(
        `${MMS_BASE_URL}/${langCode}/tokens.txt`,
        join(partialDir, 'tokens.txt'),
        within(onProgress, 86, 94),
    );

    if (!isLoadableModel(partialDir)) {
        await rm(partialDir, { recursive: true, force: true }).catch(() => {});
        throw new Error(INCOMPLETE_MODEL_ERROR);
    }

    onProgress(96, 'finalizing');
    const finalDir = join(modelsDir, modelName);
    await rm(finalDir, { recursive: true, force: true });
    await rename(partialDir, finalDir);
    onProgress(100, 'finalizing');
}
