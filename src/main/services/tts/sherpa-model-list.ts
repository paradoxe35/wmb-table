import type { TtsModelInfo } from '@shared/tts.types';
import type { SherpaCatalogEntry } from './sherpa-catalog';
import { missingDependencyMb } from './sherpa-catalog-dependencies';

/** What is on disk, as far as the model list cares. */
export interface SherpaDiskState {
    /** Models that load, shared files included. */
    installed: Set<string>;
    /** Models whose own folder is complete, whatever shared files they still lack. */
    unpacked: Set<string>;
    /** File names present in the shared folder. */
    sharedFiles: Set<string>;
}

/**
 * The size a reader sees: an installed model weighs its own files; one still to fetch weighs
 * only what is missing, so a repair shows the vocoder alone.
 */
function displayedSizeMb(entry: SherpaCatalogEntry, disk: SherpaDiskState): number {
    if (disk.installed.has(entry.modelName)) return entry.filesizeMb;

    const ownFiles = disk.unpacked.has(entry.modelName) ? 0 : entry.filesizeMb;
    return ownFiles + missingDependencyMb(entry.modelName, disk.sharedFiles);
}

function toModelInfo(
    entry: SherpaCatalogEntry,
    disk: SherpaDiskState,
    notRecommended: boolean,
): TtsModelInfo {
    return {
        langCode: entry.langCode,
        modelName: entry.modelName,
        voiceName: entry.name,
        installed: disk.installed.has(entry.modelName),
        engine: entry.engine,
        quality: entry.quality,
        filesizeMb: displayedSizeMb(entry, disk),
        ...(notRecommended ? { notRecommended } : {}),
    };
}

/**
 * Every offered model, plus the installed ones the catalog no longer offers: a reader keeps
 * using, choosing and deleting what they have, marked so it is never suggested again.
 */
export function listSherpaModels(
    offered: SherpaCatalogEntry[],
    findEntry: (modelName: string) => SherpaCatalogEntry | undefined,
    disk: SherpaDiskState,
): TtsModelInfo[] {
    const offeredNames = new Set(offered.map((entry) => entry.modelName));
    const retired = [...disk.installed]
        .filter((name) => !offeredNames.has(name))
        .map(findEntry)
        .filter((entry): entry is SherpaCatalogEntry => entry !== undefined);

    return [
        ...offered.map((entry) => toModelInfo(entry, disk, false)),
        ...retired.map((entry) => toModelInfo(entry, disk, true)),
    ];
}
