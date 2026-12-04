import { existsSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTempDir, EN_BOOK_LINES, writeBookIndex } from '../../../helpers/books-fixture';
import { writeSermonIndex } from '../../../helpers/sermon-index-fixture';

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
}));

const tantivy = await import('@main/services/tantivy.service');
const { hasSermonContent, hasIndexedSermons } = await import('@main/services/sermon-coverage');

const COMMUNION = -127958400000;
const RESURRECTION = -301593600000;
const SHP = 2;
const VGR = 3;
const UNATTRIBUTED = 4;

let temp: ReturnType<typeof createTempDir>;

let packCount = 0;

/**
 * Writes the pack beside the installed one and moves it into place, as a download does: Tantivy
 * can still be tidying the files of the index it just wrote, so the folder is never deleted here.
 */
function writeFrenchPack(translationIds: number[]): void {
    const dir = join(temp.path, 'indexes', 'fr');
    const next = join(temp.path, `fr-next-${++packCount}`);
    rmSync(next, { recursive: true, force: true });
    writeSermonIndex(
        next,
        'fr',
        'french',
        SHP,
        translationIds.flatMap((translationId) => [
            { sermonDate: COMMUNION, paragraphIndex: 1, content: 'La communion', translationId },
            { sermonDate: COMMUNION, paragraphIndex: 2, content: 'Le repas', translationId },
        ]),
    );
    if (existsSync(dir)) renameSync(dir, join(temp.path, `fr-old-${packCount}`));
    renameSync(next, dir);
}

beforeAll(() => {
    temp = createTempDir('wmb-sermon-coverage-');
    dirs.root = temp.path;
    // A book index has no translation_id field, like an index too old to be scanned.
    writeBookIndex(join(temp.path, 'indexes', 'en'), 'en', 'english', EN_BOOK_LINES);
});

beforeEach(async () => {
    await tantivy.terminateWorker();
    writeFrenchPack([SHP, VGR]);
    await tantivy.initializeTantivy();
});

afterAll(async () => {
    await tantivy.terminateWorker();
    temp.cleanup();
});

describe('tantivy.service sermon coverage', () => {
    it('lists which translations of which sermons the installed index has text for', () => {
        expect(hasSermonContent('fr', SHP, COMMUNION)).toBe(true);
        expect(hasSermonContent('fr', VGR, COMMUNION)).toBe(true);
        expect(hasSermonContent('fr', UNATTRIBUTED, COMMUNION)).toBe(false);
        expect(hasSermonContent('fr', SHP, RESURRECTION)).toBe(false);
    });

    it('treats an index it cannot scan as complete', () => {
        expect(hasIndexedSermons('en')).toBe(false);
        expect(hasSermonContent('en', 0, COMMUNION)).toBe(true);
    });

    it('reads the coverage again when an updated pack replaces the index', async () => {
        await tantivy.replaceIndex('fr', async () => writeFrenchPack([SHP, VGR, UNATTRIBUTED]));

        expect(hasSermonContent('fr', UNATTRIBUTED, COMMUNION)).toBe(true);
        const paragraphs = await tantivy.getSermonParagraphs('fr', UNATTRIBUTED, COMMUNION);
        expect(paragraphs.map((paragraph) => paragraph.content)).toEqual([
            'La communion',
            'Le repas',
        ]);
    });

    it('lets no read open the old pack while it is replaced, and lists the new one after', async () => {
        const events: string[] = [];
        // Queued before the swap: it reads the old pack, which has no T4 text.
        const readBefore = tantivy.getSermonParagraphs('fr', UNATTRIBUTED, COMMUNION);
        let readDuring: Promise<unknown> = Promise.resolve();

        const replaced = tantivy.replaceIndex('fr', async () => {
            events.push('swap start');
            readDuring = tantivy
                .getSermonParagraphs('fr', UNATTRIBUTED, COMMUNION)
                .then((paragraphs) => events.push(`read during swap: ${paragraphs.length}`));
            await new Promise((resolve) => setTimeout(resolve, 20));
            writeFrenchPack([SHP, VGR, UNATTRIBUTED]);
            events.push('swap end');
        });

        const [before] = await Promise.all([readBefore, replaced]);
        await readDuring;

        expect(before).toEqual([]);
        expect(events).toEqual(['swap start', 'swap end', 'read during swap: 2']);
        expect(hasIndexedSermons('fr')).toBe(true);
        expect(hasSermonContent('fr', UNATTRIBUTED, COMMUNION)).toBe(true);
    });

    it('lists the index again each time it is opened', async () => {
        await tantivy.getSermonParagraphs('en', 0, COMMUNION).catch(() => []);
        writeFrenchPack([SHP, VGR, UNATTRIBUTED]);
        await tantivy.getSermonParagraphs('fr', SHP, COMMUNION);

        expect(hasSermonContent('fr', UNATTRIBUTED, COMMUNION)).toBe(true);
    });

    it('keeps the coverage of a language when another index is loaded in its place', async () => {
        await tantivy.getSermonParagraphs('en', 0, COMMUNION).catch(() => []);
        await tantivy.getSermonParagraphs('fr', SHP, COMMUNION);

        expect(hasSermonContent('fr', UNATTRIBUTED, COMMUNION)).toBe(false);
        expect(hasSermonContent('fr', SHP, COMMUNION)).toBe(true);
    });
});
