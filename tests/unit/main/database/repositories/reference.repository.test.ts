import { resolve } from 'node:path';
import Database from 'better-sqlite3';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { _setRefDbForTesting } from '@main/database/reference-db';
import * as refRepo from '@main/database/repositories/reference.repository';

const DATA_SQLITE_PATH = resolve(__dirname, '../../../../../resources/database/data.sqlite');

let db: Database.Database;

beforeAll(() => {
    db = new Database(DATA_SQLITE_PATH, { readonly: true });
    _setRefDbForTesting(db);
});

afterAll(() => {
    db.close();
});

describe('reference.repository', () => {
    it('getAllLanguages returns languages', () => {
        const languages = refRepo.getAllLanguages();
        expect(languages.length).toBeGreaterThan(0);
        const en = languages.find((l) => l.code === 'en');
        expect(en).toBeDefined();
        expect(en!.translationsSupport).toBe(false);
    });

    it('getLanguageByCode returns correct language', () => {
        const fr = refRepo.getLanguageByCode('fr');
        expect(fr).not.toBeNull();
        expect(fr!.code).toBe('fr');
        expect(fr!.translationsSupport).toBe(true);
    });

    it('getLanguageByCode returns null for non-existent', () => {
        expect(refRepo.getLanguageByCode('zzzz')).toBeNull();
    });

    it('getAllSermons returns sermons with locations and cityState', () => {
        const sermons = refRepo.getAllSermons();
        expect(sermons.length).toBeGreaterThan(1000);
        const withLocation = sermons.filter((s) => s.location !== null);
        expect(withLocation.length).toBeGreaterThan(0);
        const withCityState = sermons.filter((s) => s.cityState !== null);
        expect(withCityState.length).toBeGreaterThan(0);
        // cityState should be formatted as "City, ST" or just "City"
        const sample = withCityState.find((s) => s.cityState!.includes(','));
        expect(sample).toBeDefined();
        expect(sample!.cityState).toMatch(/^.+, .+$/);
    });

    it('getSermonById finds a known sermon with cityState', () => {
        const sermon = refRepo.getSermonById('53-0403');
        expect(sermon).not.toBeNull();
        expect(sermon!.id).toBe('53-0403');
        // 53-0403 is at Jeffersonville, IN
        expect(sermon!.cityState).toBe('Jeffersonville, IN');
    });

    it('getTranslatorsForLanguage returns translators for French', () => {
        const translators = refRepo.getTranslatorsForLanguage('fr');
        expect(translators.length).toBeGreaterThan(1);
        const names = translators.map((t) => t.name);
        expect(names).toContain('SHP');
        expect(names).toContain('VGR');
    });

    it('getTranslationsForLanguage returns translations with city/state data', () => {
        const translations = refRepo.getTranslationsForLanguage('fr');
        expect(translations.length).toBeGreaterThan(100);
        const withCity = translations.filter((t) => t.city_name !== null);
        expect(withCity.length).toBeGreaterThan(0);
        // Verify a Jeffersonville sermon exists in French translations
        const jeff = withCity.find((t) => t.city_name === 'Jeffersonville');
        expect(jeff).toBeDefined();
        expect(jeff!.state_abbr).toBe('IN');
    });

    it('getTranslationsForSermon returns cross-language translations', () => {
        const translations = refRepo.getTranslationsForSermon('53-0403');
        expect(translations.length).toBeGreaterThan(0);
    });

    it('sermonIdToTantivyDate converts correctly', () => {
        expect(refRepo.sermonIdToTantivyDate('53-0403')).toBe(530403);
        expect(refRepo.sermonIdToTantivyDate('65-1128M')).toBe(651128);
        expect(refRepo.sermonIdToTantivyDate('65-0101')).toBe(650101);
    });

    it('tantivyDateToSermonIds reverse looks up', () => {
        // sermon_date in Tantivy index = sermon.date_ms (epoch milliseconds)
        const ids = refRepo.tantivyDateToSermonIds(-528508800000);
        expect(ids).toContain('53-0403');
    });

    it('getAudioForSermonByIds returns audio URL or null', () => {
        const url = refRepo.getAudioForSermonByIds('53-0403', 'en');
        // May or may not have audio — just check it doesn't throw
        if (url) {
            expect(url).toContain('https://');
        }
    });

    it('getAudioForTranslationByIds prefers matching audio title over generic audio', () => {
        const url = refRepo.getAudioForTranslationByIds('47-0412', 'fr', 'VGR');
        expect(url).not.toBeNull();
        expect(url).toContain('VGR.m4a');
    });

    it('getAudioForTranslationByIds falls back to generic audio for translations without a matching audio title', () => {
        const url = refRepo.getAudioForTranslationByIds('47-0412', 'fr', 'SHP');
        expect(url).not.toBeNull();
        expect(url).toContain('47-0412.mp3');
        expect(url).not.toContain('VGR.m4a');
    });

    it('getAudioForTranslationByIds uses audio titled with another translator as a last resort', () => {
        const url = refRepo.getAudioForTranslationByIds('59-0125', 'fa', 'MH');
        expect(url).toContain('FRS59-0125%20Be%20Certain%20Of%20God%20VGR.m4a');
    });

    it('getAudioFromTitleMap keeps the translator match, then untitled audio, before any audio', () => {
        const fa = refRepo.getAudioTitleMapForLanguage('fa');
        expect(refRepo.getAudioFromTitleMap(fa, '59-0125', 'MH')).toBe(
            refRepo.getAudioForTranslationByIds('59-0125', 'fa', 'MH'),
        );

        const fr = refRepo.getAudioTitleMapForLanguage('fr');
        expect(refRepo.getAudioFromTitleMap(fr, '47-0412', 'VGR')).toContain('VGR.m4a');
        expect(refRepo.getAudioFromTitleMap(fr, '47-0412', 'SHP')).toContain('47-0412.mp3');
        expect(refRepo.getAudioFromTitleMap(fr, 'XX-XXXX', 'SHP')).toBeNull();
    });

    it.each(['fa', 'fr', 'ru', 'sw', 'ta', 'pl'])(
        'scopes the unclaimed audio of %s to its own translators without changing the result',
        (langCode) => {
            const rows = db
                .prepare(
                    `SELECT s.id AS sermon_id, a.path
                     FROM audio a
                     JOIN sermon s ON a.sermon_id = s.isar_id
                     JOIN language lang ON a.language_id = lang.isar_id
                     JOIN audio_title at ON a.title_id = at.isar_id
                     WHERE lang.code = ?
                       AND NOT EXISTS (
                           SELECT 1 FROM translation t
                           JOIN translator tr ON t.translator_id = tr.isar_id
                           WHERE t.sermon_id = a.sermon_id
                             AND t.language_id = a.language_id
                             AND tr.name = at.value)
                     ORDER BY a.isar_id`,
                )
                .all(langCode) as Array<{ sermon_id: string; path: string }>;
            const expected = new Map<string, string>();
            for (const row of rows) {
                if (!expected.has(row.sermon_id)) expected.set(row.sermon_id, row.path);
            }

            const unclaimed = refRepo.getAudioTitleMapForLanguage(langCode).unclaimed;
            expect([...unclaimed.keys()].sort()).toEqual([...expected.keys()].sort());
            for (const [sermonId, path] of expected) {
                expect(decodeURIComponent(unclaimed.get(sermonId)!)).toContain(path);
            }
        },
    );

    it('leaves audio of another translator alone when that translator has the sermon too', () => {
        expect(refRepo.getAudioForTranslationByIds('50-0100', 'fr', 'SHP')).toBeNull();
        expect(refRepo.getAudioForTranslationByIds('50-0100', 'fr', 'VGR')).toContain('VGR');
        const fr = refRepo.getAudioTitleMapForLanguage('fr');
        expect(refRepo.getAudioFromTitleMap(fr, '50-0100', 'SHP')).toBeNull();
    });

    it('getTranslationCountForLanguage returns count', () => {
        const count = refRepo.getTranslationCountForLanguage('fr');
        expect(count).toBeGreaterThan(100);
    });

    it('getAudioCountForLanguage returns count', () => {
        const count = refRepo.getAudioCountForLanguage('en');
        expect(count).toBeGreaterThanOrEqual(0);
    });

    it('getTranslationByIds returns a single translation row', () => {
        // Use a known French translation directly
        const translations = refRepo.getTranslationsForLanguage('fr');
        expect(translations.length).toBeGreaterThan(0);
        const sample = translations[0];

        const row = refRepo.getTranslationByIds(sample.translator_id, sample.sermon_id, 'fr');
        expect(row).not.toBeNull();
        expect(row!.sermon_id).toBe(sample.sermon_id);
        expect(row!.translator_id).toBe(sample.translator_id);
        expect(row!.title).toBeTruthy();
        expect(row!.sermon_title).toBeTruthy();
        expect(typeof row!.sermon_date_ms).toBe('number');
    });

    it('getTranslationByIds returns null for non-existent', () => {
        const row = refRepo.getTranslationByIds(9999, 'XX-XXXX', 'fr');
        expect(row).toBeNull();
    });

    it('getUniqueSermonCountForLanguage returns deduplicated count', () => {
        const uniqueCount = refRepo.getUniqueSermonCountForLanguage('fr');
        const totalCount = refRepo.getTranslationCountForLanguage('fr');
        // Unique count should be <= total count (fewer due to multiple translators per sermon)
        expect(uniqueCount).toBeGreaterThan(0);
        expect(uniqueCount).toBeLessThanOrEqual(totalCount);
    });

    it('getUniqueSermonCountForLanguage returns 0 for non-existent language', () => {
        const count = refRepo.getUniqueSermonCountForLanguage('zzzz');
        expect(count).toBe(0);
    });
});
