import { upperFirst } from 'lodash';
import { getSupportedUiLanguage, resolveDateLocale } from '@shared/constants';
import { getLanguageDisplayName } from '@shared/tts.types';
import type {
    AudioDocumentPlayRequest,
    AvailableTranslation,
    SermonListItem,
    SermonMeta,
} from '@shared/types';

export function getTranslationLabel(
    translation: Pick<AvailableTranslation, 'translationId' | 'translationName'>,
): string {
    return translation.translationName ?? `T${translation.translationId}`;
}

/** The untranslated English original has no translator name, so it gets no tag. */
export function namedTranslations<T extends Pick<AvailableTranslation, 'translationName'>>(
    translations: T[],
): T[] {
    return translations.filter((translation) => translation.translationName != null);
}

/** Returns null when the sermon has no recording for this translation. */
export function toAudioPlayRequest(
    meta: SermonMeta,
    autoplay: boolean,
): AudioDocumentPlayRequest | null {
    if (!meta.audioLink) return null;

    return {
        title: meta.title,
        audioLink: meta.audioLink,
        languageLabel: getLanguageDisplayName(meta.languageCode),
        languageCode: meta.languageCode,
        sermonId: meta.sermonId,
        translationId: meta.translationId,
        translationName: meta.translationName,
        autoplay,
    };
}

export function getSermonYear(
    sermon: Pick<SermonMeta | SermonListItem, 'sermonId'>,
): string | null {
    if (!sermon.sermonId) return null;
    return '19' + sermon.sermonId.split('-')[0];
}

export function normalizeStr(str: string): string {
    return str
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();
}

export function simpleMatch(query: string, text: string): boolean {
    if (!query) return true;
    const normalized = normalizeStr(text);
    const q = normalizeStr(query);
    return normalized.includes(q);
}

function formatLongDate(
    dateMs: number,
    locale: string,
    fallbackLocale: string | null | undefined,
    timeZone?: string,
): string {
    return upperFirst(
        new Date(dateMs).toLocaleDateString(resolveDateLocale(locale, fallbackLocale), {
            weekday: 'long',
            year: 'numeric',
            month: 'long',
            day: 'numeric',
            timeZone,
        }),
    );
}

export function formatSermonDate(
    dateMs: number,
    locale: string = 'en',
    fallbackLocale?: string | null,
): string {
    return formatLongDate(dateMs, locale, fallbackLocale, 'UTC');
}

/**
 * "15 mai 1954": the sermon's day without its weekday, in `locale` even when it is not an
 * interface language ("15. Mai 1954"), else in the fallback.
 */
export function formatSermonDay(
    dateMs: number,
    locale: string = 'en',
    fallbackLocale?: string | null,
): string {
    const [ownLocale] = getSupportedUiLanguage(locale)
        ? []
        : Intl.DateTimeFormat.supportedLocalesOf(locale);
    return new Date(dateMs).toLocaleDateString(
        ownLocale ?? resolveDateLocale(locale, fallbackLocale),
        { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' },
    );
}

export type SermonTimeOfDay = 'morning' | 'afternoon' | 'evening';

const SERMON_ID_DATE = /^(\d{2})-(\d{2})(\d{2})([A-Z])?$/;
const TIMES_OF_DAY: Record<string, SermonTimeOfDay> = {
    M: 'morning',
    A: 'afternoon',
    E: 'evening',
};

/** The day a sermon id names ("65-0725M" is the morning of 25 July 1965), or null if it names none. */
export function parseSermonIdDate(
    sermonId: string,
): { dateMs: number; timeOfDay: SermonTimeOfDay | null } | null {
    const match = SERMON_ID_DATE.exec(sermonId);
    if (!match) return null;
    const [, year, month, day, letter] = match;
    const date = new Date(Date.UTC(1900 + Number(year), Number(month) - 1, Number(day)));
    if (date.getUTCMonth() !== Number(month) - 1 || date.getUTCDate() !== Number(day)) return null;
    return { dateMs: date.getTime(), timeOfDay: (letter && TIMES_OF_DAY[letter]) || null };
}

/** Unlike sermon dates, which are UTC days, `dayStartMs` is a local midnight. */
export function formatCalendarDay(
    dayStartMs: number,
    locale: string,
    fallbackLocale?: string | null,
): string {
    return formatLongDate(dayStartMs, locale, fallbackLocale);
}

/** Compact `dd/MMM/yy` with the locale's abbreviated month. */
export function formatSermonDateShort(
    dateMs: number,
    locale: string = 'en',
    fallbackLocale?: string | null,
): string {
    const d = new Date(dateMs);
    const monthRaw = d.toLocaleDateString(resolveDateLocale(locale, fallbackLocale), {
        month: 'short',
        timeZone: 'UTC',
    });
    const month = (monthRaw.charAt(0).toUpperCase() + monthRaw.slice(1)).replace(/\.$/, '');
    const day = d.getUTCDate();
    const year = String(d.getUTCFullYear()).slice(-2).padStart(2, '0');
    return `${day}/${month}/${year}`;
}

export function formatShortDate(sermonId: string): string {
    if (!sermonId || !sermonId.includes('-')) return sermonId;
    const [yy, mmdd] = sermonId.split('-');
    if (!mmdd || mmdd.length < 4) return sermonId;
    const mm = mmdd.slice(0, 2);
    const dd = mmdd.slice(2, 4);
    return `${mm}/${dd}/${yy}`;
}
