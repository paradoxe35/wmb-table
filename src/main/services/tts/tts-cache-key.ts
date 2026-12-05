import { createHash } from 'node:crypto';
import type { TtsCacheKey, TtsProviderType } from '@shared/tts.types';

/**
 * Cache version of the providers without an `audioPipelineVersion` of their own. Its value
 * predates the split and is kept so their cached audio stays valid; bump it when audio
 * processing shared by those providers changes.
 */
export const SHARED_AUDIO_PIPELINE_VERSION = 'sherpa-language-v2';

export interface CacheKeyInput {
    provider: TtsProviderType;
    /** The provider's own `audioPipelineVersion()`, when it has one. */
    pipelineVersion?: string;
    text: string;
    language: string;
    voiceId: string;
    model: string;
    rate: number;
}

export function buildCacheKey(input: CacheKeyInput): TtsCacheKey {
    const pipeline = input.pipelineVersion ?? SHARED_AUDIO_PIPELINE_VERSION;
    const textHash = createHash('sha256')
        .update(`${pipeline}:${input.text}`)
        .digest('hex')
        .substring(0, 16);

    return {
        provider: input.provider,
        model: input.model,
        voiceId: input.voiceId || 'default',
        language: input.language,
        rate: input.rate,
        textHash,
    };
}
