import { voiceLanguageCode, type TtsVoice } from './tts.types';

/**
 * Voices Edge dropped from its list but still answers, each time at random in that voice or in
 * another one, so the voice changed from one sentence to the next.
 */
const DROPPED_VOICE_GENDERS: Record<string, TtsVoice['gender']> = {
    'fr-FR-DeniseNeural': 'female',
    'fr-FR-EloiseNeural': 'female',
    'fr-FR-VivienneMultilingualNeural': 'female',
    'fr-FR-HenriNeural': 'male',
    'fr-FR-RemyMultilingualNeural': 'male',
};

/** Listed, but some Edge servers refuse them as unknown (WebSocket 1007), so they make poor stand-ins. */
const HALF_DEPLOYED_VOICES = new Set(['fr-FR-YvesNeural', 'fr-FR-YvetteNeural']);

/** `fr-FR-YvesNeural` → `fr-FR` */
export function edgeVoiceLocale(voiceId: string): string {
    return voiceId.split('-').slice(0, 2).join('-');
}

function edgeVoiceLanguage(voiceId: string): string {
    return voiceId.split('-')[0].toLowerCase();
}

function ofLanguage(voices: TtsVoice[], language: string): TtsVoice[] {
    return voices.filter((v) => edgeVoiceLanguage(v.id) === language);
}

function reliable(voices: TtsVoice[]): TtsVoice[] {
    return voices.filter((v) => !HALF_DEPLOYED_VOICES.has(v.id));
}

/** The voice a language gets by default: its first male voice, else its first voice; a reliable one first. */
export function defaultEdgeVoice(voices: TtsVoice[], language: string): string | undefined {
    const all = ofLanguage(voices, language);
    const candidates = reliable(all).length > 0 ? reliable(all) : all;
    return (candidates.find((v) => v.gender === 'male') ?? candidates[0])?.id;
}

/**
 * The voice Edge is asked for. A listed voice stays as chosen. A dropped one is replaced by a
 * listed voice of its language and gender, from its own country first; with no such voice, or
 * no voice chosen, the language's default voice is used.
 */
export function effectiveEdgeVoice(
    voices: TtsVoice[],
    voiceId: string | undefined,
    language: string,
): string | undefined {
    if (!voiceId) return defaultEdgeVoice(voices, voiceLanguageCode(language));
    if (voices.some((v) => v.id === voiceId)) return voiceId;

    const gender = DROPPED_VOICE_GENDERS[voiceId];
    const sameGender = reliable(ofLanguage(voices, edgeVoiceLanguage(voiceId))).filter(
        (v) => v.gender === gender,
    );
    const sameCountry = sameGender.find((v) => edgeVoiceLocale(v.id) === edgeVoiceLocale(voiceId));
    return (
        (sameCountry ?? sameGender[0])?.id ?? defaultEdgeVoice(voices, edgeVoiceLanguage(voiceId))
    );
}
