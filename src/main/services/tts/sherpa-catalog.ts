import { normalizeLanguageCode, voiceLanguageCode } from '@shared/tts.types';
import type { TtsVoiceQuality } from '@shared/tts.types';
import { lacksDeclaredDependencies } from './sherpa-catalog-dependencies';

// ── Types ──

export interface SherpaCatalogEntry {
    engine: string;
    name: string;
    langCode: string[];
    quality?: TtsVoiceQuality;
    filesizeMb: number;
    url: string;
    modelName: string;
}

/**
 * Zero-shot cloning engines: they load and speak, but only when handed a recording of the
 * voice to imitate, which this app never asks a reader for. ZipVoice also wants a vocoder
 * from a second release and the transcript of that recording. Offering them would download
 * hundreds of megabytes for a voice that cannot say a word on its own.
 */
const UNSUPPORTED_ENGINES = new Set(['pocket', 'zipvoice']);

/**
 * Voices whose phoneme table misses a sound espeak-ng writes for their language: the nasal
 * tilde (U+0303) in French, Portuguese and Nepali, the tone digits in Vietnamese. Most are
 * Piper 0.2.0 voices with its fixed 130-symbol table; the Mimic3 Nepali voice has its own
 * 53-symbol one. Training dropped those symbols too, so the model never learned them and no
 * phoneme rewriting can bring them back: "cinq enfants" loses its nasals. Each name covers
 * its int8 and fp16 builds. Newer voices of each language read them.
 */
const VOICES_MISSING_PHONEMES = [
    'vits-mimic3-ne_NP-ne-google_low',
    'vits-piper-fr_FR-gilles-low',
    'vits-piper-fr_FR-siwis-low',
    'vits-piper-ne_NP-google-x_low',
    'vits-piper-pt_BR-edresson-low',
    'vits-piper-vi_VN-25hours_single-low',
    'vits-piper-vi_VN-vivos-x_low',
];

/**
 * Voices that read worse than any other voice of their language: the CSS10 Coqui builds spell
 * raw characters with no phonemizer, and these early single-speaker builds were superseded.
 * Each is offered only where its language has nothing else.
 */
const WEAK_VOICES = ['vits-ljs', 'vits-vctk', 'vits-melo-tts-en'];
const RAW_CHARACTER_VOICE = /^vits-coqui-[a-z]+-css10$/;

/**
 * Voices that play, but sound worse than the rest of their language: offered last, followed
 * by every MMS voice, which spells raw characters with no phonemizer.
 */
const LAST_RESORT_VOICES = ['vits-piper-en_US-john-medium'];

/** The voice itself or one of its builds (`-int8`, `-fp16`). */
function isVoice(modelName: string, voices: readonly string[]): boolean {
    return voices.some((voice) => modelName === voice || modelName.startsWith(`${voice}-`));
}

function isMissingPhonemes(modelName: string): boolean {
    return isVoice(modelName, VOICES_MISSING_PHONEMES);
}

function isWeakVoice(entry: SherpaCatalogEntry): boolean {
    return isVoice(entry.modelName, WEAK_VOICES) || RAW_CHARACTER_VOICE.test(entry.modelName);
}

/** 0 for a voice offered in catalog order, higher the later it is offered. */
function lastResortRank(entry: SherpaCatalogEntry): number {
    if (entry.engine === 'mms') return 2;
    return isVoice(entry.modelName, LAST_RESORT_VOICES) ? 1 : 0;
}

export function isPlayableEntry(entry: SherpaCatalogEntry): boolean {
    return (
        !UNSUPPORTED_ENGINES.has(entry.engine) &&
        !isMissingPhonemes(entry.modelName) &&
        !lacksDeclaredDependencies(entry.modelName)
    );
}

const HALF_PRECISION_SUFFIX = '-fp16';

/**
 * sherpa's runtime refuses most half-precision builds — `vits-piper-fr_FR-gilles-low-fp16`
 * throws where its standard twin plays — and they only repeat a voice already listed, more
 * lightly. One with no standard twin stays: it is the only way to reach that voice.
 *
 * Matched on the model name, the catalog's unique key, so two unrelated voices that happen to
 * share a display name are never taken for builds of each other.
 */
export function withoutRedundantHalfPrecision(entries: SherpaCatalogEntry[]): SherpaCatalogEntry[] {
    const names = new Set(entries.map((entry) => entry.modelName));

    return entries.filter(
        (entry) =>
            !entry.modelName.endsWith(HALF_PRECISION_SUFFIX) ||
            !names.has(entry.modelName.slice(0, -HALF_PRECISION_SUFFIX.length)),
    );
}

/** Drops each weak voice whose languages all have another voice among `entries`. */
export function withoutWeakVoicesWhereBetterExist(
    entries: SherpaCatalogEntry[],
): SherpaCatalogEntry[] {
    const servedWell = new Set(
        entries
            .filter((entry) => !isWeakVoice(entry))
            .flatMap((entry) => normalizeLangCodes(entry.langCode)),
    );

    return entries.filter(
        (entry) =>
            !isWeakVoice(entry) ||
            !normalizeLangCodes(entry.langCode).every((code) => servedWell.has(code)),
    );
}

/**
 * The same voices, the last-resort ones moved to the end, MMS after the rest, so nothing picks
 * them first.
 */
export function withLastResortVoicesLast(entries: SherpaCatalogEntry[]): SherpaCatalogEntry[] {
    return [...entries].sort((a, b) => lastResortRank(a) - lastResortRank(b));
}

/** Fold a catalog entry's codes to ISO 639-1 so they compare against app language codes. */
export function normalizeLangCodes(langCode: string[]): string[] {
    return langCode.map(normalizeLanguageCode);
}

/** Check if a catalog entry supports a given normalized language code. */
export function entrySupportsLang(entry: SherpaCatalogEntry, code: string): boolean {
    return normalizeLangCodes(entry.langCode).includes(code);
}

/**
 * How many voices a model offers.
 *
 * `learned` is what the loaded engine answered and is exact; it is asked for as soon as a
 * model is installed. `modelSpeakers` is the count declared in a piper-style `.onnx.json`,
 * which many models do not ship. Nothing else can know: a download URL carries no speaker
 * count, so neither the bundled nor the refreshed catalog is allowed to claim one.
 */
export function resolveSpeakerCount(learned: number | undefined, modelSpeakers: number): number {
    if (learned && learned > 0) return learned;
    return Math.max(modelSpeakers, 1);
}

export function resolveEngineLanguage(
    entry: SherpaCatalogEntry | undefined,
    language: string | undefined,
): string | undefined {
    if (!entry || !language) return undefined;

    const code = voiceLanguageCode(language);
    return entrySupportsLang(entry, code) ? code : undefined;
}
