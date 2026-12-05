import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { pickSuggestedModel } from '@shared/sherpa-suggestion';
import type { TtsModelInfo } from '@shared/tts.types';
import {
    findCatalogModelByModelName,
    getAllCatalogModels,
} from '@main/services/tts/sherpa-catalog-data';
import { normalizeLangCodes } from '@main/services/tts/sherpa-catalog';

const RESOURCES = resolve(import.meta.dirname, '../../../../../resources/tts');

vi.mock('@main/lib/app-paths', () => ({ getTtsResourceDir: () => RESOURCES }));
vi.mock('@main/services/tts/sherpa-catalog-remote', () => ({
    getRemoteCatalogEntries: () => [],
}));

function offeredPiper(): TtsModelInfo[] {
    return getAllCatalogModels()
        .filter((entry) => entry.engine === 'piper')
        .map((entry) => ({ ...entry, voiceName: entry.name, installed: false }));
}

describe('the offered Sherpa catalog', () => {
    it('no longer offers the French voices that drop nasal vowels', () => {
        const offered = new Set(getAllCatalogModels().map((entry) => entry.modelName));

        expect(offered.has('vits-piper-fr_FR-siwis-low')).toBe(false);
        expect(offered.has('vits-piper-fr_FR-siwis-low-int8')).toBe(false);
        expect(offered.has('vits-piper-fr_FR-gilles-low')).toBe(false);
        expect(offered.has('vits-piper-fr_FR-siwis-medium')).toBe(true);
        expect(offered.has('vits-piper-fr_FR-siwis-medium-int8')).toBe(true);
    });

    it('still names a hidden voice a reader already installed', () => {
        expect(findCatalogModelByModelName('vits-piper-fr_FR-siwis-low-int8')?.name).toBe('siwis');
    });

    it('suggests a French Piper voice that reads nasals, not the lighter gilles-low', () => {
        expect(pickSuggestedModel(offeredPiper(), 'fr')?.modelName).toBe(
            'vits-piper-fr_FR-miro-high',
        );
    });
});

describe('the weak voices of the offered Sherpa catalog', () => {
    const offered = () => getAllCatalogModels();
    const offeredNames = () => new Set(offered().map((entry) => entry.modelName));
    const forLanguage = (code: string) =>
        offered().filter((entry) => normalizeLangCodes(entry.langCode).includes(code));

    it('no longer offers the weak voices of languages that have better ones', () => {
        const names = offeredNames();

        for (const hidden of [
            'vits-ljs',
            'vits-vctk',
            'vits-melo-tts-en',
            'vits-coqui-fr-css10',
            'vits-coqui-de-css10',
            'vits-coqui-es-css10',
            'vits-coqui-fi-css10',
            'vits-coqui-nl-css10',
        ]) {
            expect(names.has(hidden), hidden).toBe(false);
        }
    });

    it('offers MMS after the other voices of languages that have better ones', () => {
        for (const code of ['fr', 'en', 'es', 'pt', 'de', 'sw', 'bn', 'gu']) {
            const engines = forLanguage(code).map((entry) => entry.engine);
            const firstMms = engines.indexOf('mms');

            expect(firstMms, code).toBeGreaterThan(0);
            expect(
                engines.slice(firstMms).every((engine) => engine === 'mms'),
                code,
            ).toBe(true);
        }
        for (const name of [
            'vits-mms-fra',
            'mms-fra',
            'mms-eng',
            'mms-swh',
            'mms-ben',
            'mms-guj',
        ]) {
            expect(offeredNames().has(name), name).toBe(true);
        }
    });

    it('keeps MMS for the languages it alone reads', () => {
        expect(forLanguage('th').map((entry) => entry.engine)).toEqual(['mms', 'mms']);
        expect(offeredNames().has('mms-abi')).toBe(true);
    });

    it('still names a hidden voice a reader already installed', () => {
        expect(findCatalogModelByModelName('vits-coqui-fr-css10')?.engine).toBe('coqui');
    });

    it('lists the john voice after every other English voice, then MMS', () => {
        const english = forLanguage('en').map((entry) => entry.modelName);

        expect(english.slice(-4)).toEqual([
            'vits-piper-en_US-john-medium',
            'vits-piper-en_US-john-medium-int8',
            'vits-mms-eng',
            'mms-eng',
        ]);
    });
});
