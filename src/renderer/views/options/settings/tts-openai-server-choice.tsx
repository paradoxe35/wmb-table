import type { AutoComplete } from 'antd';
import type { TFunction } from 'i18next';
import { LANG_LABELS_NATIVE, languageLabel, voiceLanguageCode } from '@shared/tts.types';
import type { TtsVoice } from '@shared/tts.types';
import type { OpenAiServerModel, VoiceCloningSupport } from '@shared/openai-tts-server';
import { ClonedTag } from './tts-voice-clone';

/** How the OpenAI-compatible server's models and voices read in the settings. */

type AutoCompleteOptions = NonNullable<React.ComponentProps<typeof AutoComplete>['options']>;

function genderLabel(t: TFunction, gender: TtsVoice['gender']): string | undefined {
    if (gender === 'female') return t('Femme');
    if (gender === 'male') return t('Homme');
    if (gender === 'neutral') return t('Neutre');
    return undefined;
}

export function voiceText(voice: TtsVoice, t: TFunction): string {
    const name = voice.name === voice.id ? voice.id : `${voice.name} (${voice.id})`;
    const gender = genderLabel(t, voice.gender);
    return gender ? `${name} · ${gender}` : name;
}

export function modelText(model: OpenAiServerModel, uiLanguage: string): string {
    return model.language ? `${model.id} (${languageLabel(model.language, uiLanguage)})` : model.id;
}

function voiceOption(voice: TtsVoice, t: TFunction) {
    const text = voiceText(voice, t);
    return {
        label: voice.isCloned ? (
            <span>
                {text}
                <ClonedTag />
            </span>
        ) : (
            text
        ),
        searchText: text,
        value: voice.id,
    };
}

/**
 * The server's voices by language, the reading language first and voices of no stated language
 * last, then the cloned voices in their own group.
 */
export function voiceOptions(
    voices: TtsVoice[],
    t: TFunction,
    uiLanguage: string,
    speechLanguage: string,
): AutoCompleteOptions {
    const cloned = voices.filter((voice) => voice.isCloned);
    const builtIn = voices.filter((voice) => !voice.isCloned);
    const clonedGroup = cloned.length
        ? [{ label: t('Voix clonées'), options: cloned.map((voice) => voiceOption(voice, t)) }]
        : [];
    if (builtIn.every((voice) => voice.languageCodes.length === 0)) {
        return clonedGroup.length
            ? [
                  {
                      label: t('Autres voix'),
                      options: builtIn.map((voice) => voiceOption(voice, t)),
                  },
                  ...clonedGroup,
              ]
            : builtIn.map((voice) => voiceOption(voice, t));
    }

    const groups = new Map<string, TtsVoice[]>();
    for (const voice of builtIn) {
        const language = voice.languageCodes[0] ?? '';
        groups.set(language, [...(groups.get(language) ?? []), voice]);
    }
    const reading = voiceLanguageCode(speechLanguage);
    const rank = (language: string) => (language === reading ? 0 : language ? 1 : 2);
    const byLanguage = [...groups.entries()]
        .sort(([a], [b]) => rank(a) - rank(b))
        .map(([language, items]) => ({
            label: language ? languageLabel(language, uiLanguage) : t('Autres voix'),
            options: items.map((voice) => voiceOption(voice, t)),
        }));
    return [...byLanguage, ...clonedGroup];
}

const NAMED_CLONING_MODELS = 3;

/** Which models can use a cloned voice; a long list is cut short so it stays readable. */
export function cloningNote(t: TFunction, support: VoiceCloningSupport): string | undefined {
    const models = support.cloningModels ?? [];
    if (models.length === 0) return undefined;
    const options = { interpolation: { escapeValue: false } };
    if (models.length <= NAMED_CLONING_MODELS) {
        return t('Les voix clonées ne fonctionnent qu’avec ces modèles : {{models}}.', {
            models: models.join(', '),
            ...options,
        });
    }
    return t(
        'Les voix clonées ne fonctionnent qu’avec {{count}} modèles de ce serveur, par exemple : {{models}}.',
        {
            count: models.length,
            models: models.slice(0, NAMED_CLONING_MODELS).join(', '),
            ...options,
        },
    );
}

export function cloningLanguages(
    models: OpenAiServerModel[],
    support: VoiceCloningSupport,
): string[] {
    const languages = models
        .filter((model) => support.cloningModels?.includes(model.id) && model.language)
        .map((model) => model.language as string);
    return languages.length > 0 ? [...new Set(languages)] : Object.keys(LANG_LABELS_NATIVE);
}
