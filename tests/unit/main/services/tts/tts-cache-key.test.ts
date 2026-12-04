import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { buildCacheKey, SHARED_AUDIO_PIPELINE_VERSION } from '@main/services/tts/tts-cache-key';

const INPUT = {
    provider: 'edge' as const,
    text: "L'amour du Saint-Esprit, 25 juillet.",
    language: 'fr',
    voiceId: 'fr-FR-HenriNeural',
    model: '',
    rate: 1,
};
const hashOf = (version: string) =>
    createHash('sha256').update(`${version}:${INPUT.text}`).digest('hex').substring(0, 16);

describe('buildCacheKey', () => {
    it('keeps the value cached cloud audio was stored under', () => {
        expect(SHARED_AUDIO_PIPELINE_VERSION).toBe('sherpa-language-v2');
        expect(buildCacheKey(INPUT).textHash).toBe(hashOf('sherpa-language-v2'));
    });

    it("uses a provider's own version instead of the shared one", () => {
        const key = buildCacheKey({ ...INPUT, pipelineVersion: 'sherpa-language-v2+x-1' });

        expect(key.textHash).toBe(hashOf('sherpa-language-v2+x-1'));
    });

    it('files audio without a voice under the default voice', () => {
        expect(buildCacheKey({ ...INPUT, voiceId: '' })).toEqual({
            provider: 'edge',
            model: '',
            voiceId: 'default',
            language: 'fr',
            rate: 1,
            textHash: hashOf('sherpa-language-v2'),
        });
    });
});
