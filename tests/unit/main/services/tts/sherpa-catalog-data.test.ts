import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { pickSuggestedModel } from '@shared/sherpa-suggestion';
import type { TtsModelInfo } from '@shared/tts.types';
import {
    findCatalogModelByModelName,
    getAllCatalogModels,
} from '@main/services/tts/sherpa-catalog-data';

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
