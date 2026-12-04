import type { TFunction } from 'i18next';
import { languageLabel, type TtsChoiceWarning } from '@shared/tts.types';

export function describeTtsChoiceWarning(
    t: TFunction,
    warning: TtsChoiceWarning,
    uiLanguage: string,
): string {
    const options = { interpolation: { escapeValue: false } };
    switch (warning.kind) {
        case 'unknownVoice':
            return t(
                'Le serveur ne propose pas la voix « {{voice}} ». La lecture échouera : choisissez une voix de la liste.',
                { voice: warning.voice, ...options },
            );
        case 'unknownModel':
            return t(
                'Le serveur ne propose pas le modèle « {{model}} ». La lecture échouera : choisissez un modèle de la liste.',
                { model: warning.model, ...options },
            );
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
