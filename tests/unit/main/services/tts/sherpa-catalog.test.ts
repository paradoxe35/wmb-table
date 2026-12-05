import { describe, it, expect } from 'vitest';
import {
    isPlayableEntry,
    resolveEngineLanguage,
    withLastResortVoicesLast,
    withoutWeakVoicesWhereBetterExist,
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

describe('withoutWeakVoicesWhereBetterExist', () => {
    const voice = (engine: string, modelName: string, langCode: string[]) =>
        entry({ engine, modelName, name: modelName, langCode });
    const names = (entries: SherpaCatalogEntry[]) => entries.map((e) => e.modelName);

    const MMS_FRENCH = voice('mms', 'mms-fra', ['fra']);
    const SHERPA_MMS_FRENCH = voice('mms', 'vits-mms-fra', ['fr']);
    const MMS_LINGALA = voice('mms', 'mms-lin', ['lin']);
    const PIPER_FRENCH = voice('piper', 'vits-piper-fr_FR-siwis-medium', ['fr-FR']);

    it('keeps MMS where its language has another voice, whatever code spells it', () => {
        const voices = [MMS_FRENCH, SHERPA_MMS_FRENCH, PIPER_FRENCH];

        expect(withoutWeakVoicesWhereBetterExist(voices)).toEqual(voices);
    });

    it('keeps MMS where it is the only voice of its language', () => {
        const voices = [MMS_LINGALA, PIPER_FRENCH];

        expect(withoutWeakVoicesWhereBetterExist(voices)).toEqual(voices);
    });

    it('counts a multilingual voice as another voice for each of its languages', () => {
        const css10 = voice('coqui', 'vits-coqui-fr-css10', ['fr']);
        const supertonic = entry({ langCode: ['en', 'fr'] });

        expect(names(withoutWeakVoicesWhereBetterExist([css10, supertonic]))).toEqual([
            supertonic.modelName,
        ]);
    });

    it('hides the superseded English voices and their builds next to a better one', () => {
        const kokoro = voice('kokoro', 'kokoro-en-v0_19', ['en']);
        const weak = [
            voice('ljs', 'vits-ljs', ['en']),
            voice('vctk', 'vits-vctk', ['en']),
            voice('melo', 'vits-melo-tts-en', ['en']),
            voice('melo', 'vits-melo-tts-en-int8', ['en']),
        ];

        expect(names(withoutWeakVoicesWhereBetterExist([...weak, kokoro]))).toEqual([
            kokoro.modelName,
        ]);
    });

    it('hides the raw-character CSS10 voices, not the other Coqui ones', () => {
        const css10 = ['fr', 'de', 'es', 'fi', 'nl'].map((code) =>
            voice('coqui', `vits-coqui-${code}-css10`, [code]),
        );
        const others = [
            voice('coqui', 'vits-coqui-pl-mai_female', ['pl']),
            entry({ langCode: ['fr', 'de', 'es', 'fi', 'nl', 'pl'] }),
        ];

        expect(names(withoutWeakVoicesWhereBetterExist([...css10, ...others]))).toEqual(
            names(others),
        );
    });

    it('keeps a weak voice that is the only one of its language', () => {
        const css10 = voice('coqui', 'vits-coqui-fi-css10', ['fi']);
        const vctk = voice('vctk', 'vits-vctk', ['en']);

        expect(names(withoutWeakVoicesWhereBetterExist([css10, vctk, PIPER_FRENCH]))).toEqual([
            css10.modelName,
            vctk.modelName,
            PIPER_FRENCH.modelName,
        ]);
    });

    it('keeps the multilingual Melo voice, which reads Chinese', () => {
        const melo = voice('melo', 'vits-melo-tts-zh_en', ['zh', 'en']);

        expect(names(withoutWeakVoicesWhereBetterExist([melo, entry({})]))).toEqual([
            melo.modelName,
            entry({}).modelName,
        ]);
    });
});

describe('withLastResortVoicesLast', () => {
    const piper = (modelName: string) => entry({ engine: 'piper', modelName, langCode: ['en-US'] });

    it('moves the john voice and its builds after the other voices, keeping their order', () => {
        const john = piper('vits-piper-en_US-john-medium');
        const johnInt8 = piper('vits-piper-en_US-john-medium-int8');
        const amy = piper('vits-piper-en_US-amy-low');
        const ryan = piper('vits-piper-en_US-ryan-high');

        expect(withLastResortVoicesLast([john, amy, johnInt8, ryan])).toEqual([
            amy,
            ryan,
            john,
            johnInt8,
        ]);
    });

    it('moves every MMS voice after the other voices of its language, keeping their order', () => {
        const mmsEnglish = entry({ engine: 'mms', modelName: 'mms-eng', langCode: ['eng'] });
        const sherpaMmsEnglish = entry({
            engine: 'mms',
            modelName: 'vits-mms-eng',
            langCode: ['en'],
        });
        const amy = piper('vits-piper-en_US-amy-low');
        const ryan = piper('vits-piper-en_US-ryan-high');

        expect(withLastResortVoicesLast([mmsEnglish, amy, sherpaMmsEnglish, ryan])).toEqual([
            amy,
            ryan,
            mmsEnglish,
            sherpaMmsEnglish,
        ]);
    });

    it('moves MMS after the john voice', () => {
        const mms = entry({ engine: 'mms', modelName: 'mms-eng', langCode: ['eng'] });
        const john = piper('vits-piper-en_US-john-medium');
        const amy = piper('vits-piper-en_US-amy-low');

        expect(withLastResortVoicesLast([mms, john, amy])).toEqual([amy, john, mms]);
    });

    it('leaves a list without them untouched', () => {
        const voices = [piper('vits-piper-en_US-amy-low'), piper('vits-piper-en_US-johnny-low')];

        expect(withLastResortVoicesLast(voices)).toEqual(voices);
    });
});
