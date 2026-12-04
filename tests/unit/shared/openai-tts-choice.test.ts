import { describe, expect, it } from 'vitest';
import {
    customServerDefaultModel,
    customServerDefaultVoice,
    languageChoicePatch,
    listedModels,
    modelLanguageOf,
    voiceFitsModel,
} from '@shared/openai-tts-choice';
import type { OpenAiServerCatalog } from '@shared/openai-tts-server';

describe('customServerDefaultModel', () => {
    const POCKET = [
        { id: 'english', language: 'en' },
        { id: 'french', language: 'fr' },
        { id: 'africa-swh', language: 'sw' },
        { id: 'tts-1' },
    ];

    it('uses the first listed model, or tts-1 when the server lists none', () => {
        expect(customServerDefaultModel([{ id: 'kokoro' }, { id: 'tts-1' }])).toBe('kokoro');
        expect(customServerDefaultModel([])).toBe('tts-1');
    });

    it('picks the model of the reading language when models name their language', () => {
        expect(customServerDefaultModel(POCKET, 'fr')).toBe('french');
        expect(customServerDefaultModel(POCKET, 'fr-CA')).toBe('french');
        expect(customServerDefaultModel(POCKET, 'en')).toBe('english');
        expect(customServerDefaultModel(POCKET, 'swa')).toBe('africa-swh');
    });

    it('falls back to the first model for a language no model speaks', () => {
        expect(customServerDefaultModel(POCKET, 'de')).toBe('english');
    });
});

const BOTH = ['english', 'french'];
const POCKET_CATALOG: OpenAiServerCatalog = {
    models: [
        { id: 'english', language: 'en', defaultVoice: 'alba', voiceCloning: false },
        { id: 'french', language: 'fr', defaultVoice: 'estelle', voiceCloning: false },
        { id: 'africa-swh', language: 'sw', defaultVoice: 'swh', voiceCloning: true },
        { id: 'tts-1', aliasOf: 'english' },
        { id: 'pocket-tts', aliasOf: 'english' },
    ],
    voices: [
        { id: 'alba', name: 'Alba', languageCodes: ['en'], models: BOTH },
        { id: 'jane', name: 'Jane', languageCodes: ['en'], models: BOTH },
        { id: 'estelle', name: 'Estelle', languageCodes: ['fr'], models: BOTH },
        { id: 'swh', name: 'swh', languageCodes: ['sw'], models: ['africa-swh'] },
        { id: 'papa', name: 'Papa', languageCodes: ['sw'], models: ['africa-swh'], isCloned: true },
    ],
};
const voice = (id: string) => POCKET_CATALOG.voices.find((v) => v.id === id)!;

describe('server models and their aliases', () => {
    it('lists only the real models, not the OpenAI names a server maps to them', () => {
        expect(listedModels(POCKET_CATALOG.models).map((m) => m.id)).toEqual([
            'english',
            'french',
            'africa-swh',
        ]);
    });

    it('gives an alias the language of the model it stands for', () => {
        expect(modelLanguageOf(POCKET_CATALOG.models, 'tts-1')).toBe('en');
        expect(modelLanguageOf(POCKET_CATALOG.models, 'french')).toBe('fr');
        expect(modelLanguageOf(POCKET_CATALOG.models, 'typed')).toBeUndefined();
    });

    it('never picks an alias as the automatic model', () => {
        const aliasFirst = [{ id: 'tts-1', aliasOf: 'kokoro' }, { id: 'kokoro' }];
        expect(customServerDefaultModel(aliasFirst)).toBe('kokoro');
        expect(customServerDefaultModel(POCKET_CATALOG.models, 'de')).toBe('english');
    });

    it('keeps an alias whose model the server does not list', () => {
        const orphan = [{ id: 'tts-1', aliasOf: 'hidden' }, { id: 'kokoro' }];
        expect(listedModels(orphan).map((m) => m.id)).toEqual(['tts-1', 'kokoro']);
    });
});

describe('the automatic model for a chosen voice', () => {
    it('is the language model the voice works with', () => {
        expect(customServerDefaultModel(POCKET_CATALOG.models, 'fr', voice('jane'))).toBe('french');
    });

    it("is the language's model even when the voice cannot use it", () => {
        expect(customServerDefaultModel(POCKET_CATALOG.models, 'fr', voice('swh'))).toBe('french');
        expect(customServerDefaultModel(POCKET_CATALOG.models, 'sw', voice('jane'))).toBe(
            'africa-swh',
        );
    });

    it('is the first model for a voice that names none', () => {
        const kokoro = [{ id: 'kokoro' }, { id: 'other' }];
        const bella = { id: 'af_bella', name: 'Bella', languageCodes: ['en'] };
        expect(customServerDefaultModel(kokoro, 'fr', bella)).toBe('kokoro');
    });
});

describe('what a voice can read', () => {
    it('works with a model, or an alias of it, the voice lists', () => {
        expect(voiceFitsModel(voice('jane'), 'french', POCKET_CATALOG.models)).toBe(true);
        expect(voiceFitsModel(voice('jane'), 'tts-1', POCKET_CATALOG.models)).toBe(true);
        expect(voiceFitsModel(voice('jane'), 'africa-swh', POCKET_CATALOG.models)).toBe(false);
        expect(voiceFitsModel({ id: 'x', name: 'x', languageCodes: [] }, 'm', [])).toBe(true);
    });
});

describe('the automatic voice', () => {
    it("is the default voice of the language's model", () => {
        expect(customServerDefaultVoice(POCKET_CATALOG, 'french', 'fr')).toBe('estelle');
        expect(customServerDefaultVoice(POCKET_CATALOG, 'english', 'en')).toBe('alba');
        expect(customServerDefaultVoice(POCKET_CATALOG, 'tts-1', 'en')).toBe('alba');
    });

    it('is a voice of the language that works with the model when the model names none', () => {
        const catalog = {
            models: [{ id: 'kokoro' }],
            voices: [
                { id: 'af_bella', name: 'Bella', languageCodes: ['en'] },
                { id: 'ff_siwis', name: 'Siwis', languageCodes: ['fr'] },
            ],
        };
        expect(customServerDefaultVoice(catalog, 'kokoro', 'fr')).toBe('ff_siwis');
        expect(customServerDefaultVoice(catalog, 'kokoro', 'de')).toBe('af_bella');
        expect(customServerDefaultVoice({ models: [], voices: [] }, 'kokoro', 'fr')).toBe(
            undefined,
        );
    });
});

describe('a cloned voice the server lists no models for', () => {
    it('works with the models that say they speak with cloned voices', () => {
        const cloned = { id: 'maman', name: 'Maman', languageCodes: ['fr'], isCloned: true };
        expect(voiceFitsModel(cloned, 'french', POCKET_CATALOG.models)).toBe(false);
        expect(voiceFitsModel(cloned, 'africa-swh', POCKET_CATALOG.models)).toBe(true);
        expect(customServerDefaultModel(POCKET_CATALOG.models, 'fr', cloned)).toBe('french');
    });
});

describe('languageChoicePatch, for the automatic voice switch', () => {
    const patch = (choice: { model?: string; voiceId?: string }, language: string) =>
        languageChoicePatch(POCKET_CATALOG, choice, language);

    it('fills in the model of the language and its voice on a new setup', () => {
        expect(patch({}, 'fr')).toEqual({ model: 'french', voiceId: 'estelle' });
    });

    it('moves jane from French to English, keeping her', () => {
        expect(patch({ model: 'french', voiceId: 'jane' }, 'en')).toEqual({ model: 'english' });
    });

    it("moves to Swahili with its model and voice, since jane can't use africa-swh", () => {
        expect(patch({ model: 'french', voiceId: 'jane' }, 'sw')).toEqual({
            model: 'africa-swh',
            voiceId: 'swh',
        });
    });

    it('comes back from Swahili to French with estelle, since swh cannot use french', () => {
        expect(patch({ model: 'africa-swh', voiceId: 'swh' }, 'fr')).toEqual({
            model: 'french',
            voiceId: 'estelle',
        });
    });

    it('fills in the Swahili model and its voice when no voice is saved', () => {
        expect(patch({ model: 'french' }, 'sw')).toEqual({ model: 'africa-swh', voiceId: 'swh' });
    });

    it("replaces a cloned voice the French model can't use with its voice", () => {
        expect(patch({ model: 'french', voiceId: 'papa' }, 'fr')).toEqual({ voiceId: 'estelle' });
        expect(patch({ voiceId: 'papa' }, 'fr')).toEqual({ model: 'french', voiceId: 'estelle' });
        expect(patch({ model: 'africa-swh', voiceId: 'papa' }, 'fr')).toEqual({
            model: 'french',
            voiceId: 'estelle',
        });
    });

    it('keeps a cloned voice on a server whose French model can clone', () => {
        const cloned = { id: 'maman', name: 'Maman', languageCodes: ['fr'], isCloned: true };
        const catalog = {
            models: POCKET_CATALOG.models.map((model) =>
                model.id === 'french' ? { ...model, voiceCloning: true } : model,
            ),
            voices: [...POCKET_CATALOG.voices, cloned],
        };
        expect(
            languageChoicePatch(catalog, { model: 'french', voiceId: 'maman' }, 'fr'),
        ).toBeNull();
        expect(
            languageChoicePatch(catalog, { model: 'africa-swh', voiceId: 'maman' }, 'fr'),
        ).toEqual({ model: 'french' });
    });

    it('keeps a model that states no language, or that the server does not list', () => {
        const mixed = {
            ...POCKET_CATALOG,
            models: [...POCKET_CATALOG.models, { id: 'kokoro' }],
        };
        expect(languageChoicePatch(mixed, { model: 'kokoro', voiceId: 'jane' }, 'en')).toBeNull();
        expect(patch({ model: 'typed-model', voiceId: 'jane' }, 'en')).toBeNull();
    });

    it('leaves a choice that already reads the language alone', () => {
        expect(patch({ model: 'french', voiceId: 'jane' }, 'fr')).toBeNull();
        expect(patch({ model: 'tts-1', voiceId: 'jane' }, 'en')).toBeNull();
    });

    it('keeps a voice the server does not list', () => {
        expect(patch({ model: 'french', voiceId: 'af_bella+af_sky' }, 'en')).toEqual({
            model: 'english',
        });
    });

    it('changes nothing on a server that names no languages, or none for this one', () => {
        const kokoro = { models: [{ id: 'kokoro' }], voices: [] };
        expect(languageChoicePatch(kokoro, {}, 'fr')).toBeNull();
        expect(patch({ model: 'french', voiceId: 'jane' }, 'de')).toBeNull();
    });
});
