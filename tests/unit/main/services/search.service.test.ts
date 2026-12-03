import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { SearchMode } from '@shared/types';
import { createTempDir } from '../../../helpers/books-fixture';
import { writeSermonIndex, type SermonLineFixture } from '../../../helpers/sermon-index-fixture';

const { dirs } = vi.hoisted(() => ({ dirs: { root: '' } }));

vi.mock('node:worker_threads', async () => ({
    Worker: (await import('../../../helpers/fake-tantivy-worker')).FakeTantivyWorker,
    parentPort: null,
}));
vi.mock('electron', () => ({ app: { isPackaged: false } }));
vi.mock('electron-log', () => ({ default: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock('@main/lib/app-paths', () => ({
    getIndexesDir: () => `${dirs.root}/indexes`,
    getBooksDir: () => `${dirs.root}/books`,
}));
vi.mock('@main/database/repositories/reference.repository', () => ({
    getAllLanguages: () => [
        { code: 'fr', title: 'French' },
        { code: 'en', title: 'English' },
    ],
    getLanguageByCode: (code: string) => ({ code, title: code === 'fr' ? 'French' : 'English' }),
    tantivyDatesToSermonIds: (dates: number[]) =>
        new Map(dates.map((date) => [date, [`sermon-${date}`]])),
}));
vi.mock('@main/services/reference-data.service', () => ({
    getSermonMeta: (_translationId: number, _langCode: string, sermonId: string) => ({
        title: sermonId,
    }),
}));

const FR_LINES: SermonLineFixture[] = [
    { sermonDate: 630318, paragraphIndex: 1, content: 'Le Saint, l’Esprit de vérité, est venu.' },
    { sermonDate: 630318, paragraphIndex: 1, content: 'Puis le Saint-Esprit est descendu.' },
    {
        sermonDate: 630318,
        paragraphIndex: 2,
        content: 'La grâce et la paix vous soient données de la part de Dieu.',
    },
    {
        sermonDate: 630319,
        paragraphIndex: 1,
        content: 'C’est la grâce de Dieu qui sauve, la grâce de Dieu seule!',
    },
    {
        sermonDate: 630319,
        paragraphIndex: 2,
        content:
            'Il est parfait par la justification, la sanctification, le baptême du Saint-Esprit.',
    },
    { sermonDate: 630320, paragraphIndex: 1, content: 'J’aime l’église du Seigneur.' },
    { sermonDate: 630320, paragraphIndex: 2, content: 'Voici l’Agneau de Dieu, qui ôte le péché.' },
];

const EN_LINES: SermonLineFixture[] = [
    { sermonDate: 650718, paragraphIndex: 1, content: 'Behold the Lamb of God, the Son of man.' },
    {
        sermonDate: 650718,
        paragraphIndex: 2,
        content: 'The Lamb was slain, and the Son of God rose again.',
    },
    { sermonDate: 650719, paragraphIndex: 1, content: 'The Revelation of Jesus Christ is opened.' },
    { sermonDate: 470301, paragraphIndex: 1, content: 'Hebrews 11, he said:' },
    {
        sermonDate: 470301,
        paragraphIndex: 1,
        content:
            '^Now faith is the substance of things^ ^hoped for.^ ~[Congregation says, “^Amen^.”—Ed.]~',
    },
];

const tantivy = await import('@main/services/tantivy.service');
const { searchSermons } = await import('@main/services/search.service');

let temp: ReturnType<typeof createTempDir>;

beforeAll(async () => {
    temp = createTempDir('wmb-sermon-search-');
    dirs.root = temp.path;
    writeSermonIndex(join(temp.path, 'indexes', 'fr'), 'fr', 'french', 1, FR_LINES);
    writeSermonIndex(join(temp.path, 'indexes', 'en'), 'en', 'english', 2, EN_LINES);
    await tantivy.initializeTantivy();
});

afterAll(async () => {
    await tantivy.terminateWorker();
    temp.cleanup();
});

async function markedParagraphs(langCode: string, query: string, mode: SearchMode) {
    const result = await searchSermons({ langCode, query, mode, limit: 20, offset: 0 });
    const marked = new Map<string, string[]>();
    for (const match of result.matches) {
        for (const snippet of match.snippets) {
            marked.set(
                `${match.tantivySermonDate}:${snippet.paragraphIndex}`,
                snippet.highlights.map((range) => snippet.snippet.slice(range.start, range.end)),
            );
        }
    }
    return marked;
}

describe('searchSermons highlights in exact mode', () => {
    it('marks the phrase where its words follow one another, not where they lie apart', async () => {
        const marked = await markedParagraphs('fr', 'saint esprit', 'exact');
        expect(marked.get('630318:1')).toEqual(['Saint-Esprit']);
        expect(marked.get('630319:2')).toEqual(['Saint-Esprit']);
    });

    it('marks every adjacent occurrence and nothing in between', async () => {
        const marked = await markedParagraphs('fr', 'grâce de dieu', 'exact');
        expect(marked.get('630319:1')).toEqual(['grâce de Dieu', 'grâce de Dieu']);
    });

    it('falls back to the separate words when the phrase only matched with words between', async () => {
        const marked = await markedParagraphs('fr', 'grâce de dieu', 'exact');
        expect(marked.get('630318:2')?.length).toBeGreaterThan(0);
    });

    it('reads a straight apostrophe in the query as the curly one in the text', async () => {
        const marked = await markedParagraphs('fr', "l'église du seigneur", 'exact');
        expect(marked.get('630320:1')).toEqual(['l’église du Seigneur']);
    });

    it('keeps a phrase whole across a comma between its words', async () => {
        const marked = await markedParagraphs('fr', 'Agneau de Dieu qui', 'exact');
        expect(marked.get('630320:2')).toEqual(['Agneau de Dieu, qui']);
    });

    it('marks an English phrase only where it is adjacent', async () => {
        const marked = await markedParagraphs('en', 'son of god', 'exact');
        expect(marked.get('650718:2')).toEqual(['Son of God']);
        const lamb = await markedParagraphs('en', 'lamb of god', 'exact');
        expect(lamb.get('650718:1')).toEqual(['Lamb of God']);
    });
});

describe('searchSermons highlights for typo matches', () => {
    it('marks the word a misspelt query found', async () => {
        const marked = await markedParagraphs('fr', 'sanctifcation', 'all');
        expect(marked.get('630319:2')).toEqual(['sanctification']);
        const english = await markedParagraphs('en', 'revelaton', 'all');
        expect(english.get('650719:1')).toEqual(['Revelation']);
    });

    it('marks the typo match beside an exactly spelt word', async () => {
        const marked = await markedParagraphs('fr', 'sanctifcation baptême', 'any');
        expect(marked.get('630319:2')).toEqual(['sanctification', 'baptême']);
    });

    it('marks a typo in a one-word exact query', async () => {
        const marked = await markedParagraphs('fr', 'sanctifcation', 'exact');
        expect(marked.get('630319:2')).toEqual(['sanctification']);
    });
});

describe('searchSermons snippets of marked-up paragraphs', () => {
    async function findSnippet(query: string, mode: SearchMode) {
        const result = await searchSermons({ langCode: 'en', query, mode, limit: 20, offset: 0 });
        const snippet = result.matches.find((match) => match.tantivySermonDate === 470301)
            ?.snippets[0];
        if (!snippet) throw new Error(`no snippet for "${query}"`);
        return {
            text: snippet.snippet,
            marked: snippet.highlights.map((range) =>
                snippet.snippet.slice(range.start, range.end),
            ),
        };
    }

    it('shows the paragraph without its markup', async () => {
        const { text } = await findSnippet('substance', 'all');
        expect(text).toBe(
            'Hebrews 11, he said:\nNow faith is the substance of things hoped for. [Congregation says, “Amen.”—Ed.]',
        );
    });

    it('marks the words found, on the shown text', async () => {
        expect((await findSnippet('substance', 'all')).marked).toEqual(['substance']);
        expect((await findSnippet('things hoped', 'exact')).marked).toEqual(['things hoped']);
        expect((await findSnippet('congregation amen', 'all')).marked).toEqual([
            'Congregation',
            'Amen',
        ]);
    });
});
