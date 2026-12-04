import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
    findModelDependencies,
    lacksDeclaredDependencies,
    missingDependencyMb,
    orphanedDependencies,
} from '@main/services/tts/sherpa-catalog-dependencies';
import type { SherpaCatalogEntry } from '@main/services/tts/sherpa-catalog';

const BUNDLED: SherpaCatalogEntry[] = JSON.parse(
    readFileSync(
        resolve(import.meta.dirname, '../../../../../resources/tts/sherpa-catalog.json'),
        'utf-8',
    ),
);

const fileNames = (modelName: string) => findModelDependencies(modelName).map((d) => d.fileName);

describe('findModelDependencies', () => {
    it('gives every Matcha model in the bundled catalog a vocoder, since none ships one', () => {
        const matcha = BUNDLED.filter((entry) => entry.modelName.startsWith('matcha-'));

        expect(matcha.length).toBeGreaterThan(0);
        for (const entry of matcha) {
            expect(findModelDependencies(entry.modelName).map((d) => d.role)).toEqual(['vocoder']);
        }
    });

    it('pairs each Matcha model with the vocoder of its sample rate', () => {
        expect(fileNames('matcha-icefall-en_US-ljspeech')).toEqual(['vocos-22khz-univ.onnx']);
        expect(fileNames('matcha-icefall-zh-baker')).toEqual(['vocos-22khz-univ.onnx']);
        expect(fileNames('matcha-tts-fa_en-khadijah')).toEqual(['vocos-22khz-univ.onnx']);
        expect(fileNames('matcha-icefall-zh-en')).toEqual(['vocos-16khz-univ.onnx']);
    });

    it('shares one vocoder between the models that use it', () => {
        expect(findModelDependencies('matcha-tts-fa_en-musa')[0]).toBe(
            findModelDependencies('matcha-icefall-en_US-ljspeech')[0],
        );
    });

    it('declares nothing for models whose archive is complete', () => {
        for (const name of [
            'matcha-icefall-unknown',
            'matcha-icefall-en_US-ljspeech.partial',
            'vits-piper-fr_FR-siwis-medium',
            'vits-icefall-en_US-ljspeech-low',
            'kokoro-multi-lang-v1_0',
            'sherpa-onnx-supertonic-3-tts-int8-2026-05-11',
            'mms-fra',
            '',
        ]) {
            expect(findModelDependencies(name)).toEqual([]);
        }
    });

    it('describes each file well enough to download and check it', () => {
        for (const dep of findModelDependencies('matcha-icefall-en_US-ljspeech')) {
            expect(dep.url).toMatch(/^https:\/\/.+\/vocoder-models\/vocos-22khz-univ\.onnx$/);
            expect(dep.sizeBytes).toBeGreaterThan(0);
            expect(dep.sha256).toMatch(/^[0-9a-f]{64}$/);
        }
    });
});

describe('lacksDeclaredDependencies', () => {
    it('flags a Matcha model nobody has paired with a vocoder yet', () => {
        expect(lacksDeclaredDependencies('matcha-icefall-de_DE-thorsten')).toBe(true);
        expect(lacksDeclaredDependencies('matcha-tts-en-new')).toBe(true);
    });

    it('accepts every Matcha model with a declared vocoder', () => {
        for (const entry of BUNDLED.filter((e) => e.modelName.startsWith('matcha-'))) {
            expect(lacksDeclaredDependencies(entry.modelName), entry.modelName).toBe(false);
        }
    });

    it('leaves other families alone', () => {
        expect(lacksDeclaredDependencies('vits-piper-fr_FR-siwis-medium')).toBe(false);
        expect(lacksDeclaredDependencies('kokoro-multi-lang-v1_0')).toBe(false);
    });
});

describe('missingDependencyMb', () => {
    it('counts the vocoder while it is missing', () => {
        expect(missingDependencyMb('matcha-icefall-en_US-ljspeech', new Set())).toBeCloseTo(
            51.39,
            1,
        );
    });

    it('counts nothing once the vocoder is on disk', () => {
        const present = new Set(['vocos-22khz-univ.onnx']);

        expect(missingDependencyMb('matcha-icefall-en_US-ljspeech', present)).toBe(0);
        expect(missingDependencyMb('matcha-icefall-zh-en', present)).toBeCloseTo(51.39, 1);
    });

    it('counts nothing for a self-contained model', () => {
        expect(missingDependencyMb('vits-piper-fr_FR-siwis-medium', new Set())).toBe(0);
    });
});

describe('orphanedDependencies', () => {
    it('frees the vocoder with the last model that used it', () => {
        expect(
            orphanedDependencies('matcha-icefall-en_US-ljspeech', ['vits-piper-fr_FR-tom-medium']),
        ).toEqual(findModelDependencies('matcha-icefall-en_US-ljspeech'));
    });

    it('keeps the vocoder while another installed model still needs it', () => {
        expect(
            orphanedDependencies('matcha-icefall-en_US-ljspeech', ['matcha-tts-fa_en-musa']),
        ).toEqual([]);
    });

    it('frees a vocoder another installed model has no use for', () => {
        expect(
            orphanedDependencies('matcha-icefall-zh-en', ['matcha-icefall-en_US-ljspeech']),
        ).toEqual(findModelDependencies('matcha-icefall-zh-en'));
    });

    it('keeps the vocoder for another Matcha folder, even one still waiting for its repair', () => {
        expect(
            orphanedDependencies('matcha-icefall-en_US-ljspeech', [
                'matcha-icefall-zh-baker',
                'matcha-icefall-zh-baker.partial',
            ]),
        ).toEqual([]);
    });

    it('frees nothing for a model without dependencies', () => {
        expect(orphanedDependencies('vits-piper-fr_FR-tom-medium', [])).toEqual([]);
    });
});
