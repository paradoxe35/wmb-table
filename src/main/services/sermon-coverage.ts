export interface IndexedTranslation {
    translationId: number;
    sermonDates: number[];
}

// A language pack can be older than data.sqlite, so the catalogue may list translations the
// installed index has no text for. Languages missing here have not been scanned: they count as complete.
const indexedSermonsByLanguage = new Map<string, Set<string>>();
const behindCatalogByLanguage = new Map<string, boolean>();

function contentKey(translationId: number, sermonDateMs: number): string {
    return `${translationId}:${sermonDateMs}`;
}

export function setIndexedSermons(
    langCode: string,
    translations: IndexedTranslation[] | null,
): void {
    behindCatalogByLanguage.delete(langCode);
    if (!translations) {
        indexedSermonsByLanguage.delete(langCode);
        return;
    }

    const keys = new Set<string>();
    for (const { translationId, sermonDates } of translations) {
        for (const sermonDate of sermonDates) {
            keys.add(contentKey(translationId, sermonDate));
        }
    }
    indexedSermonsByLanguage.set(langCode, keys);
}

export function forgetIndexedSermons(langCode?: string): void {
    if (langCode === undefined) {
        indexedSermonsByLanguage.clear();
        behindCatalogByLanguage.clear();
        return;
    }
    indexedSermonsByLanguage.delete(langCode);
    behindCatalogByLanguage.delete(langCode);
}

export function hasIndexedSermons(langCode: string): boolean {
    return indexedSermonsByLanguage.has(langCode);
}

export function hasSermonContent(
    langCode: string,
    translationId: number,
    sermonDateMs: number,
): boolean {
    const keys = indexedSermonsByLanguage.get(langCode);
    return !keys || keys.has(contentKey(translationId, sermonDateMs));
}

/** Remembers the answer until the language's index is scanned again: the catalogue never changes at run time. */
export function rememberBehindCatalog(langCode: string, compute: () => boolean): boolean {
    const known = behindCatalogByLanguage.get(langCode);
    if (known !== undefined) return known;
    const behind = compute();
    behindCatalogByLanguage.set(langCode, behind);
    return behind;
}
