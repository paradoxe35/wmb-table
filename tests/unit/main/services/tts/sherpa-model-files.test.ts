import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { isLoadableModel, resolveModelSetup } from '@main/services/tts/sherpa-model-files';

let root: string;

function folder(name: string, files: string[]): string {
    const dir = join(root, name);
    mkdirSync(dir, { recursive: true });
    for (const file of files) {
        if (file.endsWith('/')) mkdirSync(join(dir, file), { recursive: true });
        else writeFileSync(join(dir, file), '');
    }
    return dir;
}

beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'sherpa-files-'));
});

afterEach(() => {
    rmSync(root, { recursive: true, force: true });
});

describe('resolveModelSetup: Matcha and its vocoder', () => {
    it('loads as Matcha with the declared shared vocoder', () => {
        const dir = folder('matcha-icefall-en_US-ljspeech', [
            'model-steps-3.onnx',
            'tokens.txt',
            'espeak-ng-data/',
        ]);
        const vocoder = join(folder('shared', ['vocos-22khz-univ.onnx']), 'vocos-22khz-univ.onnx');

        const setup = resolveModelSetup(dir, { companions: { vocoder } });

        expect(setup?.engine).toBe('matcha');
        expect(setup?.config.offlineTtsMatchaModelConfig).toMatchObject({
            acousticModel: join(dir, 'model-steps-3.onnx'),
            vocoder,
            tokens: join(dir, 'tokens.txt'),
            dataDir: join(dir, 'espeak-ng-data'),
            lexicon: '',
        });
    });

    it('cannot load while the declared vocoder is missing, instead of passing for VITS', () => {
        const dir = folder('matcha', ['model-steps-3.onnx', 'tokens.txt']);
        const vocoder = join(root, 'shared', 'vocos-22khz-univ.onnx');

        expect(resolveModelSetup(dir, { companions: { vocoder } })).toBeNull();
        expect(isLoadableModel(dir, { companions: { vocoder } })).toBe(false);
    });

    it('uses a vocoder shipped inside the model folder when none is declared', () => {
        const dir = folder('matcha-bundled', ['model.onnx', 'hifigan_v2.onnx', 'tokens.txt']);

        const setup = resolveModelSetup(dir);

        expect(setup?.engine).toBe('matcha');
        expect(setup?.config.offlineTtsMatchaModelConfig).toMatchObject({
            acousticModel: join(dir, 'model.onnx'),
            vocoder: join(dir, 'hifigan_v2.onnx'),
        });
    });

    it('prefers the declared vocoder over one in the folder', () => {
        const dir = folder('matcha-both', ['model.onnx', 'vocos-old.onnx', 'tokens.txt']);
        const vocoder = join(folder('shared', ['vocos-22khz-univ.onnx']), 'vocos-22khz-univ.onnx');

        expect(resolveModelSetup(dir, { companions: { vocoder } })?.config).toMatchObject({
            offlineTtsMatchaModelConfig: { vocoder },
        });
    });

    it('refuses a folder holding only a vocoder', () => {
        const dir = folder('vocoder-only', ['vocos-22khz-univ.onnx', 'tokens.txt']);

        expect(resolveModelSetup(dir)).toBeNull();
    });
});

describe('resolveModelSetup: other engines', () => {
    it('loads a Piper folder as VITS with its espeak data', () => {
        const dir = folder('vits-piper-fr_FR-siwis-medium', [
            'fr_FR-siwis-medium.onnx',
            'fr_FR-siwis-medium.onnx.json',
            'tokens.txt',
            'espeak-ng-data/',
        ]);

        const setup = resolveModelSetup(dir, { engine: 'piper' });

        expect(setup?.engine).toBe('vits');
        expect(setup?.config.offlineTtsVitsModelConfig).toMatchObject({
            model: join(dir, 'fr_FR-siwis-medium.onnx'),
            dataDir: join(dir, 'espeak-ng-data'),
            lexicon: '',
        });
    });

    it('passes a lexicon to VITS when the folder has one', () => {
        const dir = folder('vits-zh', ['model.onnx', 'tokens.txt', 'lexicon.txt']);

        expect(resolveModelSetup(dir)?.config.offlineTtsVitsModelConfig).toMatchObject({
            lexicon: join(dir, 'lexicon.txt'),
            dataDir: '',
        });
    });

    it('loads voices.bin as Kokoro, with its language and every lexicon in order', () => {
        const dir = folder('kokoro', [
            'model.onnx',
            'voices.bin',
            'tokens.txt',
            'lexicon-zh.txt',
            'lexicon-us-en.txt',
        ]);

        const setup = resolveModelSetup(dir, { engine: 'kokoro', language: 'en' });

        expect(setup?.engine).toBe('kokoro');
        expect(setup?.config.offlineTtsKokoroModelConfig).toMatchObject({
            lang: 'en',
            lexicon: `${join(dir, 'lexicon-us-en.txt')},${join(dir, 'lexicon-zh.txt')}`,
        });
    });

    it('loads the same files as Kitten when the catalog says so', () => {
        const dir = folder('kitten', ['model.onnx', 'voices.bin', 'tokens.txt']);

        expect(resolveModelSetup(dir, { engine: 'kitten' })?.engine).toBe('kitten');
    });

    it('hands the language to Kokoro only', () => {
        const dir = folder('voices', ['model.onnx', 'voices.bin', 'tokens.txt']);

        expect(
            resolveModelSetup(dir, { engine: 'other', language: 'en' })?.config
                .offlineTtsKokoroModelConfig.lang,
        ).toBe('');
    });

    it('recognises supertonic by its four models and has no need for tokens', () => {
        const dir = folder('supertonic', [
            'tts.json',
            'unicode_indexer.bin',
            'voice.bin',
            'duration_predictor.onnx',
            'text_encoder.onnx',
            'vector_estimator.onnx',
            'vocoder.onnx',
        ]);

        const setup = resolveModelSetup(dir);

        expect(setup?.engine).toBe('supertonic');
        expect(setup?.config.offlineTtsSupertonicModelConfig).toMatchObject({
            vocoder: join(dir, 'vocoder.onnx'),
            textEncoder: join(dir, 'text_encoder.onnx'),
        });
    });

    it('refuses a supertonic folder missing one of its parts', () => {
        const dir = folder('supertonic-partial', [
            'tts.json',
            'unicode_indexer.bin',
            'voice.bin',
            'duration_predictor.onnx',
            'text_encoder.onnx',
            'vocoder.onnx',
        ]);

        expect(resolveModelSetup(dir)).toBeNull();
    });

    it('refuses a folder without tokens, without a model, or that does not exist', () => {
        expect(resolveModelSetup(folder('no-tokens', ['model.onnx']))).toBeNull();
        expect(resolveModelSetup(folder('no-model', ['tokens.txt']))).toBeNull();
        expect(resolveModelSetup(join(root, 'absent'))).toBeNull();
    });
});
