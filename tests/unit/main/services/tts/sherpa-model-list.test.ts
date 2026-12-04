import { describe, expect, it } from 'vitest';
import type { SherpaCatalogEntry } from '@main/services/tts/sherpa-catalog';
import { listSherpaModels, type SherpaDiskState } from '@main/services/tts/sherpa-model-list';

const VOCODER_MB = 51.39;

function entry(modelName: string, filesizeMb: number): SherpaCatalogEntry {
    return {
        engine: modelName.startsWith('matcha') ? 'icefall' : 'piper',
        name: modelName.split('-').at(-1)!,
        langCode: ['fr-FR'],
        filesizeMb,
        url: `https://example.invalid/${modelName}.tar.bz2`,
        modelName,
    };
}

const MATCHA = entry('matcha-icefall-en_US-ljspeech', 73.19);
const MEDIUM = entry('vits-piper-fr_FR-siwis-medium', 64.09);
const RETIRED = entry('vits-piper-fr_FR-siwis-low-int8', 12.7);
const RETIRED_FP16 = entry('vits-piper-fr_FR-tom-medium-fp16', 34.25);
const ALL = [MATCHA, MEDIUM, RETIRED, RETIRED_FP16];

function disk(partial: Partial<SherpaDiskState> = {}): SherpaDiskState {
    return { installed: new Set(), unpacked: new Set(), sharedFiles: new Set(), ...partial };
}

function list(state: SherpaDiskState) {
    const find = (name: string) => ALL.find((e) => e.modelName === name);
    return listSherpaModels([MATCHA, MEDIUM], find, state);
}

const byName = (state: SherpaDiskState, name: string) =>
    list(state).find((m) => m.modelName === name);

describe('listSherpaModels: installed voices the catalog no longer offers', () => {
    it('lists them as installed, by their name, marked not recommended', () => {
        const state = disk({ installed: new Set([RETIRED.modelName, RETIRED_FP16.modelName]) });

        expect(byName(state, RETIRED.modelName)).toMatchObject({
            installed: true,
            voiceName: 'int8',
            notRecommended: true,
            filesizeMb: 12.7,
        });
        expect(byName(state, RETIRED_FP16.modelName)?.notRecommended).toBe(true);
    });

    it('leaves out the ones not installed', () => {
        expect(byName(disk(), RETIRED.modelName)).toBeUndefined();
    });

    it('does not mark offered voices', () => {
        const state = disk({ installed: new Set([MEDIUM.modelName]) });

        expect(byName(state, MEDIUM.modelName)).not.toHaveProperty('notRecommended');
    });

    it('skips installed folders the catalog has never heard of', () => {
        expect(list(disk({ installed: new Set(['my-own-model']) }))).toHaveLength(2);
    });
});

describe('listSherpaModels: sizes are what is left to download', () => {
    it('adds the vocoder to a fresh Matcha download', () => {
        expect(byName(disk(), MATCHA.modelName)?.filesizeMb).toBeCloseTo(73.19 + VOCODER_MB, 1);
    });

    it('counts no vocoder another model already brought', () => {
        const state = disk({ sharedFiles: new Set(['vocos-22khz-univ.onnx']) });

        expect(byName(state, MATCHA.modelName)?.filesizeMb).toBeCloseTo(73.19, 2);
    });

    it('shows only the vocoder for a repair', () => {
        const state = disk({ unpacked: new Set([MATCHA.modelName]) });

        expect(byName(state, MATCHA.modelName)?.filesizeMb).toBeCloseTo(VOCODER_MB, 1);
    });

    it('shows an installed model at the weight of its own files', () => {
        const state = disk({
            installed: new Set([MATCHA.modelName]),
            unpacked: new Set([MATCHA.modelName]),
            sharedFiles: new Set(['vocos-22khz-univ.onnx']),
        });

        expect(byName(state, MATCHA.modelName)?.filesizeMb).toBe(73.19);
    });
});
