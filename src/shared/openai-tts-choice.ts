import { voiceLanguageCode, type TtsVoice } from './tts.types';
import type { OpenAiServerCatalog, OpenAiServerModel } from './openai-tts-server';

const CUSTOM_SERVER_FALLBACK_MODEL = 'tts-1';

export interface OpenAiServerChoice {
    model?: string;
    voiceId?: string;
}

type Models = readonly OpenAiServerModel[];

function sameLanguage(code: string, language: string): boolean {
    return voiceLanguageCode(code) === voiceLanguageCode(language);
}

/**
 * The server's own models, without the OpenAI names (`tts-1`…) it answers to as aliases of
 * them. An alias of a model the server does not list is the only way to reach it, so it stays.
 */
export function listedModels(models: Models): OpenAiServerModel[] {
    return models.filter(
        (model) => !model.aliasOf || !models.some((target) => target.id === model.aliasOf),
    );
}

/** The model an id names, following an alias to the model it stands for. */
function findModel(models: Models, id: string) {
    const model = models.find((item) => item.id === id);
    if (!model?.aliasOf) return model;
    return models.find((item) => item.id === model.aliasOf) ?? model;
}

export function modelLanguageOf(models: Models, id: string): string | undefined {
    return findModel(models, id)?.language;
}

function modelSpeaks(model: OpenAiServerModel, language: string): boolean {
    return Boolean(model.language && sameLanguage(model.language, language));
}

/**
 * The models a voice works with, when the server says: its own list, or for a cloned voice
 * that has none, the models that say they speak with cloned voices.
 */
function voiceModels(voice: TtsVoice, models: Models): string[] | undefined {
    if (voice.models?.length) return voice.models;
    if (!voice.isCloned || !models.some((model) => model.voiceCloning !== undefined)) {
        return undefined;
    }
    return models.filter((model) => model.voiceCloning).map((model) => model.id);
}

/**
 * The model carries the language, so any voice reads any language its model reads: `jane` is
 * English but reads French through `french`. A voice the server says nothing about works with
 * any model.
 */
export function voiceFitsModel(voice: TtsVoice, modelId: string, models: Models): boolean {
    const usable = voiceModels(voice, models);
    if (!usable) return true;
    const realId = findModel(models, modelId)?.id ?? modelId;
    return usable.includes(modelId) || usable.includes(realId);
}

/**
 * The model of the reading language that the voice works with; else, for a voice the server
 * names models for, one it works with, so the voice is kept; else the language's model or the
 * server's first. What is read when no model is chosen.
 */
export function customServerDefaultModel(
    models: Models,
    language?: string,
    voice?: TtsVoice,
): string {
    const own = listedModels(models);
    const spoken = language ? own.filter((model) => modelSpeaks(model, language)) : [];
    const fits = (model: OpenAiServerModel) => !voice || voiceFitsModel(voice, model.id, models);
    const voiceOwn = voice && voiceModels(voice, models) ? own.find(fits) : undefined;
    const model = spoken.find(fits) ?? voiceOwn ?? spoken[0] ?? own[0] ?? models[0];
    return model?.id ?? CUSTOM_SERVER_FALLBACK_MODEL;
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

/** Whether the switch must leave the saved model alone, as Edge leaves a voice of the language. */
function keepsSavedModel(
    models: Models,
    choice: OpenAiServerChoice,
    language: string,
    voice: TtsVoice | undefined,
): boolean {
    if (!choice.model) return false;
    const modelLanguage = modelLanguageOf(models, choice.model);
    if (!modelLanguage) return true;
    if (voice && !voiceFitsModel(voice, choice.model, models)) return false;
    return sameLanguage(modelLanguage, language);
}

/**
 * What the "change the voice automatically" switch changes for a document language, as the
 * other providers do. A saved voice is never replaced: the model moves to one of the language
 * the voice works with, else to any the voice works with. A saved model that names no language,
 * or that the server does not list, stays. Only a missing voice is filled in. Null when nothing
 * changes, or when no model of the server reads the language.
 */
export function languageChoicePatch(
    catalog: OpenAiServerCatalog,
    choice: OpenAiServerChoice,
    language: string,
): OpenAiServerChoice | null {
    const { models, voices } = catalog;
    if (!listedModels(models).some((model) => modelSpeaks(model, language))) return null;

    const voice = voices.find((item) => item.id === choice.voiceId);
    const model = keepsSavedModel(models, choice, language, voice)
        ? choice.model!
        : customServerDefaultModel(models, language, voice);
    const voiceId = choice.voiceId ? undefined : customServerDefaultVoice(catalog, model, language);
    const patch: OpenAiServerChoice = {
        ...(model !== choice.model ? { model } : {}),
        ...(voiceId ? { voiceId } : {}),
    };
    return Object.keys(patch).length > 0 ? patch : null;
}
