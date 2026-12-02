import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readFile, unlink } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import log from 'electron-log';
import pLimitModule from 'p-limit';
import { resolveDefaultExport } from '@main/lib/module-interop';
import { SimpleCache } from '@main/lib/simple-cache';
import type { TtsProvider } from './provider';
import type {
    TtsProviderType,
    TtsProviderInfo,
    TtsProviderSettings,
    TtsSynthesizeRequest,
    TtsSynthesizeResult,
    TtsCompatibilityResult,
    TtsVoice,
} from '@shared/tts.types';
import { voiceLanguageCode } from '@shared/tts.types';
import { defaultEdgeVoice, edgeVoiceLocale, effectiveEdgeVoice } from '@shared/edge-voice';
import {
    HttpStatusError,
    RetryableError,
    fetchWithRetry,
    isRetryableStatus,
    retryNetworkCall,
} from '@main/lib/network-retry';
import { trimMp3Silence } from './silence';
import { createEdgeTts } from './edge-endpoint';

// ── Voice listing ──

interface EdgeVoiceEntry {
    ShortName: string;
    Gender: string;
    Locale: string;
    FriendlyName?: string;
}

const VOICES_URL =
    'https://speech.platform.bing.com/consumer/speech/synthesize/readaloud/voices/list?trustedclienttoken=6A5AA1D4EAFF4E9FB37E23D68491D6F4';

const voiceCache = new SimpleCache<EdgeVoiceEntry[]>('edge-tts-voices', 24 * 60 * 60 * 1000);

function edgeVoiceToTtsVoice(v: EdgeVoiceEntry): TtsVoice {
    const langCode = v.Locale.split('-')[0].toLowerCase();
    return {
        id: v.ShortName,
        name: v.FriendlyName ?? v.ShortName.replace(/Neural$/, ''),
        languageCodes: [langCode],
        gender: v.Gender.toLowerCase() === 'female' ? 'female' : 'male',
    };
}

// ── Rate conversion ──

function rateToEdgeFormat(rate: number): string {
    const pct = Math.round((rate - 1) * 100);
    return pct >= 0 ? `+${pct}%` : `${pct}%`;
}

// ── Temp file helper ──

function tempMp3Path(): string {
    return join(tmpdir(), `edge-tts-${randomBytes(8).toString('hex')}.mp3`);
}

// ── Refusals ──

/** Edge refuses bursts of connections, so requests go out a few at a time. */
const MAX_PARALLEL_REQUESTS = 2;
const pLimit = resolveDefaultExport(pLimitModule);
const requestLimit = pLimit(MAX_PARALLEL_REQUESTS);

export const EDGE_BUSY_MESSAGE =
    'Le service de voix Edge est momentanément surchargé. Réessayez dans un instant.';

/** Edge also answers a burst with 409, not only 429. */
const isTemporaryRefusal = (status: number) => status === 409 || isRetryableStatus(status);

/**
 * `ws` reports a refused connection only as text ("Unexpected server response: 429"), and
 * node-edge-tts a dropped one as a plain error, so neither would be retried as they are.
 */
export function toEdgeError(error: unknown): unknown {
    const message = error instanceof Error ? error.message : '';
    const refused = /Unexpected server response: (\d{3})/.exec(message);
    if (refused) {
        const status = Number(refused[1]);
        return isTemporaryRefusal(status)
            ? new RetryableError(message)
            : new HttpStatusError(status, message);
    }
    if (
        /^(Timed out (while connecting to|waiting for) Edge TTS|WebSocket closed before)/.test(
            message,
        )
    ) {
        return new RetryableError(message);
    }
    return error;
}

/** Still refused after the retries: say so plainly, and stay retryable for the prefetch. */
function toFinalError(error: unknown): unknown {
    const message = error instanceof Error ? error.message : '';
    const refused = /Unexpected server response: (\d{3})/.exec(message);
    if (refused && isTemporaryRefusal(Number(refused[1]))) {
        return Object.assign(new RetryableError(EDGE_BUSY_MESSAGE), { cause: error });
    }
    return error;
}

// ── Provider ──

export class EdgeProvider implements TtsProvider {
    readonly type: TtsProviderType = 'edge';
    readonly trimSilence = trimMp3Silence;
    private voiceId?: string;

    private async fetchVoices(): Promise<EdgeVoiceEntry[]> {
        return voiceCache.getOrFetch(async () => {
            const res = await fetchWithRetry(VOICES_URL, {}, { label: 'Edge TTS voice list' });
            if (!res.ok) throw new Error(`Edge TTS voice list failed: ${res.status}`);
            return (await res.json()) as EdgeVoiceEntry[];
        });
    }

    async getInfo(): Promise<TtsProviderInfo> {
        const allVoices = await this.fetchVoices();
        const voices = allVoices.map(edgeVoiceToTtsVoice);

        const langSet = new Set<string>();
        for (const v of voices) {
            for (const lc of v.languageCodes) langSet.add(lc);
        }

        return {
            type: 'edge',
            locality: 'remote',
            displayName: 'Edge TTS (Microsoft)',
            supportedLanguages: [...langSet].sort(),
            supportsVoiceCloning: false,
            supportsStreaming: false,
            voices,
            defaultModel: null,
            availableModels: [],
            requiresApiKey: false,
            requiresModelDownload: false,
        };
    }

    async checkCompatibility(langCode: string): Promise<TtsCompatibilityResult> {
        const code = voiceLanguageCode(langCode);
        const voices = await this.fetchVoices();
        const hasMatch = voices.some((v) => v.Locale.split('-')[0].toLowerCase() === code);
        if (!hasMatch) {
            return { supported: false, reason: 'unsupported_language' };
        }
        return { supported: true };
    }

    private async listedVoices(): Promise<TtsVoice[]> {
        return (await this.fetchVoices()).map(edgeVoiceToTtsVoice);
    }

    /** Without the voice list, a chosen voice is used as it is. */
    async effectiveVoiceId(
        voiceId: string | undefined,
        language: string,
    ): Promise<string | undefined> {
        let voices: TtsVoice[];
        try {
            voices = await this.listedVoices();
        } catch (error) {
            if (voiceId) return voiceId;
            throw error;
        }
        return effectiveEdgeVoice(voices, voiceId, language);
    }

    async synthesize(request: TtsSynthesizeRequest): Promise<TtsSynthesizeResult> {
        const voice = await this.effectiveVoiceId(
            request.voiceId || this.voiceId,
            request.language,
        );
        if (!voice) throw new Error(`Edge TTS has no voice for ${request.language}`);
        const rate = rateToEdgeFormat(request.rate ?? 1);
        const locale = edgeVoiceLocale(voice);

        const tts = createEdgeTts({
            voice,
            lang: locale,
            rate,
            timeout: 30000,
        });

        const tmpPath = tempMp3Path();
        try {
            await retryNetworkCall(
                () =>
                    requestLimit(() =>
                        tts.ttsPromise(request.text, tmpPath).catch((error: unknown) => {
                            throw toEdgeError(error);
                        }),
                    ),
                {
                    label: 'Edge TTS synthesis',
                    retries: 3,
                    minTimeoutMs: 1_000,
                    maxTimeoutMs: 8_000,
                },
            ).catch((error: unknown) => {
                throw toFinalError(error);
            });
            const audioBuffer = await readFile(tmpPath);

            if (audioBuffer.length === 0) {
                throw new Error('Edge TTS returned no audio data');
            }

            return {
                audioBase64: audioBuffer.toString('base64'),
                mimeType: 'audio/mp3',
            };
        } finally {
            unlink(tmpPath).catch(() => {});
        }
    }

    async previewVoice(request: TtsSynthesizeRequest): Promise<TtsSynthesizeResult> {
        return this.synthesize(request);
    }

    async resolveConfigForLanguage(
        langCode: string,
        cfg?: TtsProviderSettings,
    ): Promise<Partial<TtsProviderSettings> | null> {
        const code = voiceLanguageCode(langCode);
        const current = cfg?.voiceId;
        if (current && current.split('-')[0].toLowerCase() === code) {
            const effective = await this.effectiveVoiceId(current, code);
            return effective === current ? null : { voiceId: effective ?? '' };
        }
        return { voiceId: defaultEdgeVoice(await this.listedVoices(), code) ?? '' };
    }

    setConfig(settings: TtsProviderSettings): void {
        if (settings.voiceId) this.voiceId = settings.voiceId;
    }

    dispose(): void {
        log.info('Edge TTS provider disposed');
    }
}
