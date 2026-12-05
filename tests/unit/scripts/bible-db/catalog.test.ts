import { describe, expect, it, vi } from 'vitest';

const entry = (langCode: string, abbreviation: string) => ({
    langCode,
    abbreviation,
    name: abbreviation.toUpperCase(),
    fileName: `bible.${langCode}-${abbreviation}.sqlite`,
    type: 'remote',
});

const version = (langCode: string, abbreviation: string) => ({
    langCode,
    abbreviation,
    name: abbreviation.toUpperCase(),
    fileName: `bible.${langCode}-${abbreviation}.sqlite`,
    source: 'getbible',
    sourceVersionId: abbreviation,
});

const RELEASE_INDEX = [
    entry('en', 'kjv'),
    entry('en', 'asv'),
    entry('fr', 'lsg'),
    entry('fr', 'darby'),
    entry('ua', 'kulish'),
];

describe('scripts/bible-db/catalog insertIntoIndex', () => {
    it('keeps every existing entry and puts a new version after those of its language', async () => {
        const { insertIntoIndex } = await import('../../../../scripts/bible-db/catalog.mjs');

        const index = insertIntoIndex(RELEASE_INDEX, [
            version('fr', 'martin'),
            version('ua', 'ukrogienko'),
        ]);

        expect(index.map((item: { abbreviation: string }) => item.abbreviation)).toEqual([
            'kjv',
            'asv',
            'lsg',
            'darby',
            'martin',
            'kulish',
            'ukrogienko',
        ]);
        expect(index[4]).toEqual(entry('fr', 'martin'));
        expect(index.filter((item: object) => RELEASE_INDEX.includes(item as never))).toEqual(
            RELEASE_INDEX,
        );
    });

    it('places a new language among the others and keeps the order it is given in', async () => {
        const { insertIntoIndex } = await import('../../../../scripts/bible-db/catalog.mjs');

        const index = insertIntoIndex(RELEASE_INDEX, [
            version('fin', 'finnish1776'),
            version('fin', 'pyharaamattu1933'),
            version('zh', 'cus'),
        ]);

        expect(index.map((item: { abbreviation: string }) => item.abbreviation)).toEqual([
            'kjv',
            'asv',
            'finnish1776',
            'pyharaamattu1933',
            'lsg',
            'darby',
            'kulish',
            'cus',
        ]);
    });

    it('leaves the index untouched when nothing is missing', async () => {
        const { insertIntoIndex } = await import('../../../../scripts/bible-db/catalog.mjs');

        expect(insertIntoIndex(RELEASE_INDEX, [])).toEqual(RELEASE_INDEX);
    });
});

describe('scripts/bible-db/catalog findMissingVersions', () => {
    const blueprints = [
        { langCode: 'en', abbreviation: 'kjv', fileName: 'bible.en-kjv.sqlite' },
        { langCode: 'fr', abbreviation: 'martin', fileName: 'bible.fr-martin.sqlite' },
        { langCode: 'ua', abbreviation: 'ukrogienko', fileName: 'bible.ua-ogienko.sqlite' },
        { langCode: 'ja', abbreviation: 'japkougo', fileName: 'bible.ja-kougo.sqlite' },
        { langCode: 'sw', abbreviation: 'swahili', fileName: 'bible.sw-swahili.sqlite' },
    ];

    it('reuses a release file, builds a resolved version and skips the rest', async () => {
        const { findMissingVersions } = await import('../../../../scripts/bible-db/catalog.mjs');
        const onRelease = new Set(['bible.ua-ogienko.sqlite', 'bible.ja-kougo.sqlite']);
        const isOnRelease = vi.fn(async (fileName: string) => onRelease.has(fileName));
        const log = vi.spyOn(console, 'log').mockImplementation(() => {});

        const { toReuse, toBuild } = await findMissingVersions(
            blueprints,
            [version('fr', 'martin'), version('ja', 'japkougo')],
            RELEASE_INDEX,
            isOnRelease,
        );

        expect(toReuse.map((item: { abbreviation: string }) => item.abbreviation)).toEqual([
            'ukrogienko',
            'japkougo',
        ]);
        expect(toBuild).toEqual([version('fr', 'martin')]);
        expect(isOnRelease).not.toHaveBeenCalledWith('bible.en-kjv.sqlite');
        expect(log).toHaveBeenCalledWith(expect.stringContaining('swahili'));
        log.mockRestore();
    });
});

describe('scripts/bible-db/config order', () => {
    it('lists King James and Louis Segond first in their languages', async () => {
        const { VERSION_BLUEPRINTS } = await import('../../../../scripts/bible-db/config.mjs');
        const first = (langCode: string) =>
            VERSION_BLUEPRINTS.find((item: { langCode: string }) => item.langCode === langCode)
                .abbreviation;

        expect(first('en')).toBe('kjv');
        expect(first('fr')).toBe('lsg');
    });

    it('keeps each language together, so the catalogue order is the config order', async () => {
        const { VERSION_BLUEPRINTS } = await import('../../../../scripts/bible-db/config.mjs');
        const languages = VERSION_BLUEPRINTS.map((item: { langCode: string }) => item.langCode);

        expect(
            languages.filter((code: string, index: number) => code !== languages[index - 1]),
        ).toHaveLength(new Set(languages).size);
    });
});
