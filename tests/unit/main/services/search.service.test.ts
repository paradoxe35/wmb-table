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
