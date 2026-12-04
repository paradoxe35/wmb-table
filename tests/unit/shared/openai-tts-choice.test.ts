import { describe, expect, it } from 'vitest';
import {
    customServerDefaultModel,
    customServerDefaultVoice,
    listedModels,
    modelLanguageOf,
    openAiServerChoiceWarnings,
    voiceFitsModel,
    voiceSpeaksLanguage,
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
});

describe('what a voice can read', () => {
    it('reads every language of the models it works with, not only its own', () => {
        expect(voiceSpeaksLanguage(voice('jane'), 'fr', POCKET_CATALOG.models)).toBe(true);
        expect(voiceSpeaksLanguage(voice('estelle'), 'en', POCKET_CATALOG.models)).toBe(true);
        expect(voiceSpeaksLanguage(voice('swh'), 'fr', POCKET_CATALOG.models)).toBe(false);
        expect(voiceSpeaksLanguage(voice('swh'), 'sw', POCKET_CATALOG.models)).toBe(true);
    });

    it('falls back to the voice language when the server names no model for it', () => {
        const kokoro = { id: 'ff_siwis', name: 'Siwis', languageCodes: ['fr'] };
        expect(voiceSpeaksLanguage(kokoro, 'fr', [])).toBe(true);
        expect(voiceSpeaksLanguage(kokoro, 'en', [])).toBe(false);
        const silent = { id: 'x', name: 'x', languageCodes: [] };
        expect(voiceSpeaksLanguage(silent, 'en', [])).toBeUndefined();
    });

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

    it('warns about a voice or model the server does not list', () => {
        expect(warn({ voiceId: 'nobody', model: 'nothing' })).toEqual([
            { kind: 'unknownModel', model: 'nothing' },
            { kind: 'unknownVoice', voice: 'nobody' },
        ]);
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
