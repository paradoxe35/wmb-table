import { voiceLanguageCode } from '@shared/tts.types';

export type SystemVoice = Pick<SpeechSynthesisVoice, 'name' | 'lang' | 'voiceURI' | 'default'>;

function primaryLanguage(lang: string): string {
    return lang.split(/[-_]/)[0].toLowerCase();
}

export function systemVoicesOf<T extends SystemVoice>(voices: T[], language: string): T[] {
    const code = voiceLanguageCode(language);
    return voices.filter((voice) => primaryLanguage(voice.lang) === code);
}

/** espeak-ng lists every voice again once per variant, as in "French (France)+Adam espeak-ng". */
export function isVoiceVariant(voice: SystemVoice): boolean {
    return voice.name.includes('+');
}

/**
 * The voice a language gets when none is chosen: the computer's default voice when it speaks the
 * language, else the voice of the language's own country (fr-FR), else its first voice; never a
 * variant while a plain voice exists.
 */
export function defaultSystemVoice<T extends SystemVoice>(
    voices: T[],
    language: string,
): T | undefined {
    const ofLanguage = systemVoicesOf(voices, language);
    const plain = ofLanguage.filter((voice) => !isVoiceVariant(voice));
    const candidates = plain.length > 0 ? plain : ofLanguage;
    const homeCountry = `${voiceLanguageCode(language)}-${voiceLanguageCode(language)}`;
    return (
        candidates.find((voice) => voice.default) ??
        candidates.find((voice) => voice.lang.toLowerCase() === homeCountry) ??
        candidates[0]
    );
}

/** The chosen voice while the computer still has it, else the language's default voice. */
export function effectiveSystemVoice<T extends SystemVoice>(
    voices: T[],
    voiceId: string | undefined,
    language: string,
): T | undefined {
    const chosen = voiceId ? voices.find((voice) => voice.voiceURI === voiceId) : undefined;
    return chosen ?? defaultSystemVoice(voices, language);
}

export interface SystemVoiceChoices<T extends SystemVoice> {
    plain: T[];
    variants: T[];
}

/**
 * The voices offered for a language, plain voices apart from variants. A computer with no voice
 * for the language offers its plain voices of every language. The chosen voice always stays listed.
 */
export function systemVoiceChoices<T extends SystemVoice>(
    voices: T[],
    language: string,
    chosen: T | undefined,
): SystemVoiceChoices<T> {
    const ofLanguage = systemVoicesOf(voices, language);
    const offered =
        ofLanguage.length > 0 ? ofLanguage : voices.filter((voice) => !isVoiceVariant(voice));
    const listed = chosen && !offered.includes(chosen) ? [chosen, ...offered] : offered;
    return {
        plain: listed.filter((voice) => !isVoiceVariant(voice)),
        variants: listed.filter(isVoiceVariant),
    };
}
