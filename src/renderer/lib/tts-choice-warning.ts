import type { TFunction } from 'i18next';
import { languageLabel, type TtsChoiceWarning } from '@shared/tts.types';

export function describeTtsChoiceWarning(
    t: TFunction,
    warning: TtsChoiceWarning,
    uiLanguage: string,
): string {
    const options = { interpolation: { escapeValue: false } };
    switch (warning.kind) {
        case 'unlistedVoice':
            return t("La voix « {{voice}} » n'est pas dans la liste du serveur.", {
                voice: warning.voice,
                ...options,
            });
        case 'unlistedModel':
            return t("Le modèle « {{model}} » n'est pas dans la liste du serveur.", {
                model: warning.model,
                ...options,
            });
        case 'voiceLanguage':
            return t(
                'La voix « {{voice}} » ne peut pas lire la langue de ce texte ({{language}}). Choisissez une autre voix.',
                {
                    voice: warning.voice,
                    language: languageLabel(warning.language, uiLanguage),
                    ...options,
                },
            );
        case 'voiceModel':
            return t(
                'La voix « {{voice}} » ne fonctionne pas avec le modèle « {{model}} » : le serveur refusera de lire.',
                { voice: warning.voice, model: warning.model, ...options },
            );
        case 'modelLanguage':
            return t(
                'Le modèle « {{model}} » lit en {{modelLanguage}}, pas dans la langue de ce texte ({{language}}). Choisissez « Automatique » ou un modèle de cette langue.',
                {
                    model: warning.model,
                    modelLanguage: languageLabel(warning.modelLanguage, uiLanguage),
                    language: languageLabel(warning.language, uiLanguage),
                    ...options,
                },
            );
        case 'noModelForLanguage':
            return t(
                'Aucun modèle du serveur ne lit la langue de ce texte ({{language}}). Le modèle « {{model}} » le lira.',
                {
                    model: warning.model,
                    language: languageLabel(warning.language, uiLanguage),
                    ...options,
                },
            );
    }
}
