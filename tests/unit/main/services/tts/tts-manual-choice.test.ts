import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
    createDefaultTtsSettings,
    type TtsCacheKey,
    type TtsProviderSettings,
    type TtsProviderType,
    type TtsSegment,
    type TtsSettings,
} from '@shared/tts.types';

const sendToRenderer = vi.fn();

vi.mock('electron-log', () => ({
    default: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('@main/lib/window', () => ({ getMainWindow: () => ({}) }));
vi.mock('@main/ipc/ipc-bridge', () => ({
    sendToRenderer: (...args: unknown[]) => sendToRenderer(...args),
}));
vi.mock('@main/lib/app-paths', () => ({
    getTtsCacheDir: () => '/tmp/tts-cache',
    getTtsResourceDir: () => '/tmp/tts-resources',
}));
vi.mock('@main/services/tts/silence', () => ({ disposeSilenceTrimming: vi.fn() }));

let stored: TtsSettings;
vi.mock('@main/database/repositories/tts.repository', () => ({
    ensureSettings: () => structuredClone(stored),
    updateSettings: (partial: Partial<TtsSettings>) => {
        stored = { ...stored, ...partial };
        return structuredClone(stored);
    },
}));

const lookedUp: TtsCacheKey[] = [];
vi.mock('@main/services/tts/tts-cache', () => ({
    TtsCache: class {
        async setMaxSize() {}
        async flush() {}
        async lookup(key: TtsCacheKey) {
            lookedUp.push(key);
            return null;
        }
        async set(key: TtsCacheKey) {
            return { path: `/tmp/tts-cache/${key.textHash}.mp3`, mimeType: 'audio/mp3' };
        }
    },
}));

type Choice = Pick<TtsProviderSettings, 'voiceId' | 'model'>;

/** What each provider's own switch picks for a language, in the shape that provider returns. */
const LANGUAGE_CHOICES: Record<string, Record<string, Choice>> = {
    edge: { fr: { voiceId: 'fr-FR-HenriNeural' }, en: { voiceId: 'en-US-AndrewNeural' } },
    sherpa: {
        fr: { voiceId: 'vits-fr#0', model: 'vits-fr' },
        en: { voiceId: 'vits-en#0', model: 'vits-en' },
    },
    cartesia: { fr: { voiceId: 'cartesia-fr' }, en: { voiceId: 'cartesia-en' } },
    'openai-compatible': { fr: { model: 'french' }, en: { model: 'english' } },
};

/** What a provider answers for a language it has no voice for: Edge, Sherpa without the model, Cartesia without a key. */
const NO_VOICE: Record<string, Choice> = {
    edge: { voiceId: '' },
    sherpa: { voiceId: '', model: '' },
    cartesia: { voiceId: '' },
};
let lookupFails = false;

const synthesized: Choice[] = [];
const resolved: string[] = [];

function stubFor(type: TtsProviderType) {
    return class {
        setConfig() {}
        async getInfo() {
            return {};
        }
        async trimSilence<T>(result: T) {
            return result;
        }
        async synthesize(request: Choice) {
            synthesized.push({ voiceId: request.voiceId, model: request.model });
            return { audioBase64: '', mimeType: 'audio/mp3' };
        }
        async previewVoice(request: Choice) {
            return this.synthesize(request);
        }
        async resolveConfigForLanguage(language: string, cfg?: TtsProviderSettings) {
            resolved.push(language);
            if (lookupFails) throw new TypeError('fetch failed');
            const wanted = LANGUAGE_CHOICES[type][language] ?? NO_VOICE[type];
            const fits = Object.entries(wanted).every(
                ([field, value]) => cfg?.[field as keyof Choice] === value,
            );
            return fits ? null : wanted;
        }
    };
}
vi.doMock('@main/services/tts/edge.provider', () => ({ EdgeProvider: stubFor('edge') }));
vi.doMock('@main/services/tts/sherpa.provider', () => ({ SherpaProvider: stubFor('sherpa') }));
vi.doMock('@main/services/tts/cartesia.provider', () => ({
    CartesiaProvider: stubFor('cartesia'),
}));
vi.doMock('@main/services/tts/openai.provider', () => ({
    OpenAiProvider: stubFor('openai-compatible'),
}));
vi.doMock('@main/services/tts/elevenlabs.provider', () => ({
    ElevenLabsProvider: stubFor('edge'),
}));

const { TtsService } = await import('@main/services/tts/tts.service');

const SEGMENTS = [{ index: 0, text: 'Au commencement était la Parole.' } as TtsSegment];

/** A choice made by hand in a French library that the switch would not make for French. */
const MANUAL: Record<string, Choice> = {
    edge: { voiceId: 'en-GB-RyanNeural' },
    sherpa: { voiceId: 'vits-en#3', model: 'vits-en' },
    cartesia: { voiceId: 'cartesia-en' },
    'openai-compatible': { model: 'english', voiceId: 'jane' },
};

function chooseByHand(type: TtsProviderType, autoSwitchVoice = true) {
    stored = createDefaultTtsSettings();
    stored.activeProvider = type;
    stored.autoSwitchVoice = autoSwitchVoice;
    stored.providers[type] = { ...MANUAL[type] };
}

async function read(language: string, libraryLanguage: string) {
    const service = new TtsService();
    await service.startPlayback(SEGMENTS, language, 0, libraryLanguage);
    await vi.waitFor(() => expect(synthesized).toHaveLength(1));
    return service;
}

const settingsPushes = () =>
    sendToRenderer.mock.calls.filter((call) => call[1] === 'push:ttsSettingsChanged');

beforeEach(() => {
    synthesized.length = 0;
    resolved.length = 0;
    lookedUp.length = 0;
    sendToRenderer.mockClear();
    lookupFails = false;
});

describe.each(['edge', 'sherpa', 'openai-compatible', 'cartesia'] as const)(
    'a choice made by hand on %s',
    (type) => {
        const saved = () => stored.providers[type];

        it('survives the voice test', async () => {
            chooseByHand(type);
            await new TtsService().previewVoice('fr');
            expect(synthesized[0]).toMatchObject(MANUAL[type]);
            expect(saved()).toEqual(MANUAL[type]);
            expect(settingsPushes()).toHaveLength(0);
        });

        it('survives a reading in the library language', async () => {
            chooseByHand(type);
            await read('fr', 'fr');
            expect(resolved).toEqual([]);
            expect(synthesized[0]).toMatchObject(MANUAL[type]);
            expect(saved()).toEqual(MANUAL[type]);
            expect(settingsPushes()).toHaveLength(0);
        });

        it('follows a change of the library language, and is saved', async () => {
            chooseByHand(type);
            await new TtsService().resolveConfigForLanguage('fr');
            expect(saved()).toEqual({
                ...MANUAL[type],
                ...LANGUAGE_CHOICES[type].fr,
                voiceLanguage: 'fr',
            });
            expect(settingsPushes()).toHaveLength(1);
        });

        it('remembers the library language a fitting choice belongs to, once', async () => {
            chooseByHand(type);
            stored.providers[type] = { ...LANGUAGE_CHOICES[type].fr };
            const service = new TtsService();

            expect(await service.resolveConfigForLanguage('fr')).not.toBeNull();
            expect(saved()).toEqual({ ...LANGUAGE_CHOICES[type].fr, voiceLanguage: 'fr' });
            expect(await service.resolveConfigForLanguage('fr')).toBeNull();
            expect(settingsPushes()).toHaveLength(1);
        });

        it('does not remember a language it could not look up, so it tries again', async () => {
            chooseByHand(type);
            const service = new TtsService();
            lookupFails = true;

            await expect(service.resolveConfigForLanguage('fr')).rejects.toThrow();
            expect(saved()).toEqual(MANUAL[type]);
            expect(settingsPushes()).toHaveLength(0);

            lookupFails = false;
            await service.resolveConfigForLanguage('fr');
            expect(saved()).toMatchObject({ ...LANGUAGE_CHOICES[type].fr, voiceLanguage: 'fr' });
        });

        it('reads a document in another language with the saved choice when the lookup fails', async () => {
            chooseByHand(type);
            lookupFails = true;
            await read('en', 'fr');
            expect(synthesized[0]).toMatchObject(MANUAL[type]);
            expect(saved()).toEqual(MANUAL[type]);
        });

        it('reads a document in another language with its own choice, for that reading only', async () => {
            chooseByHand(type);
            stored.providers[type] = { ...MANUAL[type], ...LANGUAGE_CHOICES[type].fr };
            const before = structuredClone(stored);

            await read('en', 'fr');

            const forEnglish = { ...before.providers[type], ...LANGUAGE_CHOICES[type].en };
            expect(synthesized[0]).toMatchObject(forEnglish);
            expect(lookedUp[0]).toMatchObject({
                language: 'en',
                voiceId: forEnglish.voiceId,
                model: forEnglish.model ?? '',
            });
            expect(stored).toEqual(before);
            expect(settingsPushes()).toHaveLength(0);
        });

        it('changes nothing when the switch is off', async () => {
            chooseByHand(type, false);
            await read('sw', 'fr');
            expect(resolved).toEqual([]);
            expect(synthesized[0]).toMatchObject(MANUAL[type]);
            expect(saved()).toEqual(MANUAL[type]);
            expect(settingsPushes()).toHaveLength(0);
        });
    },
);

describe('a reading that does not say the library language', () => {
    it('reads with the saved choice as it is', async () => {
        chooseByHand('openai-compatible');
        const service = new TtsService();
        await service.startPlayback(SEGMENTS, 'fr');
        await vi.waitFor(() => expect(synthesized).toHaveLength(1));
        expect(resolved).toEqual([]);
        expect(synthesized[0]).toMatchObject(MANUAL['openai-compatible']);
    });
});

describe('a later reading in the library language', () => {
    it('goes back to the saved choice after a document in another language', async () => {
        chooseByHand('sherpa');
        stored.providers.sherpa = { ...LANGUAGE_CHOICES.sherpa.fr };
        const service = await read('en', 'fr');
        synthesized.length = 0;

        await service.startPlayback(SEGMENTS, 'fr', 0, 'fr');
        await vi.waitFor(() => expect(synthesized).toHaveLength(1));

        expect(synthesized[0]).toMatchObject(LANGUAGE_CHOICES.sherpa.fr);
    });
});

describe.each(['edge', 'sherpa', 'cartesia'] as const)(
    '%s with no voice for the library language',
    (type) => {
        it('clears the choice without remembering the language, so a later voice is picked', async () => {
            chooseByHand(type);
            const service = new TtsService();

            await service.resolveConfigForLanguage('sw');
            expect(stored.providers[type]).toEqual({ ...MANUAL[type], ...NO_VOICE[type] });
            expect(stored.providers[type].voiceLanguage).toBeUndefined();

            LANGUAGE_CHOICES[type].sw = LANGUAGE_CHOICES[type].fr;
            await service.resolveConfigForLanguage('sw');
            delete LANGUAGE_CHOICES[type].sw;
            expect(stored.providers[type]).toMatchObject({
                ...LANGUAGE_CHOICES[type].fr,
                voiceLanguage: 'sw',
            });
        });
    },
);
