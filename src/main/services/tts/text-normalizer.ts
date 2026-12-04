import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import log from 'electron-log';
import { getTtsNormalizerDir } from '@main/lib/app-paths';
import { initSync, type Normalizer } from '../../../../resources/tts-normalize/tts_normalize.js';

interface LoadedNormalizer {
    normalizer: Normalizer;
    version: string;
}

let loaded: LoadedNormalizer | null | undefined;

function load(): LoadedNormalizer | null {
    if (loaded !== undefined) return loaded;

    try {
        const dir = getTtsNormalizerDir();
        const { version } = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf-8'));
        const normalizer = initSync(readFileSync(join(dir, 'tts_normalize.wasm')));
        loaded = { normalizer, version: String(version) };
    } catch (error) {
        log.warn(
            'Speech text normalizer unavailable, offline voices read the text as written',
            error,
        );
        loaded = null;
    }
    return loaded;
}

/**
 * The text with its numbers, dates, times and abbreviations spelled out in `language`, for an
 * engine that would otherwise skip or misread them. Text in a language the normalizer does not
 * know, or any failure, comes back as written: speech must never stop over it.
 */
export function normalizeForSpeech(text: string, language: string): string {
    const normalizer = load()?.normalizer;
    if (!normalizer) return text;

    try {
        return normalizer.supportLevel(language) ? normalizer.normalize(text, language) : text;
    } catch (error) {
        log.warn('Speech text normalization failed, reading the text as written', error);
        return text;
    }
}

/** Names what `normalizeForSpeech` does, so audio cached from its output follows its updates. */
export function speechTextVersion(): string {
    const version = load()?.version;
    return version ? `tts-normalize-${version}` : 'as-written';
}
