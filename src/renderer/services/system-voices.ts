import { voiceLanguageCode } from '@shared/tts.types';

export type SystemVoice = Pick<SpeechSynthesisVoice, 'name' | 'lang' | 'voiceURI' | 'default'>;

const USUAL_REGIONS: Record<string, string> = {
    en: 'en-us',
    pt: 'pt-br',
    sw: 'sw-ke',
    es: 'es-es',
    fr: 'fr-fr',
};

/** macOS ships these joke and Eloquence voices next to the real ones, often first in the list. */
const NOVELTY_VOICES = new Set([
    'Albert',
    'Bad News',
    'Bahh',
    'Bells',
    'Boing',
    'Bubbles',
    'Cellos',
    'Deranged',
    'Good News',
    'Hysterical',
    'Jester',
    'Organ',
    'Pipe Organ',
    'Superstar',
    'Trinoids',
    'Whisper',
    'Wobble',
    'Zarvox',
    'Eddy',
    'Flo',
    'Grandma',
    'Grandpa',
    'Reed',
    'Rocko',
    'Sandy',
    'Shelley',
]);

function normalizedTag(tag: string): string {
    return tag.replace(/_/g, '-').toLowerCase();
}

function primaryLanguage(tag: string): string {
    return normalizedTag(tag).split('-')[0];
}

function isNoveltyVoice(voice: SystemVoice): boolean {
    return NOVELTY_VOICES.has(voice.name.split(' (')[0].trim());
}

export function systemVoicesOf<T extends SystemVoice>(voices: T[], language: string): T[] {
    const code = voiceLanguageCode(language);
    return voices.filter((voice) => primaryLanguage(voice.lang) === code);
}

/** espeak-ng lists every voice again once per variant, as in "French (France)+Adam espeak-ng". */
export function isVoiceVariant(voice: SystemVoice): boolean {
    return voice.name.includes('+');
}

function preferredRegions(code: string, userLanguages: readonly string[]): string[] {
    const userRegions = userLanguages
        .map(normalizedTag)
        .filter((tag) => tag.includes('-') && primaryLanguage(tag) === code);
    return [...userRegions, USUAL_REGIONS[code] ?? `${code}-${code}`];
}

function nonEmptyOr<T>(preferred: T[], fallback: T[]): T[] {
    return preferred.length > 0 ? preferred : fallback;
}

export function defaultSystemVoice<T extends SystemVoice>(
    voices: T[],
    language: string,
    userLanguages: readonly string[],
): T | undefined {
    const ofLanguage = systemVoicesOf(voices, language);
    const osDefault = ofLanguage.find((voice) => voice.default);
    if (osDefault) return osDefault;

    const plain = nonEmptyOr(
        ofLanguage.filter((voice) => !isVoiceVariant(voice)),
        ofLanguage,
    );
    const candidates = nonEmptyOr(
        plain.filter((voice) => !isNoveltyVoice(voice)),
        plain,
    );
    for (const region of preferredRegions(voiceLanguageCode(language), userLanguages)) {
        const voice = candidates.find((candidate) => normalizedTag(candidate.lang) === region);
        if (voice) return voice;
    }
    return candidates[0];
}

export function effectiveSystemVoice<T extends SystemVoice>(
    voices: T[],
    voiceId: string | undefined,
    language: string,
    userLanguages: readonly string[],
): T | undefined {
    const chosen = voiceId ? voices.find((voice) => voice.voiceURI === voiceId) : undefined;
    return chosen ?? defaultSystemVoice(voices, language, userLanguages);
}

export interface SystemVoiceChoices<T extends SystemVoice> {
    plain: T[];
    variants: T[];
}

/** A computer with no voice for the language still offers its plain voices of every language. */
export function systemVoiceChoices<T extends SystemVoice>(
    voices: T[],
    language: string,
    chosen: T | undefined,
): SystemVoiceChoices<T> {
    const ofLanguage = systemVoicesOf(voices, language);
    const offered = nonEmptyOr(
        ofLanguage,
        voices.filter((voice) => !isVoiceVariant(voice)),
    );
    const listed = chosen && !offered.includes(chosen) ? [chosen, ...offered] : offered;
    return {
        plain: listed.filter((voice) => !isVoiceVariant(voice)),
        variants: listed.filter(isVoiceVariant),
    };
}
