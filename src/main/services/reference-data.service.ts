import * as refRepo from '../database/repositories/reference.repository';
import { hasIndexedSermons, hasSermonContent, rememberBehindCatalog } from './sermon-coverage';
import type { TranslationRow } from '../database/repositories/reference.repository';
import type {
    AvailableTranslation,
    RefSermon,
    SermonListItem,
    SermonListItemWithTranslations,
    SermonMeta,
    SermonTranslation,
} from '@shared/types';

type TranslationMeta = Pick<
    TranslationRow,
    | 'translator_id'
    | 'sermon_id'
    | 'title'
    | 'sermon_title'
    | 'translator_name'
    | 'sermon_date_ms'
    | 'sermon_minutes'
    | 'location_name'
    | 'city_name'
    | 'state_abbr'
>;

/**
 * Build a unique SermonMeta id from components.
 */
function makeId(langCode: string, translatorId: number, sermonId: string): string {
    return `${langCode}:${translatorId}:${sermonId}`;
}

/** Little Storehouse names an unattributed translator "-"; it gets the label of unnamed translations. */
function getTranslatorLabel(translatorId: number, translatorName: string): string {
    return /[\p{L}\p{N}]/u.test(translatorName) ? translatorName : `T${translatorId}`;
}

function isReadable(
    sermon: Pick<SermonMeta, 'languageCode' | 'translationId' | 'dateMs'>,
): boolean {
    return hasSermonContent(sermon.languageCode, sermon.translationId, sermon.dateMs);
}

function sermonToMeta(s: RefSermon, langCode: string, audioLink: string | null): SermonMeta {
    return {
        id: makeId(langCode, 0, s.id),
        translationId: 0,
        languageCode: langCode,
        sermonId: s.id,
        title: s.title,
        enTitle: s.title,
        audioLink,
        translationName: null,
        dateMs: s.dateMs,
        minutes: s.minutes,
        location: s.location,
        cityState: s.cityState,
    };
}

function sermonToListItem(s: RefSermon, langCode: string, hasAudio: boolean): SermonListItem {
    return {
        translationId: 0,
        languageCode: langCode,
        sermonId: s.id,
        title: s.title,
        enTitle: s.title,
        hasAudio,
        dateMs: s.dateMs,
        location: s.location,
        cityState: s.cityState,
    };
}

function translationToMeta(
    t: TranslationMeta,
    langCode: string,
    audioLink: string | null,
): SermonMeta {
    return {
        id: makeId(langCode, t.translator_id, t.sermon_id),
        translationId: t.translator_id,
        languageCode: langCode,
        sermonId: t.sermon_id,
        title: t.title,
        enTitle: t.sermon_title,
        audioLink,
        translationName: getTranslatorLabel(t.translator_id, t.translator_name),
        dateMs: t.sermon_date_ms,
        minutes: t.sermon_minutes,
        location: t.location_name,
        cityState: t.city_name
            ? t.state_abbr
                ? `${t.city_name}, ${t.state_abbr}`
                : t.city_name
            : null,
    };
}

function translationToListItem(
    t: TranslationMeta,
    langCode: string,
    hasAudio: boolean,
): SermonListItem {
    return {
        translationId: t.translator_id,
        languageCode: langCode,
        sermonId: t.sermon_id,
        title: t.title,
        enTitle: t.sermon_title,
        hasAudio,
        dateMs: t.sermon_date_ms,
        location: t.location_name,
        cityState: t.city_name
            ? t.state_abbr
                ? `${t.city_name}, ${t.state_abbr}`
                : t.city_name
            : null,
    };
}

function compareSermonDateDesc(
    left: Pick<SermonListItem, 'dateMs'>,
    right: Pick<SermonListItem, 'dateMs'>,
): number {
    return right.dateMs - left.dateMs;
}

function pushGroupedByYear<T extends SermonMeta>(grouped: Record<string, T[]>, sermon: T): void {
    const year = sermon.sermonId.split('-')[0];
    if (!grouped[year]) {
        grouped[year] = [];
    }
    grouped[year].push(sermon);
}

function toAvailableTranslation(meta: {
    translationId: number;
    languageCode: string;
    title: string;
    translationName?: string | null;
    hasAudio: boolean;
}): AvailableTranslation {
    return {
        translationId: meta.translationId,
        languageCode: meta.languageCode,
        title: meta.title,
        translationName: meta.translationName ?? null,
        hasAudio: meta.hasAudio,
    };
}

function sortAvailableTranslations(translations: AvailableTranslation[]): AvailableTranslation[] {
    translations.sort((left, right) => left.translationId - right.translationId);
    return translations;
}

function updatePrimaryListItem(
    current: SermonListItemWithTranslations,
    candidate: SermonListItem,
): void {
    if (candidate.translationId >= current.translationId) {
        return;
    }

    current.translationId = candidate.translationId;
    current.title = candidate.title;
    current.enTitle = candidate.enTitle;
    current.dateMs = candidate.dateMs;
    current.location = candidate.location;
    current.cityState = candidate.cityState;
}

/**
 * Get the sermons of a language whose text is in the installed index.
 * - English (translationsSupport=false): one entry per sermon, tid=0
 * - Others: one entry per (sermon, translator) from the translation table
 */
export function getSermonListForLanguage(langCode: string): SermonMeta[] {
    const lang = refRepo.getLanguageByCode(langCode);
    if (!lang) return [];

    if (!lang.translationsSupport) {
        const audioMap = refRepo.getAudioMapForLanguage(langCode);
        const sermons = refRepo.getAllSermons();
        return sermons
            .map((s) => sermonToMeta(s, langCode, audioMap.get(s.id) ?? null))
            .filter(isReadable);
    }

    const audioMap = refRepo.getAudioTitleMapForLanguage(langCode);
    const translations = refRepo.getTranslationsForLanguage(langCode);
    return translations
        .map((t) =>
            translationToMeta(
                t,
                langCode,
                refRepo.getAudioFromTitleMap(audioMap, t.sermon_id, t.translator_name),
            ),
        )
        .filter(isReadable);
}

/** True when data.sqlite lists sermons the installed index has no text for. */
export function isIndexBehindCatalog(langCode: string): boolean {
    if (!hasIndexedSermons(langCode)) return false;
    return rememberBehindCatalog(langCode, () => {
        const lang = refRepo.getLanguageByCode(langCode);
        if (!lang) return false;
        const catalogue: Array<[translationId: number, dateMs: number]> = lang.translationsSupport
            ? refRepo
                  .getTranslationsForLanguage(langCode)
                  .map((t) => [t.translator_id, t.sermon_date_ms])
            : refRepo.getAllSermons().map((s) => [0, s.dateMs]);
        return catalogue.some(
            ([translationId, dateMs]) => !hasSermonContent(langCode, translationId, dateMs),
        );
    });
}

/**
 * Get sermon list deduplicated by sermon, with available translations array.
 */
export function getSermonListDeduplicated(langCode: string): SermonListItemWithTranslations[] {
    const lang = refRepo.getLanguageByCode(langCode);
    if (!lang) {
        return [];
    }

    if (!lang.translationsSupport) {
        const audioSermonIds = refRepo.getAudioSermonIdsForLanguage(langCode);
        return refRepo
            .getAllSermons()
            .map((sermon) => sermonToListItem(sermon, langCode, audioSermonIds.has(sermon.id)))
            .filter(isReadable)
            .map((meta) => ({
                ...meta,
                availableTranslations: [toAvailableTranslation({ ...meta, translationName: null })],
            }))
            .sort(compareSermonDateDesc);
    }

    const audioMap = refRepo.getAudioTitleMapForLanguage(langCode);
    const grouped = new Map<string, SermonListItemWithTranslations>();
    for (const translation of refRepo.getTranslationsForLanguage(langCode)) {
        const meta = translationToListItem(
            translation,
            langCode,
            refRepo.getAudioFromTitleMap(
                audioMap,
                translation.sermon_id,
                translation.translator_name,
            ) !== null,
        );
        if (!isReadable(meta)) {
            continue;
        }
        const existing = grouped.get(meta.sermonId);

        if (!existing) {
            grouped.set(meta.sermonId, {
                ...meta,
                availableTranslations: [
                    toAvailableTranslation({
                        translationId: meta.translationId,
                        languageCode: meta.languageCode,
                        title: meta.title,
                        translationName: getTranslatorLabel(
                            translation.translator_id,
                            translation.translator_name,
                        ),
                        hasAudio: meta.hasAudio,
                    }),
                ],
            });
            continue;
        }

        existing.availableTranslations.push(
            toAvailableTranslation({
                translationId: meta.translationId,
                languageCode: meta.languageCode,
                title: meta.title,
                translationName: getTranslatorLabel(
                    translation.translator_id,
                    translation.translator_name,
                ),
                hasAudio: meta.hasAudio,
            }),
        );
        // Audio is per translator: the sermon has audio when any translation does.
        existing.hasAudio ||= meta.hasAudio;
        updatePrimaryListItem(existing, meta);
    }

    const result = Array.from(grouped.values());
    for (const sermon of result) {
        sortAvailableTranslations(sermon.availableTranslations);
    }
    result.sort(compareSermonDateDesc);
    return result;
}

/**
 * Get a specific sermon meta by translator ID and language, or null when the installed index lacks its text.
 */
export function getSermonMeta(
    translatorId: number,
    langCode: string,
    sermonId?: string,
): SermonMeta | null {
    const meta = getCatalogSermonMeta(translatorId, langCode, sermonId);
    return meta && isReadable(meta) ? meta : null;
}

/** The catalogue entry whether or not the installed index has its text, for exports that only need the title. */
export function getCatalogSermonMeta(
    translatorId: number,
    langCode: string,
    sermonId?: string,
): SermonMeta | null {
    const lang = refRepo.getLanguageByCode(langCode);
    if (!lang) return null;

    if (!lang.translationsSupport) {
        if (!sermonId) return null;
        const sermon = refRepo.getSermonById(sermonId);
        if (!sermon) return null;
        return sermonToMeta(sermon, langCode, refRepo.getAudioForSermonByIds(sermon.id, langCode));
    }

    if (!sermonId) return null;
    const row = refRepo.getTranslationByIds(translatorId, sermonId, langCode);
    if (!row) return null;
    return translationToMeta(
        row,
        langCode,
        refRepo.getAudioForTranslationByIds(sermonId, langCode, row.translator_name),
    );
}

/**
 * Get all sermon list entries for a specific sermon and language.
 * Uses a targeted query instead of loading the full sermon list.
 */
export function getTranslationsForSermonInLanguage(
    sermonId: string,
    langCode: string,
): SermonMeta[] {
    const lang = refRepo.getLanguageByCode(langCode);
    if (!lang) return [];

    if (!lang.translationsSupport) {
        const sermon = refRepo.getSermonById(sermonId);
        if (!sermon) return [];
        return [
            sermonToMeta(sermon, langCode, refRepo.getAudioForSermonByIds(sermonId, langCode)),
        ].filter(isReadable);
    }

    const translations = refRepo.getTranslationsForSermonAndLanguage(sermonId, langCode);
    if (translations.length === 0) {
        return [];
    }

    const audioMap = refRepo.getAudioTitleMapForLanguage(langCode);
    return translations
        .map((t) =>
            translationToMeta(
                t,
                langCode,
                refRepo.getAudioFromTitleMap(audioMap, sermonId, t.translator_name),
            ),
        )
        .filter(isReadable)
        .sort((left, right) => left.translationId - right.translationId);
}

/**
 * Get cross-language translations for a sermon, filtered to installed languages only.
 */
export function getTranslationsForSermon(
    sermonId: string,
    installedLanguages?: string[],
): SermonTranslation[] {
    const rows = refRepo.getTranslationsForSermon(sermonId);
    const installed = installedLanguages ? new Set(installedLanguages) : null;
    return rows
        .filter((r) => !installed || installed.has(r.lang_code))
        .filter((r) => hasSermonContent(r.lang_code, r.translation_id, r.sermon_date_ms))
        .map((r) => ({
            translationId: r.translation_id,
            languageCode: r.lang_code,
            title: r.title,
            translationName:
                r.translator_name === null
                    ? null
                    : getTranslatorLabel(r.translation_id, r.translator_name),
        }));
}

/**
 * Get sermon list grouped by year.
 */
export function getSermonsByYear(langCode: string): Record<string, SermonMeta[]> {
    const grouped: Record<string, SermonMeta[]> = {};
    for (const sermon of getSermonListForLanguage(langCode)) {
        pushGroupedByYear(grouped, sermon);
    }
    return grouped;
}
