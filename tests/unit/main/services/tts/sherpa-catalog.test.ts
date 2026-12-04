import { describe, it, expect } from 'vitest';
import {
    isPlayableEntry,
    resolveEngineLanguage,
    type SherpaCatalogEntry,
} from '@main/services/tts/sherpa-catalog';

function entry(partial: Partial<SherpaCatalogEntry>): SherpaCatalogEntry {
    return {
        engine: 'supertonic',
        name: 'supertonic-3',
        langCode: ['en', 'fr', 'es', 'pt', 'de'],
        filesizeMb: 122,
        url: 'https://example.invalid/model.tar.bz2',
        modelName: 'sherpa-onnx-supertonic-3',
        ...partial,
    };
}

describe('resolveEngineLanguage', () => {
    it('returns the language when the model carries it', () => {
        expect(resolveEngineLanguage(entry({}), 'fr')).toBe('fr');
    });

    it('folds a regional code down to the language', () => {
        expect(resolveEngineLanguage(entry({}), 'fr-CA')).toBe('fr');
    });

    it('returns nothing for a language the model does not carry', () => {
        expect(resolveEngineLanguage(entry({}), 'sw')).toBeUndefined();
    });

    it('distinguishes the narrower supertonic build', () => {
        const older = entry({ langCode: ['en', 'ko', 'es', 'pt', 'fr'] });

        expect(resolveEngineLanguage(older, 'fr')).toBe('fr');
        expect(resolveEngineLanguage(older, 'de')).toBeUndefined();
    });

    it('resolves for multilingual kokoro too', () => {
        const kokoro = entry({ engine: 'kokoro', langCode: ['en', 'zh'] });

        expect(resolveEngineLanguage(kokoro, 'zh')).toBe('zh');
        expect(resolveEngineLanguage(kokoro, 'fr')).toBeUndefined();
    });

    it('resolves for single-language engines, which ignore the value', () => {
        for (const engine of ['piper', 'vits', 'mms', 'matcha', 'kitten', 'coqui']) {
            const single = entry({ engine, langCode: ['fr'] });

            expect(resolveEngineLanguage(single, 'fr')).toBe('fr');
            expect(resolveEngineLanguage(single, 'de')).toBeUndefined();
        }
    });

    it('returns nothing when the model or language is unknown', () => {
        expect(resolveEngineLanguage(undefined, 'fr')).toBeUndefined();
        expect(resolveEngineLanguage(entry({}), undefined)).toBeUndefined();
        expect(resolveEngineLanguage(entry({}), '')).toBeUndefined();
    });
});

describe('isPlayableEntry', () => {
    const piper = (modelName: string) => entry({ engine: 'piper', modelName });

    it('hides piper voices whose phoneme table drops sounds of their language, in every build', () => {
        for (const name of [
            'vits-piper-fr_FR-siwis-low',
            'vits-piper-fr_FR-siwis-low-int8',
            'vits-piper-fr_FR-siwis-low-fp16',
            'vits-piper-fr_FR-gilles-low-int8',
            'vits-piper-pt_BR-edresson-low',
            'vits-piper-ne_NP-google-x_low-int8',
            'vits-piper-vi_VN-25hours_single-low',
            'vits-piper-vi_VN-vivos-x_low-fp16',
        ]) {
            expect(isPlayableEntry(piper(name)), name).toBe(false);
        }
    });

    it('keeps the newer voices of the same speakers and languages', () => {
        for (const name of [
            'vits-piper-fr_FR-siwis-medium',
            'vits-piper-fr_FR-siwis-medium-int8',
            'vits-piper-fr_FR-tom-medium',
            'vits-piper-pt_BR-faber-medium',
            'vits-piper-ne_NP-google-medium',
            'vits-piper-vi_VN-vais1000-medium',
        ]) {
            expect(isPlayableEntry(piper(name)), name).toBe(true);
        }
    });

    it('hides the Mimic3 Nepali voice, which drops the nasal tilde, but keeps the Vietnamese one', () => {
        expect(
            isPlayableEntry(
                entry({ engine: 'mimic3', modelName: 'vits-mimic3-ne_NP-ne-google_low' }),
            ),
        ).toBe(false);
        expect(
            isPlayableEntry(
                entry({ engine: 'mimic3', modelName: 'vits-mimic3-vi_VN-vais1000_low' }),
            ),
        ).toBe(true);
    });

    it('hides a Matcha model until its vocoder is declared', () => {
        expect(
            isPlayableEntry(entry({ engine: 'icefall', modelName: 'matcha-icefall-de_DE-new' })),
        ).toBe(false);
        expect(
            isPlayableEntry(
                entry({ engine: 'icefall', modelName: 'matcha-icefall-en_US-ljspeech' }),
            ),
        ).toBe(true);
    });

    it('matches whole names, not any voice that starts the same way', () => {
        expect(isPlayableEntry(piper('vits-piper-fr_FR-siwis-lowland'))).toBe(true);
    });

    it('still hides the engines that need a recording to speak', () => {
        expect(isPlayableEntry(entry({ engine: 'zipvoice' }))).toBe(false);
        expect(isPlayableEntry(entry({ engine: 'pocket' }))).toBe(false);
    });
});
