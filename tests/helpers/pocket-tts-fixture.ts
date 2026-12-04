import { parseModelList, parseVoiceList } from '@main/services/tts/openai-server';
import type { OpenAiServerCatalog } from '@shared/openai-tts-server';

const ALIASES = [
    'tts-1',
    'tts-1-hd',
    'gpt-4o-mini-tts',
    'gpt-4o-mini-tts-2025-03-20',
    'pocket-tts',
];
const BOTH = ['english', 'french'];

/** What the owner's Pocket TTS server answers on /v1/models (trimmed). */
export const POCKET_MODELS_JSON = {
    object: 'list',
    data: [
        {
            id: 'english',
            language: 'en',
            default_voice: 'alba',
            voice_cloning: false,
            owned_by: 'kyutai',
        },
        {
            id: 'french',
            language: 'fr',
            default_voice: 'estelle',
            voice_cloning: false,
            owned_by: 'kyutai',
        },
        {
            id: 'africa-swh',
            language: 'sw',
            default_voice: 'swh',
            voice_cloning: true,
            owned_by: 'afrispeech',
        },
        ...ALIASES.map((id) => ({ id, alias_of: 'english', owned_by: 'pocket-tts-server' })),
    ],
};

/** What it answers on /v1/audio/voices (trimmed): built-in voices speak through both models. */
export const POCKET_VOICES_JSON = {
    object: 'list',
    data: [
        {
            id: 'alba',
            name: 'Alba',
            language: 'en',
            gender: 'female',
            type: 'builtin',
            models: BOTH,
        },
        {
            id: 'jane',
            name: 'Jane',
            language: 'en',
            gender: 'female',
            type: 'builtin',
            models: BOTH,
        },
        {
            id: 'michael',
            name: 'Michael',
            language: 'en',
            gender: 'male',
            type: 'builtin',
            models: BOTH,
        },
        {
            id: 'estelle',
            name: 'Estelle',
            language: 'fr',
            gender: 'female',
            type: 'builtin',
            models: BOTH,
        },
        { id: 'swh', name: 'swh', language: 'sw', type: 'builtin', models: ['africa-swh'] },
        { id: 'papa', name: 'Papa', language: 'sw', type: 'audio_sample', models: ['africa-swh'] },
    ],
};

export function pocketCatalog(): OpenAiServerCatalog {
    return {
        models: parseModelList(POCKET_MODELS_JSON),
        voices: parseVoiceList(POCKET_VOICES_JSON),
    };
}
