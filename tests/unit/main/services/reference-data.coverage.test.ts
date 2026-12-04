import { resolve } from 'node:path';
import Database from 'better-sqlite3';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { _setRefDbForTesting } from '@main/database/reference-db';
import * as refRepo from '@main/database/repositories/reference.repository';
import * as refDataService from '@main/services/reference-data.service';
import { forgetIndexedSermons, setIndexedSermons } from '@main/services/sermon-coverage';
import { getLibraryNumbering } from '@renderer/lib/book-paragraph-places';

const DATA_SQLITE_PATH = resolve(__dirname, '../../../../resources/database/data.sqlite');
const COMMUNION = '65-1212';
const SHP = 2;
const VGR = 3;
const UNATTRIBUTED = 4;

let db: Database.Database;

beforeAll(() => {
    db = new Database(DATA_SQLITE_PATH, { readonly: true });
    _setRefDbForTesting(db);
});

afterAll(() => {
    db.close();
});

afterEach(() => {
    forgetIndexedSermons();
});

function communionDateMs(): number {
    return refRepo.getSermonById(COMMUNION)!.dateMs;
}

/** An installed French pack that has every catalogue sermon except the given translations of La Communion. */
function installFrenchPackWithout(...missingTranslationIds: number[]) {
    const byTranslation = new Map<number, number[]>();
    for (const row of refRepo.getTranslationsForLanguage('fr')) {
        const missing =
            row.sermon_id === COMMUNION && missingTranslationIds.includes(row.translator_id);
        if (missing) continue;
        const dates = byTranslation.get(row.translator_id) ?? [];
        dates.push(row.sermon_date_ms);
        byTranslation.set(row.translator_id, dates);
    }
    setIndexedSermons(
        'fr',
        [...byTranslation].map(([translationId, sermonDates]) => ({ translationId, sermonDates })),
    );
}

describe('reference-data.service with the installed index', () => {
    it('lists every catalogue translation while the index has not been scanned', () => {
        const ids = refDataService
            .getTranslationsForSermonInLanguage(COMMUNION, 'fr')
            .map((meta) => meta.translationId);
        expect(ids).toEqual([SHP, VGR, UNATTRIBUTED]);
        expect(refDataService.isIndexBehindCatalog('fr')).toBe(false);
    });

    it('offers no translation the installed pack has no text for', () => {
        installFrenchPackWithout(UNATTRIBUTED);

        expect(
            refDataService
                .getTranslationsForSermonInLanguage(COMMUNION, 'fr')
                .map((meta) => meta.translationId),
        ).toEqual([SHP, VGR]);
        expect(refDataService.getSermonMeta(UNATTRIBUTED, 'fr', COMMUNION)).toBeNull();
        expect(refDataService.getSermonMeta(SHP, 'fr', COMMUNION)?.translationId).toBe(SHP);
        expect(refDataService.getCatalogSermonMeta(UNATTRIBUTED, 'fr', COMMUNION)).toMatchObject({
            title: 'Le repas du Seigneur',
            dateMs: communionDateMs(),
        });
        expect(refDataService.isIndexBehindCatalog('fr')).toBe(true);
    });

    it('keeps the library, the year list and the flat list in step with the index', () => {
        installFrenchPackWithout(UNATTRIBUTED);

        const communion = refDataService
            .getSermonListDeduplicated('fr')
            .find((sermon) => sermon.sermonId === COMMUNION);
        expect(communion?.availableTranslations.map((t) => t.translationId)).toEqual([SHP, VGR]);

        const flat = refDataService
            .getSermonListForLanguage('fr')
            .filter((sermon) => sermon.sermonId === COMMUNION);
        expect(flat.map((sermon) => sermon.translationId).sort()).toEqual([SHP, VGR]);

        const year = refDataService
            .getSermonsByYear('fr')
            ['65'].filter((sermon) => sermon.sermonId === COMMUNION);
        expect(year.map((sermon) => sermon.translationId).sort()).toEqual([SHP, VGR]);
    });

    it('drops a sermon from the library when no translation of it is installed', () => {
        installFrenchPackWithout(SHP, VGR, UNATTRIBUTED);

        const library = refDataService.getSermonListDeduplicated('fr');
        expect(library.some((sermon) => sermon.sermonId === COMMUNION)).toBe(false);
        expect(refDataService.getTranslationsForSermonInLanguage(COMMUNION, 'fr')).toEqual([]);
    });

    it('leaves translations without text out of the cross-language list', () => {
        installFrenchPackWithout(UNATTRIBUTED);

        const french = refDataService
            .getTranslationsForSermon(COMMUNION, ['fr', 'es'])
            .filter((translation) => translation.languageCode === 'fr');
        expect(french.map((translation) => translation.translationId)).toEqual([SHP, VGR]);
    });

    it('hides an English sermon whose text the English pack lacks', () => {
        setIndexedSermons('en', [{ translationId: 0, sermonDates: [] }]);

        expect(refDataService.getSermonMeta(0, 'en', COMMUNION)).toBeNull();
        expect(refDataService.getTranslationsForSermonInLanguage(COMMUNION, 'en')).toEqual([]);
        expect(refDataService.getSermonListDeduplicated('en')).toEqual([]);
        expect(refDataService.isIndexBehindCatalog('en')).toBe(true);

        setIndexedSermons('en', [{ translationId: 0, sermonDates: [communionDateMs()] }]);
        expect(refDataService.getSermonMeta(0, 'en', COMMUNION)?.sermonId).toBe(COMMUNION);
    });
});

describe('saved references to translations the catalogue no longer has', () => {
    it('finds no meta for the removed translator but another translation of the sermon', () => {
        expect(refDataService.getSermonMeta(1, 'cs', '55-0117')).toBeNull();
        expect(
            refDataService
                .getTranslationsForSermonInLanguage('55-0117', 'cs')
                .map((meta) => meta.translationId),
        ).toEqual([2]);
    });

    it('finds nothing when the sermon has no translation left in that language', () => {
        expect(refDataService.getSermonMeta(1, 'zh', '53-0610')).toBeNull();
        expect(refDataService.getTranslationsForSermonInLanguage('53-0610', 'zh')).toEqual([]);
        expect(refDataService.getTranslationsForSermonInLanguage('57-0922M', 'cs')).toEqual([]);
    });
});

describe('translator labels', () => {
    it('labels the unattributed "-" translator like other unnamed translations', () => {
        installFrenchPackWithout();

        const unattributed = refDataService
            .getTranslationsForSermonInLanguage(COMMUNION, 'fr')
            .find((meta) => meta.translationId === UNATTRIBUTED);
        expect(unattributed?.translationName).toBe('T4');
        expect(refDataService.getSermonMeta(UNATTRIBUTED, 'fr', COMMUNION)?.translationName).toBe(
            'T4',
        );

        const library = refDataService
            .getSermonListDeduplicated('fr')
            .find((sermon) => sermon.sermonId === COMMUNION);
        expect(library?.availableTranslations.map((t) => t.translationName)).toEqual([
            'SHP',
            'VGR',
            'T4',
        ]);

        const crossLanguage = refDataService
            .getTranslationsForSermon(COMMUNION, ['fr'])
            .map((translation) => translation.translationName);
        expect(crossLanguage).toEqual(['SHP', 'VGR', 'T4']);
    });

    it('keeps real translator names, including non-Latin ones', () => {
        const russian = refDataService
            .getSermonListForLanguage('ru')
            .map((meta) => meta.translationName);
        expect(russian).toContain('Москва');
        expect(russian).toContain('Неизвестен');
        expect(russian).not.toContain('-');
    });

    it('numbers the paragraphs of every French translation the library opens, T4 included', () => {
        installFrenchPackWithout();
        const opened = new Map(
            refDataService
                .getSermonListDeduplicated('fr')
                .flatMap((sermon) => sermon.availableTranslations)
                .map((translation) => [translation.translationName, translation]),
        );
        expect([...opened.keys()].sort()).toEqual(['SHP', 'T4', 'VGR']);
        expect(getLibraryNumbering(opened.get('T4'))).toEqual({ plain: true, transcript: false });
        expect(getLibraryNumbering(opened.get('SHP'))).toEqual({ plain: true, transcript: true });
        expect(getLibraryNumbering(opened.get('VGR'))).toEqual({ plain: true, transcript: false });
    });
});
