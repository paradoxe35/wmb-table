import { voiceLanguageCode, type TtsChoiceWarning, type TtsVoice } from './tts.types';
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
 * The model of the reading language that the chosen voice works with; else a model the voice
 * works with, so the server does not refuse it; else the language's model or the server's first.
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

function unlistedNotes(catalog: OpenAiServerCatalog, choice: OpenAiServerChoice) {
    const { models, voices } = catalog;
    const notes: TtsChoiceWarning[] = [];
    if (choice.model && models.length > 0 && !models.some((model) => model.id === choice.model)) {
        notes.push({ kind: 'unlistedModel', model: choice.model });
    }
    if (choice.voiceId && voices.length > 0 && !voices.some((v) => v.id === choice.voiceId)) {
        notes.push({ kind: 'unlistedVoice', voice: choice.voiceId });
    }
    return notes;
}

function languageWarning(
    models: Models,
    choice: OpenAiServerChoice,
    model: string,
    language: string,
    voice: TtsVoice | undefined,
): TtsChoiceWarning | undefined {
    const modelLanguage = modelLanguageOf(models, model);
    if (!modelLanguage || sameLanguage(modelLanguage, language)) return undefined;
    if (choice.model) return { kind: 'modelLanguage', model, modelLanguage, language };
    const languageHasModel = listedModels(models).some((item) => modelSpeaks(item, language));
    return voice && languageHasModel
        ? { kind: 'voiceLanguage', voice: voice.id, language }
        : { kind: 'noModelForLanguage', model, language };
}

/**
 * What will go wrong with the reader's choice for a document language: a model of another
 * language, or a voice the needed model cannot use. The choice is never changed: the reader sees
 * why instead. A voice or model the server does not list is only noted, since a server may take
 * more than it lists (a Kokoro blend such as `af_bella+af_sky`).
 */
export function openAiServerChoiceWarnings(
    catalog: OpenAiServerCatalog,
    choice: OpenAiServerChoice,
    language: string,
): TtsChoiceWarning[] {
    const { models, voices } = catalog;
    const voice = voices.find((item) => item.id === choice.voiceId);
    const model = choice.model || customServerDefaultModel(models, language, voice);
    const warnings = unlistedNotes(catalog, choice);
    const languageProblem = languageWarning(models, choice, model, language, voice);
    if (languageProblem) warnings.push(languageProblem);
    if (
        voice &&
        languageProblem?.kind !== 'voiceLanguage' &&
        !voiceFitsModel(voice, model, models)
    ) {
        warnings.push(
            choice.model
                ? { kind: 'voiceModel', voice: voice.id, model }
                : { kind: 'voiceLanguage', voice: voice.id, language },
        );
    }
    return warnings;
}

/** The warnings worth a message when reading starts: notes stay in the settings. */
export function openAiServerReadingWarnings(
    catalog: OpenAiServerCatalog,
    choice: OpenAiServerChoice,
    language: string,
): TtsChoiceWarning[] {
    return openAiServerChoiceWarnings(catalog, choice, language).filter(
        (warning) => warning.kind !== 'unlistedModel' && warning.kind !== 'unlistedVoice',
    );
}
