import { voiceLanguageCode, type TtsChoiceWarning, type TtsVoice } from './tts.types';
import type { OpenAiServerCatalog, OpenAiServerModel } from './openai-tts-server';

const CUSTOM_SERVER_FALLBACK_MODEL = 'tts-1';

export interface OpenAiServerChoice {
    model?: string;
    voiceId?: string;
}

function sameLanguage(code: string, language: string): boolean {
    return voiceLanguageCode(code) === voiceLanguageCode(language);
}

/** The server's own models, without the OpenAI names (`tts-1`…) it answers to as aliases. */
export function listedModels(models: readonly OpenAiServerModel[]): OpenAiServerModel[] {
    return models.filter((model) => !model.aliasOf);
}

/** The model an id names, following an alias to the model it stands for. */
function findModel(models: readonly OpenAiServerModel[], id: string) {
    const model = models.find((item) => item.id === id);
    if (!model?.aliasOf) return model;
    return models.find((item) => item.id === model.aliasOf) ?? model;
}

export function modelLanguageOf(
    models: readonly OpenAiServerModel[],
    id: string,
): string | undefined {
    return findModel(models, id)?.language;
}

function modelSpeaks(model: OpenAiServerModel, language: string): boolean {
    return Boolean(model.language && sameLanguage(model.language, language));
}

/**
 * A Pocket TTS voice reads the language of every model it works with, not only its own:
 * `jane` is English but reads French through the `french` model. Undefined when nobody says.
 */
export function voiceSpeaksLanguage(
    voice: TtsVoice,
    language: string,
    models: readonly OpenAiServerModel[],
): boolean | undefined {
    const throughModels = (voice.models ?? [])
        .map((id) => modelLanguageOf(models, id))
        .filter((code): code is string => Boolean(code));
    const languages = throughModels.length > 0 ? throughModels : voice.languageCodes;
    if (languages.length === 0) return undefined;
    return languages.some((code) => sameLanguage(code, language));
}

/** A server that lists no models for a voice lets it speak with any. */
export function voiceFitsModel(
    voice: TtsVoice,
    modelId: string,
    models: readonly OpenAiServerModel[],
): boolean {
    if (!voice.models?.length) return true;
    const realId = findModel(models, modelId)?.id ?? modelId;
    return voice.models.includes(modelId) || voice.models.includes(realId);
}

/**
 * The model of the reading language, one the chosen voice works with when there are several;
 * else the server's first own model.
 */
export function customServerDefaultModel(
    models: readonly OpenAiServerModel[],
    language?: string,
    voice?: TtsVoice,
): string {
    const own = listedModels(models);
    const spoken = language ? own.filter((model) => modelSpeaks(model, language)) : [];
    const fitting = voice && spoken.find((model) => voiceFitsModel(voice, model.id, models));
    return (fitting || spoken[0] || own[0] || models[0])?.id ?? CUSTOM_SERVER_FALLBACK_MODEL;
}

/** The voice the model names as its default, else a built-in voice of the language it can use. */
export function customServerDefaultVoice(
    catalog: OpenAiServerCatalog,
    modelId: string,
    language: string,
): string | undefined {
    const { models, voices } = catalog;
    const named = findModel(models, modelId)?.defaultVoice;
    if (named && (voices.length === 0 || voices.some((voice) => voice.id === named))) return named;
    const usable = voices.filter(
        (voice) => !voice.isCloned && voiceFitsModel(voice, modelId, models),
    );
    const native = usable.find((voice) =>
        voice.languageCodes.some((code) => sameLanguage(code, language)),
    );
    return (native ?? usable[0] ?? voices[0])?.id;
}

function voiceWarning(
    voice: TtsVoice,
    model: string,
    modelChosen: boolean,
    language: string,
    models: readonly OpenAiServerModel[],
): TtsChoiceWarning | undefined {
    if (!voiceFitsModel(voice, model, models)) {
        return modelChosen
            ? { kind: 'voiceModel', voice: voice.id, model }
            : { kind: 'voiceLanguage', voice: voice.id, language };
    }
    if (voiceSpeaksLanguage(voice, language, models) === false) {
        return { kind: 'voiceLanguage', voice: voice.id, language };
    }
    return undefined;
}

/**
 * What will go wrong with the reader's choice for a document language. The choice is never
 * changed: the reader sees why instead. A server that lists nothing gets no warning.
 */
export function openAiServerChoiceWarnings(
    catalog: OpenAiServerCatalog,
    choice: OpenAiServerChoice,
    language: string,
): TtsChoiceWarning[] {
    const { models, voices } = catalog;
    const warnings: TtsChoiceWarning[] = [];
    const chosenVoice = voices.find((voice) => voice.id === choice.voiceId);
    if (choice.model && models.length > 0 && !models.some((model) => model.id === choice.model)) {
        warnings.push({ kind: 'unknownModel', model: choice.model });
    }
    if (choice.voiceId && voices.length > 0 && !chosenVoice) {
        warnings.push({ kind: 'unknownVoice', voice: choice.voiceId });
    }

    const model = choice.model || customServerDefaultModel(models, language, chosenVoice);
    const modelLanguage = modelLanguageOf(models, model);
    if (modelLanguage && !sameLanguage(modelLanguage, language)) {
        warnings.push(
            choice.model
                ? { kind: 'modelLanguage', model, modelLanguage, language }
                : { kind: 'noModelForLanguage', model, language },
        );
    }

    const voiceProblem =
        chosenVoice && voiceWarning(chosenVoice, model, Boolean(choice.model), language, models);
    if (voiceProblem) warnings.push(voiceProblem);
    return warnings;
}
