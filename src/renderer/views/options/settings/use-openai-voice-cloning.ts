import { useEffect, useState } from 'react';
import {
    NO_VOICE_CLONING,
    type OpenAiServerTarget,
    type VoiceCloningSupport,
} from '@shared/openai-tts-server';

/**
 * Asks the server whether it clones voices; hidden until it says yes, and when it cannot say.
 * `refreshKey` asks again when the saved OpenAI key, which main reads itself, changes.
 */
export function useOpenAiVoiceCloning(
    target: OpenAiServerTarget,
    enabled = true,
    refreshKey?: string,
): VoiceCloningSupport {
    const [support, setSupport] = useState<VoiceCloningSupport>(NO_VOICE_CLONING);
    const targetKey = JSON.stringify(target);

    useEffect(() => {
        setSupport(NO_VOICE_CLONING);
        if (!enabled) return;
        let active = true;
        window.api.tts
            .getOpenAiVoiceCloning(JSON.parse(targetKey) as OpenAiServerTarget)
            .then((next) => active && setSupport(next))
            .catch(() => active && setSupport(NO_VOICE_CLONING));
        return () => {
            active = false;
        };
    }, [targetKey, enabled, refreshKey]);

    return support;
}
