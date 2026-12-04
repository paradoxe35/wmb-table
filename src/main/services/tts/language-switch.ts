import { voiceLanguageCode, type TtsProviderSettings } from '@shared/tts.types';
import type { TtsProvider } from './provider';

type ChoiceChanges = Partial<TtsProviderSettings>;

/** No change, or a voice or model: an emptied choice means the provider has nothing for it. */
function servesLanguage(changes: ChoiceChanges | null): boolean {
    return !changes || Boolean(changes.voiceId || changes.model);
}

/**
 * What a change of library language saves: the provider's choice for it, and the language
 * once a voice serves it, so a restart does not switch again. Null when nothing changes.
 * A failed lookup throws and remembers nothing, so the switch is tried again.
 */
export async function libraryLanguageChanges(
    provider: TtsProvider,
    cfg: TtsProviderSettings | undefined,
    language: string,
): Promise<ChoiceChanges | null> {
    if (!provider.resolveConfigForLanguage) return null;
    const changes = await provider.resolveConfigForLanguage(language, cfg);
    if (!changes && cfg?.voiceLanguage === language) return null;
    return servesLanguage(changes) ? { ...changes, voiceLanguage: language } : changes;
}

/** The choice for one reading of a document in another language; never saved. */
export async function readingLanguageChanges(
    provider: TtsProvider | undefined,
    cfg: TtsProviderSettings | undefined,
    language: string,
    libraryLanguage: string,
): Promise<ChoiceChanges | null> {
    if (!provider?.resolveConfigForLanguage) return null;
    if (voiceLanguageCode(language) === voiceLanguageCode(libraryLanguage)) return null;
    try {
        return await provider.resolveConfigForLanguage(language, cfg);
    } catch {
        return null;
    }
}
