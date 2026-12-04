import { describe, expect, it } from 'vitest';
import {
    customServerDefaultModel,
    customServerDefaultVoice,
    listedModels,
    modelLanguageOf,
    openAiServerChoiceWarnings,
    openAiServerReadingWarnings,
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

    it('is a model the voice works with when no model of the language does', () => {
        expect(customServerDefaultModel(POCKET_CATALOG.models, 'fr', voice('swh'))).toBe(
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

describe('openAiServerChoiceWarnings', () => {
    const warn = (choice: { model?: string; voiceId?: string }, language = 'fr') =>
        openAiServerChoiceWarnings(POCKET_CATALOG, choice, language);

    it('has nothing to say about jane, or any built-in voice, reading French', () => {
        expect(warn({ voiceId: 'jane' })).toEqual([]);
        expect(warn({ voiceId: 'jane', model: 'french' })).toEqual([]);
        expect(warn({})).toEqual([]);
    });

    it('lets a voice that names no models read any language', () => {
        const kokoro = {
            models: [{ id: 'kokoro' }],
            voices: [{ id: 'ff_siwis', name: 'Siwis', languageCodes: ['fr'] }],
        };
        expect(openAiServerChoiceWarnings(kokoro, { voiceId: 'ff_siwis' }, 'en')).toEqual([]);
    });

    it('warns about a voice that cannot read the document language', () => {
        expect(warn({ voiceId: 'swh' })).toEqual([
            { kind: 'voiceLanguage', voice: 'swh', language: 'fr' },
        ]);
        expect(warn({ voiceId: 'papa' })).toEqual([
            { kind: 'voiceLanguage', voice: 'papa', language: 'fr' },
        ]);
    });

    it('warns about a chosen model of another language, aliases included', () => {
        expect(warn({ model: 'english' })).toEqual([
            { kind: 'modelLanguage', model: 'english', modelLanguage: 'en', language: 'fr' },
        ]);
        expect(warn({ model: 'tts-1' })).toEqual([
            { kind: 'modelLanguage', model: 'tts-1', modelLanguage: 'en', language: 'fr' },
        ]);
        expect(warn({ model: 'tts-1' }, 'en')).toEqual([]);
    });

    it('warns about a voice the chosen model cannot use', () => {
        expect(warn({ voiceId: 'jane', model: 'africa-swh' }, 'sw')).toEqual([
            { kind: 'voiceModel', voice: 'jane', model: 'africa-swh' },
        ]);
    });

    it('only notes a voice or model the server does not list, and never when reading', () => {
        expect(warn({ voiceId: 'nobody', model: 'nothing' })).toEqual([
            { kind: 'unlistedModel', model: 'nothing' },
            { kind: 'unlistedVoice', voice: 'nobody' },
        ]);
        expect(
            openAiServerReadingWarnings(
                POCKET_CATALOG,
                { voiceId: 'nobody', model: 'nothing' },
                'fr',
            ),
        ).toEqual([]);
    });

    it('reads a Kokoro blend without a reading warning', () => {
        const kokoro = {
            models: [{ id: 'kokoro' }],
            voices: [
                { id: 'af_bella', name: 'af_bella', languageCodes: [] },
                { id: 'af_sky', name: 'af_sky', languageCodes: [] },
            ],
        };
        const blend = { voiceId: 'af_bella+af_sky' };
        expect(openAiServerReadingWarnings(kokoro, blend, 'en')).toEqual([]);
        expect(openAiServerChoiceWarnings(kokoro, blend, 'en')).toEqual([
            { kind: 'unlistedVoice', voice: 'af_bella+af_sky' },
        ]);
    });

    it('gives a cloned voice with no model list the models that say they clone', () => {
        const cloned = { id: 'maman', name: 'Maman', languageCodes: ['fr'], isCloned: true };
        const catalog = { ...POCKET_CATALOG, voices: [...POCKET_CATALOG.voices, cloned] };
        expect(voiceFitsModel(cloned, 'french', catalog.models)).toBe(false);
        expect(voiceFitsModel(cloned, 'africa-swh', catalog.models)).toBe(true);
        expect(customServerDefaultModel(catalog.models, 'fr', cloned)).toBe('africa-swh');
        expect(openAiServerChoiceWarnings(catalog, { voiceId: 'maman' }, 'fr')).toEqual([
            { kind: 'voiceLanguage', voice: 'maman', language: 'fr' },
        ]);
        expect(
            openAiServerChoiceWarnings(catalog, { voiceId: 'maman', model: 'french' }, 'fr'),
        ).toEqual([{ kind: 'voiceModel', voice: 'maman', model: 'french' }]);
    });

    it('says when no model reads the document language', () => {
        expect(warn({}, 'de')).toEqual([
            { kind: 'noModelForLanguage', model: 'english', language: 'de' },
        ]);
    });

    it('says nothing about what a server that lists nothing accepts', () => {
        const empty = { models: [], voices: [] };
        expect(openAiServerChoiceWarnings(empty, { voiceId: 'a', model: 'b' }, 'fr')).toEqual([]);
    });
});
