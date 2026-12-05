import { createWriteStream, readdirSync, statSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import * as yauzl from 'yauzl';
import log from 'electron-log';
import { getGitHubReleaseAssetUrl, resolveGitHubDownloadRequest } from './github';
import { formatErrorWithCause } from './network-retry';
import { downloadResumableFile } from './resumable-download';

export type PackSourceType = 'primary' | 'github';

export interface PackArchiveRequest {
    primaryUrl: string;
    /** Release asset name used for the GitHub fallback. */
    fileName: string;
    getTempPath: (sourceType: PackSourceType) => string;
    onProgress: (percentage: number) => void;
    logTag: string;
}

export interface DownloadedPackArchive {
    archivePath: string;
    sourceType: PackSourceType;
    sourceUrl: string;
}

export interface ExtractZipOptions {
    /** Returns the path to write the entry to, relative to the destination, or null to skip it. */
    mapEntryPath?: (entryPath: string) => string | null;
}

const SIZE_UNITS: Record<string, number> = { KB: 1024, MB: 1024 ** 2, GB: 1024 ** 3 };

/** Parses a catalogue size label such as "6.90 MB" into bytes; unknown labels give 0. */
export function parseFileSizeLabel(label: string | null | undefined): number {
    const match = label?.match(/([\d.]+)\s*(\w+)/);
    if (!match) return 0;
    const value = parseFloat(match[1]);
    return Math.round(value * (SIZE_UNITS[match[2].toUpperCase()] ?? 1));
}

/** True when `bytes` rounds to the catalogue size label, as 191909715 does to "183.02 MB". */
export function matchesFileSizeLabel(bytes: number, label: string | null | undefined): boolean {
    const match = label?.match(/([\d.]+)\s*(\w+)/);
    if (!match) return false;
    const unit = SIZE_UNITS[match[2].toUpperCase()] ?? 1;
    const decimals = match[1].split('.')[1]?.length ?? 0;
    return Math.abs(bytes / unit - parseFloat(match[1])) <= 0.5 / 10 ** decimals;
}

export function getDirectorySize(dirPath: string): number {
    let total = 0;
    try {
        for (const entry of readdirSync(dirPath, { withFileTypes: true })) {
            const fullPath = join(dirPath, entry.name);
            if (entry.isFile()) total += statSync(fullPath).size;
            else if (entry.isDirectory()) total += getDirectorySize(fullPath);
        }
    } catch {
        // The directory may not exist yet.
    }
    return total;
}

/** Downloads from the primary URL, then falls back to the GitHub release asset; both resume. */
export async function downloadPackArchive(
    request: PackArchiveRequest,
): Promise<DownloadedPackArchive> {
    const { primaryUrl, fileName, getTempPath, onProgress, logTag } = request;
    const primaryArchivePath = getTempPath('primary');
    try {
        await downloadResumableFile({
            url: primaryUrl,
            destinationPath: primaryArchivePath,
            reuseExistingFile: true,
            onProgress: (progress) => onProgress(progress.percentage),
            onWarning: (warning) => log.warn(`[${logTag}] Primary download warning`, warning),
        });
        return { archivePath: primaryArchivePath, sourceType: 'primary', sourceUrl: primaryUrl };
    } catch (error) {
        log.warn(
            `[${logTag}] Primary download error, trying fallback:`,
            formatErrorWithCause(error),
        );
    }

    const githubArchivePath = getTempPath('github');
    const githubRequest = await resolveGitHubDownloadRequest(fileName);
    await downloadResumableFile({
        url: githubRequest.url,
        headers: githubRequest.headers,
        destinationPath: githubArchivePath,
        reuseExistingFile: true,
        onProgress: (progress) => onProgress(progress.percentage),
        onWarning: (warning) => log.warn(`[${logTag}] GitHub download warning`, warning),
    });
    return {
        archivePath: githubArchivePath,
        sourceType: 'github',
        sourceUrl: getGitHubReleaseAssetUrl(fileName),
    };
}

/** yauzl rejects entry names that are absolute or climb out with "..". */
export function extractZip(
    zipPath: string,
    destDir: string,
    options: ExtractZipOptions = {},
): Promise<void> {
    const mapEntryPath = options.mapEntryPath ?? ((entryPath: string) => entryPath);

    return new Promise((resolve, reject) => {
        yauzl.open(zipPath, { lazyEntries: true }, (err, zipFile) => {
            if (err || !zipFile) {
                return reject(err ?? new Error('Failed to open zip'));
            }

            zipFile.on('error', reject);
            zipFile.on('end', () => {
                zipFile.close();
                resolve();
            });

            zipFile.readEntry();
            zipFile.on('entry', (entry: yauzl.Entry) => {
                const isDirectory = /\/$/.test(entry.fileName);
                const mappedPath = mapEntryPath(entry.fileName);
                if (!mappedPath) {
                    zipFile.readEntry();
                    return;
                }

                const outPath = join(destDir, mappedPath);
                if (isDirectory) {
                    mkdir(outPath, { recursive: true })
                        .then(() => zipFile.readEntry())
                        .catch(reject);
                    return;
                }

                mkdir(dirname(outPath), { recursive: true })
                    .then(() => {
                        zipFile.openReadStream(entry, (streamErr, readStream) => {
                            if (streamErr || !readStream) {
                                return reject(
                                    streamErr ?? new Error('Failed to open entry stream'),
                                );
                            }
                            pipeline(readStream, createWriteStream(outPath))
                                .then(() => zipFile.readEntry())
                                .catch(reject);
                        });
                    })
                    .catch(reject);
            });
        });
    });
}
