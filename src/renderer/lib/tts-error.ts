import type { TFunction } from 'i18next';
import { getErrorMessage } from '@renderer/utils/functions';
import {
    TTS_SERVER_ERRORS,
    TTS_SERVER_REPLY_KEY,
    TTS_SERVER_REPLY_PREFIX,
} from '@shared/openai-tts-server';

const NETWORK_ERROR_PATTERNS = [
    /fetch failed/i,
    /network/i,
    /offline/i,
    /internet/i,
    /timed?\s*out/i,
    /timeout/i,
    /enotfound/i,
    /econnrefused/i,
    /econnreset/i,
    /ehostunreach/i,
    /enetunreach/i,
    /getaddrinfo/i,
    /socket hang up/i,
    /client network socket disconnected/i,
    /unable to connect/i,
    /connection (?:failed|closed|lost|refused|reset)/i,
    /websocket error/i,
];

const USER_FACING_TTS_ERROR_PATTERNS = [
    /^La clé API /,
    /^Fournisseur TTS /,
    /^Ce fournisseur ne prend pas /,
    /^Aucune voix Cartesia /,
    /^La synthèse du navigateur /,
    /^Le service de voix Edge /,
];

function isNetworkErrorMessage(message: string): boolean {
    return NETWORK_ERROR_PATTERNS.some((pattern) => pattern.test(message));
}

function isUserFacingTtsErrorMessage(message: string): boolean {
    return USER_FACING_TTS_ERROR_PATTERNS.some((pattern) => pattern.test(message));
}

/** A voice server's error, wherever an IPC wrapper put it in the message. */
function describeTtsServerError(t: TFunction, message: string): string | undefined {
    const known = Object.values(TTS_SERVER_ERRORS).find((key) => message.includes(key));
    if (known) return t(known);
    const replyAt = message.indexOf(TTS_SERVER_REPLY_PREFIX);
    if (replyAt < 0) return undefined;
    const detail = message.slice(replyAt + TTS_SERVER_REPLY_PREFIX.length);
    return t(TTS_SERVER_REPLY_KEY, { detail, interpolation: { escapeValue: false } });
}

/** For messages shown as they are (previews, server checks): known errors are translated. */
export function getTtsErrorText(t: TFunction, error: unknown, fallback: string): string {
    const message = getErrorMessage(error, fallback).trim();
    return describeTtsServerError(t, message) ?? t(message);
}

export function getTtsPlaybackErrorMessage(t: TFunction, error?: unknown): string {
    const message = getErrorMessage(error, '').trim();
    const serverError = message ? describeTtsServerError(t, message) : undefined;
    if (serverError) return serverError;

    if (message && isNetworkErrorMessage(message)) {
        return t('Connexion internet indisponible. Vérifiez votre connexion et réessayez.');
    }

    if (message && isUserFacingTtsErrorMessage(message)) {
        return t(message);
    }

    return t('La lecture audio a échoué. Vérifiez la configuration du fournisseur.');
}
