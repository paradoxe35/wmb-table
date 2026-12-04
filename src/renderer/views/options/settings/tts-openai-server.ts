import type { TFunction } from 'i18next';
import type { TtsProviderSettings } from '@shared/tts.types';
import { normalizeOpenAiTtsBaseUrl, resolveOpenAiTtsConnection } from '@shared/openai-tts-server';
import { describeBaseUrlProblem } from './ai-shared';

export function openAiServerUrlError(t: TFunction, value: string): string | undefined {
    const check = normalizeOpenAiTtsBaseUrl(value);
    return check.ok ? undefined : describeBaseUrlProblem(t, check.problem);
}

export function cleanOpenAiServerUrl(value: string): string {
    const check = normalizeOpenAiTtsBaseUrl(value);
    return check.ok ? check.url : value.trim();
}

/**
 * The settings for another server, or null when it is the same one. Models and voices belong
 * to a server, so they start over at its defaults. `undefined` restores api.openai.com.
 */
export function openAiServerChange(
    cfg: TtsProviderSettings,
    rawUrl: string | undefined,
): Partial<TtsProviderSettings> | null {
    const current = resolveOpenAiTtsConnection(cfg);
    const next = resolveOpenAiTtsConnection({ baseUrl: rawUrl });
    if (current.baseUrl === next.baseUrl) return null;
    return {
        baseUrl: next.custom ? next.baseUrl : undefined,
        model: undefined,
        voiceId: undefined,
    };
}
