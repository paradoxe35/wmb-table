import { useEffect, useState } from 'react';
import { NO_VOICE_CLONING, type VoiceCloningSupport } from '@shared/openai-tts-server';

/** Asks the server whether it clones voices; hidden until it says yes, and when it cannot say. */
export function useOpenAiVoiceCloning(
    baseUrl: string,
    apiKey: string | undefined,
    enabled = true,
): VoiceCloningSupport {
    const [support, setSupport] = useState<VoiceCloningSupport>(NO_VOICE_CLONING);

    useEffect(() => {
        setSupport(NO_VOICE_CLONING);
        if (!enabled) return;
        let active = true;
        window.api.tts
            .getOpenAiVoiceCloning(baseUrl, apiKey)
            .then((next) => active && setSupport(next))
            .catch(() => active && setSupport(NO_VOICE_CLONING));
        return () => {
            active = false;
        };
    }, [baseUrl, apiKey, enabled]);

    return support;
}
