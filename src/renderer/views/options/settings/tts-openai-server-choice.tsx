import { Alert, AutoComplete, Space } from 'antd';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { LANG_LABELS_NATIVE, languageLabel, voiceLanguageCode } from '@shared/tts.types';
import type { TtsChoiceWarning, TtsVoice } from '@shared/tts.types';
import type { OpenAiServerModel, VoiceCloningSupport } from '@shared/openai-tts-server';
import { useResolvedUiLanguage } from '@renderer/hooks';
import { describeTtsChoiceWarning } from '@renderer/lib/tts-choice-warning';
import { ClonedTag } from './tts-voice-clone';

/** How the OpenAI-compatible server's models, voices and choice problems read in the settings. */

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
 * Cloned voices first, in their own group, then the server's voices by language, the reading
 * language first and voices of no stated language last.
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
                  ...clonedGroup,
                  {
                      label: t('Autres voix'),
                      options: builtIn.map((voice) => voiceOption(voice, t)),
                  },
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
    return [...clonedGroup, ...byLanguage];
}

function isNote(warning: TtsChoiceWarning): boolean {
    return warning.kind === 'unlistedModel' || warning.kind === 'unlistedVoice';
}

function WarningList({ type, items }: { type: 'info' | 'warning'; items: TtsChoiceWarning[] }) {
    const { t } = useTranslation();
    const uiLanguage = useResolvedUiLanguage();
    if (items.length === 0) return null;
    return (
        <Alert
            type={type}
            showIcon
            role={type === 'warning' ? 'alert' : undefined}
            title={
                <Space orientation="vertical" size={2}>
                    {items.map((item) => (
                        <span key={JSON.stringify(item)}>
                            {describeTtsChoiceWarning(t, item, uiLanguage)}
                        </span>
                    ))}
                </Space>
            }
        />
    );
}

/** Problems as warnings; a voice or model the server does not list only as a note. */
export function ChoiceWarnings({ warnings }: { warnings: TtsChoiceWarning[] }) {
    return (
        <>
            <WarningList type="warning" items={warnings.filter((item) => !isNote(item))} />
            <WarningList type="info" items={warnings.filter(isNote)} />
        </>
    );
}

/** The automatic model follows the document language only when the server names languages. */
export function modelHint(t: TFunction, models: OpenAiServerModel[]): string {
    return models.some((model) => model.language)
        ? t('Laissez vide pour lire chaque document avec le modèle de sa langue.')
        : t('Laissez vide pour lire avec le premier modèle du serveur.');
}

export function cloningNote(t: TFunction, support: VoiceCloningSupport): string | undefined {
    if (!support.cloningModels?.length) return undefined;
    return t('Les voix clonées ne fonctionnent qu’avec ces modèles : {{models}}.', {
        models: support.cloningModels.join(', '),
        interpolation: { escapeValue: false },
    });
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
