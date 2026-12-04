import { describe, expect, it } from 'vitest';
import { getTtsErrorText, getTtsPlaybackErrorMessage } from '@renderer/lib/tts-error';
import en from '@shared/i18n/locales/en';
import { TTS_SERVER_ERRORS, TTS_SERVER_REPLY_PREFIX } from '@shared/openai-tts-server';

const english = (key: string, options?: Record<string, string>) =>
    (en[key] ?? key).replace(/\{\{(\w+)\}\}/g, (_m, name: string) => options?.[name] ?? '');

const t = (key: string) =>
    (
        ({
            'Connexion internet indisponible. Vérifiez votre connexion et réessayez.':
                'No internet connection. Check your connection and try again.',
            'La lecture audio a échoué. Vérifiez la configuration du fournisseur.':
                'Audio playback failed. Check the provider configuration.',
            "La clé API OpenAI n'est pas configurée.": 'OpenAI API key is not configured.',
        }) as Record<string, string>
    )[key] ?? key;

describe('getTtsPlaybackErrorMessage', () => {
    it('maps network failures to an internet connectivity message', () => {
        expect(getTtsPlaybackErrorMessage(t, new Error('fetch failed'))).toBe(
            'No internet connection. Check your connection and try again.',
        );
        expect(
            getTtsPlaybackErrorMessage(
                t,
                new Error('Error invoking remote method tts:startPlayback: getaddrinfo ENOTFOUND'),
            ),
        ).toBe('No internet connection. Check your connection and try again.');
    });

    it('passes through known user-facing provider errors', () => {
        expect(
            getTtsPlaybackErrorMessage(t, new Error("La clé API OpenAI n'est pas configurée.")),
        ).toBe('OpenAI API key is not configured.');
    });

    it('tells the reader Edge is busy instead of blaming their settings', () => {
        const busy =
            'Le service de voix Edge est momentanément surchargé. Réessayez dans un instant.';
        expect(getTtsPlaybackErrorMessage(t, new Error(busy))).toBe(busy);
        expect(
            getTtsPlaybackErrorMessage(
                (key: string) => en[key as keyof typeof en] ?? key,
                new Error(busy),
            ),
        ).toBe('The Edge voice service is busy right now. Try again in a moment.');
    });

    it('falls back to the generic provider message for unknown failures', () => {
        expect(getTtsPlaybackErrorMessage(t, new Error('Unexpected binary payload'))).toBe(
            'Audio playback failed. Check the provider configuration.',
        );
    });

    it('explains a voice server that is down instead of blaming the internet', () => {
        expect(
            getTtsPlaybackErrorMessage(english as never, new Error(TTS_SERVER_ERRORS.unreachable)),
        ).toBe(en[TTS_SERVER_ERRORS.unreachable]);
        expect(en[TTS_SERVER_ERRORS.unreachable]).toMatch(/voice server/);
    });

    it.each(Object.values(TTS_SERVER_ERRORS))('translates %s', (key) => {
        expect(getTtsPlaybackErrorMessage(english as never, new Error(key))).toBe(en[key]);
    });

    it('shows what the voice server said, even if it mentions a connection', () => {
        const said = `${TTS_SERVER_REPLY_PREFIX}Connection reset by model worker`;
        expect(getTtsPlaybackErrorMessage(english as never, new Error(said))).toBe(
            'The voice server replied: Connection reset by model worker',
        );
    });
});

describe('getTtsErrorText', () => {
    it('reads a voice server error out of an IPC error', () => {
        const ipc = new Error(
            `Error invoking remote method 'tts:previewVoice': Error: ${TTS_SERVER_ERRORS.auth}`,
        );
        expect(getTtsErrorText(english as never, ipc, 'fallback')).toBe(en[TTS_SERVER_ERRORS.auth]);
    });

    it('translates any other message as it is', () => {
        expect(getTtsErrorText(english as never, new Error('Cache audio vidé'), 'x')).toBe(
            en['Cache audio vidé'],
        );
        expect(getTtsErrorText(english as never, undefined, 'Cache audio vidé')).toBe(
            en['Cache audio vidé'],
        );
    });
});
