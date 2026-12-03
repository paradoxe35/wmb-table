import { cpSync, existsSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import Database from 'better-sqlite3';
import { stepCountIs, streamText } from 'ai';
import { _setBooksDbForTesting } from '@main/database/books-db';
import { parseWmbLink, type BookWmbRef } from '@shared/wmb-link';
import { createTempDir, REAL_BOOK_PACKS_DIR } from '../../helpers/books-fixture';
import {
    callTool,
    createScriptedModel,
    promptToolResults,
    say,
    step,
} from '../../helpers/mock-model';

const { dirs } = vi.hoisted(() => ({ dirs: { root: '' } }));

vi.mock('node:worker_threads', async () => ({
    Worker: (await import('../../helpers/fake-tantivy-worker')).FakeTantivyWorker,
    parentPort: null,
}));
vi.mock('electron', () => ({ app: { isPackaged: false } }));
vi.mock('electron-log', () => ({ default: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock('@main/lib/app-paths', () => ({
    getIndexesDir: () => `${dirs.root}/indexes`,
    getBooksDir: () => `${dirs.root}/books`,
}));
vi.mock('@main/database/repositories/reference.repository', () => ({
    getAllLanguages: () => [],
    getLanguageByCode: () => null,
}));

const PACK_LANGUAGES = ['en', 'fr', 'es'];
const CATALOGUE = resolve(__dirname, '../../../resources/database/books.sqlite');
const hasPacks = PACK_LANGUAGES.every((lang) =>
    existsSync(join(REAL_BOOK_PACKS_DIR, lang, 'index')),
);

const tantivy = await import('@main/services/tantivy.service');
const booksService = await import('@main/services/books/books.service');
const { buildBookTools } = await import('@main/services/ai/tools/book.tools');
const { resolveBookLink } = await import('@shared/book-link-resolution');
const { findSameStone, sermonDatesIn } = await import('@shared/stone-identity');
const { createBookLinkResolver } = await import('@main/services/books/book-link-resolver');
const { withBookCitations } = await import('@main/services/books/book-line-citations');
const { formatBookCitation } = await import('@shared/book-citation');
const { buildBookDocumentIdentity } = await import('@shared/types');
const { formatBookChapterDisplayHeading } = await import('@renderer/lib/book-display');

const catalogue = {
    getBooks: async (lang: string | null) => booksService.getBooks(lang),
    getChapters: async (bookId: number, lang: string) => booksService.getChapters(bookId, lang),
    getChapterContent: (bookId: number, lang: string, chapter: number) =>
        booksService.getChapterContent(bookId, lang, chapter),
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Output = any;

async function readLines(library: string, input: Record<string, unknown>): Promise<Output[]> {
    const tool = buildBookTools(library).getBookContent;
    const output: Output = await tool.execute(tool.inputSchema.parse(input));
    return output.lines;
}

/** The sermons a chapter's own text cites ("[Title - 63-0901E]"): a check made without the Reference list. */
const textDates = new Map<string, Promise<Set<string>>>();

function chapterSermonDates(lang: string, chapter: number): Promise<Set<string>> {
    const key = `${lang}:${chapter}`;
    if (!textDates.has(key)) textDates.set(key, readChapterSermonDates(lang, chapter));
    return textDates.get(key)!;
}

async function readChapterSermonDates(lang: string, chapter: number): Promise<Set<string>> {
    const content = await booksService.getChapterContent(2, lang, chapter);
    return new Set(
        (content?.paragraphs ?? []).flatMap((paragraph) =>
            [...paragraph.content.matchAll(/~\[[^\]]*\]~/g)].flatMap(([marker]) =>
                sermonDatesIn(marker),
            ),
        ),
    );
}

function bookRef(href: string): BookWmbRef {
    const ref = parseWmbLink(href);
    if (ref?.type !== 'book') throw new Error(`not a book link: ${href}`);
    return ref;
}

function resolveLink(href: string, label: string, library: string) {
    return resolveBookLink(bookRef(href), label, library, catalogue);
}

describe.skipIf(!hasPacks)('book links in answers, on the real catalogue and packs', () => {
    beforeAll(async () => {
        temp = createTempDir('wmb-book-links-real-');
        dirs.root = temp.path;
        mkdirSync(join(temp.path, 'indexes'), { recursive: true });
        for (const lang of PACK_LANGUAGES) {
            cpSync(join(REAL_BOOK_PACKS_DIR, lang, 'index'), join(temp.path, 'books', lang), {
                recursive: true,
                filter: (source) => !source.includes('.tantivy-'),
            });
        }
        db = new Database(CATALOGUE, { readonly: true });
        _setBooksDbForTesting(db);
        await tantivy.initializeTantivy();
    });

    afterAll(async () => {
        await tantivy.terminateWorker();
        _setBooksDbForTesting(null);
        db?.close();
        temp?.cleanup();
    });

    let temp: ReturnType<typeof createTempDir>;
    let db: Database.Database;

    it.each(['fr', 'en', 'es'])(
        'keeps a %s link copied from getBookContent, cited as the tool cites it',
        async (library) => {
            const [, line] = await readLines(library, { bookId: 1, chapter: 7, maxLines: 2 });

            await expect(resolveLink(line.wmbUrl, line.citation, library)).resolves.toEqual({
                status: 'resolved',
                href: line.wmbUrl,
                label: line.citation,
            });
        },
    );

    it('resolves every link of a scripted answer that read the books, cited right and wrong', async () => {
        const scripted = createScriptedModel([
            step([callTool('searchBooks', { query: 'Sardes', limit: 3 })]),
            step([callTool('getBookContent', { bookId: 1, chapter: 7, maxLines: 3 })]),
            step([say('placeholder')]),
        ]);
        const result = streamText({
            model: scripted.model,
            prompt: 'Quels sont les points essentiels de l’âge de Sardes selon l’exposé du prophète ?',
            tools: buildBookTools('fr'),
            stopWhen: stepCountIs(3),
        });
        await result.text;
        const read = promptToolResults(scripted.calls[2].prompt).at(-1)!.output as Output;
        const line = (read.value ?? read).lines[1];
        const answer = [
            `[${line.citation}](${line.wmbUrl})`,
            '[An Exposition of the Seven Church Ages, « L’Âge de l’Église de SARDES », p. 89-90](wmb://book/1/fr/13/89)',
            '[p. 91](wmb://book/1/fr/13/91)',
        ].join(' ');

        const links = [...answer.matchAll(/\[(.+?)\]\((wmb:\/\/book\/[^)]+)\)/g)];
        const resolved = await Promise.all(
            links.map(([, label, href]) => resolveLink(href, label, 'fr')),
        );

        expect(resolved).toEqual([
            { status: 'resolved', href: line.wmbUrl, label: line.citation },
            {
                status: 'resolved',
                href: 'wmb://book/1/fr/7',
                label: 'Exposé Des Sept Âges De L’Église, Chapitre 7',
            },
            { status: 'unresolved', reason: 'page-only' },
        ]);
        expect(line.wmbUrl).toMatch(/^wmb:\/\/book\/1\/fr\/7\/\d+$/);
    });

    it('opens Sardis at its start for the link the owner got: chapter 13, an English title, sermon paragraphs as pages', async () => {
        const resolved = await resolveLink(
            'wmb://book/1/fr/13/5',
            'An Exposition of the Seven Church Ages, « L’Âge de l’Église de SARDES », p. 89-90',
            'fr',
        );

        expect(resolved).toEqual({
            status: 'resolved',
            href: 'wmb://book/1/fr/7',
            label: 'Exposé Des Sept Âges De L’Église, Chapitre 7',
        });
    });

    it('finds the chapter from its English title in a French library', async () => {
        const resolved = await resolveLink(
            'wmb://book/1/fr/13',
            'An Exposition of the Seven Church Ages, The Sardisean Church Age, p. 235',
            'fr',
        );
        const [first] = await readLines('fr', { bookId: 1, chapter: 7, maxLines: 1 });

        expect(resolved).toEqual({
            status: 'resolved',
            href: first.wmbUrl,
            label: 'Exposé Des Sept Âges De L’Église, p. 235',
        });
    });

    it('cannot place a page alone when the chapter does not exist', async () => {
        await expect(resolveLink('wmb://book/1/fr/13/91', 'p. 91', 'fr')).resolves.toEqual({
            status: 'unresolved',
            reason: 'page-only',
        });
    });

    it('relabels a valid link from the passage it opens, not from the model text', async () => {
        const lines = await readLines('fr', { bookId: 1, chapter: 7, startLine: 90, maxLines: 1 });

        await expect(
            resolveLink(lines[0].wmbUrl, 'An Exposition of the Seven Church Ages, p. 89-90', 'fr'),
        ).resolves.toMatchObject({ href: lines[0].wmbUrl, label: lines[0].citation });
    });

    it('keeps a page range that starts on the linked line', async () => {
        const lines = await readLines('fr', { bookId: 1, chapter: 7, maxLines: 30 });
        const line = lines.find((candidate) => /^Exposé.*, p\. \d+$/.test(candidate.citation));
        const page = Number(/p\. (\d+)/.exec(line.citation)![1]);

        await expect(
            resolveLink(line.wmbUrl, `Exposé, pp. ${page}–${page + 2}`, 'fr'),
        ).resolves.toMatchObject({
            href: line.wmbUrl,
            label: `Exposé Des Sept Âges De L’Église, pp. ${page}–${page + 2}`,
        });
    });

    it('repairs a line key that is not in the chapter from the cited page', async () => {
        const resolved = await resolveLink(
            'wmb://book/1/fr/7/99999',
            'Exposé Des Sept Âges De L’Église, p. 240',
            'fr',
        );

        expect(resolved).toMatchObject({ label: expect.stringMatching(/p\. 240|pp\. 2\d\d–240/) });
        const lines = await readLines('fr', {
            bookId: 1,
            chapter: 7,
            startLine: bookRef((resolved as { href: string }).href).line,
            maxLines: 1,
        });
        expect(lines[0].content).toContain('[p. 240]');
    });

    it('opens a link in a language without the book at the chapter start in the library edition', async () => {
        await expect(resolveLink('wmb://book/1/xx/7/3', 'p. 243', 'en')).resolves.toEqual({
            status: 'resolved',
            href: 'wmb://book/1/en/7',
            label: 'An Exposition Of The Seven Church Ages, Chapter 7',
        });
    });

    it('gives the PDF export the same repaired link as the chips', async () => {
        await expect(
            createBookLinkResolver('fr')(
                'wmb://book/1/en/13/89',
                'An Exposition of the Seven Church Ages, « L’Âge de l’Église de SARDES », p. 89-90',
            ),
        ).resolves.toEqual({
            status: 'resolved',
            href: 'wmb://book/1/fr/7',
            label: 'Exposé Des Sept Âges De L’Église, Chapitre 7',
        });
    });

    it('repairs the owner’s label on an English link in a French library', async () => {
        await expect(
            resolveLink(
                'wmb://book/1/en/13/89',
                'An Exposition of the Seven Church Ages, « L’Âge de l’Église de SARDES », p. 89-90',
                'fr',
            ),
        ).resolves.toEqual({
            status: 'resolved',
            href: 'wmb://book/1/fr/7',
            label: 'Exposé Des Sept Âges De L’Église, Chapitre 7',
        });
    });

    it.each([
        ['en', 'An Exposition Of The Seven Church Ages, p. 243'],
        ['es', 'Una Exposición De Las Siete Edades De La Iglesia, p. 249'],
    ])(
        'opens a valid %s link in a French library in the French edition, at the chapter start',
        async (lang, label) => {
            await expect(resolveLink(`wmb://book/1/${lang}/7/5`, label, 'fr')).resolves.toEqual({
                status: 'resolved',
                href: 'wmb://book/1/fr/7',
                label: 'Exposé Des Sept Âges De L’Église, Chapitre 7',
            });
        },
    );

    it('keeps a French Stone link whose printed number another Stone shares (101A, 101B)', async () => {
        const [line] = await readLines('fr', { bookId: 2, chapter: 225, maxLines: 1 });
        expect(line.wmbUrl).toBe(`wmb://book/2/fr/225/${line.lineKey}`);

        await expect(resolveLink(line.wmbUrl, line.citation, 'fr')).resolves.toEqual({
            status: 'resolved',
            href: line.wmbUrl,
            label: line.citation,
        });
        await expect(createBookLinkResolver('fr')(line.wmbUrl, line.citation)).resolves.toEqual({
            status: 'resolved',
            href: line.wmbUrl,
            label: line.citation,
        });
    });

    it('maps an English Stone to the French Stone with the same Reference list', async () => {
        const english = booksService.getChapters(2, 'en');
        const french = booksService.getChapters(2, 'fr');
        const stone = english.find(
            (candidate) => findSameStone(candidate, english, french) && candidate.chapter > 100,
        )!;
        const twin = findSameStone(stone, english, french)!;

        await expect(
            resolveLink(`wmb://book/2/en/${stone.chapter}/1`, 'Stone', 'fr'),
        ).resolves.toMatchObject({ status: 'resolved', href: `wmb://book/2/fr/${twin.chapter}` });
    });

    it('opens English Stone 38B, which no French Stone provably matches, in English rather than French 38', async () => {
        const [line] = await readLines('en', { bookId: 2, chapter: 37, maxLines: 1 });

        await expect(resolveLink(line.wmbUrl, line.citation, 'fr')).resolves.toEqual({
            status: 'resolved',
            href: line.wmbUrl,
            label: line.citation,
        });
    });

    it('opens an English Stone with no provable French twin in English, its text being installed', async () => {
        const english = booksService.getChapters(2, 'en');
        const french = booksService.getChapters(2, 'fr');
        const loner = english.find((stone) => !findSameStone(stone, english, french))!;
        const [line] = await readLines('en', { bookId: 2, chapter: loner.chapter, maxLines: 1 });

        await expect(resolveLink(line.wmbUrl, line.citation, 'fr')).resolves.toEqual({
            status: 'resolved',
            href: line.wmbUrl,
            label: line.citation,
        });
    });

    it('never sends a French Stone number the French edition lacks to the English Stone of that number', async () => {
        const french = booksService.getChapters(2, 'fr');
        const missing = booksService
            .getChapters(2, 'en')
            .find((stone) => !french.some((candidate) => candidate.label === stone.label))!;

        await expect(
            resolveLink(
                'wmb://book/2/fr/9999/1',
                `Pierre de Construction Spirituelle n° ${missing.label}`,
                'fr',
            ),
        ).resolves.toEqual({ status: 'unresolved', reason: 'chapter' });
    });

    it.each([
        ['n° 132B', 133],
        ['No. 132A', 132],
        ['n° 101', 101],
    ])('reads the Stone %s with its letter from a label', async (cited, chapter) => {
        await expect(
            resolveLink('wmb://book/2/en/9999/1', `Spiritual Building Stone ${cited}`, 'en'),
        ).resolves.toMatchObject({ href: `wmb://book/2/en/${chapter}` });
    });

    it('does not guess between two Stones printed with the same number', async () => {
        await expect(
            resolveLink(
                'wmb://book/2/fr/9999/1',
                'Pierre de Construction Spirituelle n° 101',
                'fr',
            ),
        ).resolves.toEqual({ status: 'unresolved', reason: 'chapter' });
    });

    it.each([
        ['fr', 224, 'Pierre de Construction Spirituelle n° 101A'],
        ['fr', 225, 'Pierre de Construction Spirituelle n° 101B'],
        ['fr', 38, 'Pierre de Construction Spirituelle n° 38A'],
        ['en', 37, 'Spiritual Building Stone No. 38B'],
        ['en', 132, 'Spiritual Building Stone No. 132A'],
        ['es', 38, 'Bloque Espiritual n.º 38A'],
        ['en', 62, 'Spiritual Building Stone No. 62'],
    ])(
        'cites the %s Stone at index %i with its letter, as its tab and header show it',
        async (lang, chapter, stone) => {
            const summary = booksService.getChapters(2, lang).find((c) => c.chapter === chapter)!;
            const book = booksService.getBookInfo(2, lang)!;
            const [line] = await readLines(lang, { bookId: 2, chapter, maxLines: 1 });
            const [listed] = await withBookCitations([{ lineIndex: line.lineKey }], (item) => ({
                identity: buildBookDocumentIdentity(2, chapter, lang),
                lineIndex: item.lineIndex,
            }));

            expect(stone.endsWith(summary.label)).toBe(true);
            expect(formatBookChapterDisplayHeading(book, summary)).toBe(stone);
            expect(line.citation.startsWith(stone)).toBe(true);
            expect(stone.endsWith(formatBookCitation(listed.bookCitation!))).toBe(true);
            await expect(
                resolveLink(`wmb://book/2/${lang}/9999/1`, line.citation, lang),
            ).resolves.toEqual({
                status: 'resolved',
                href: `wmb://book/2/${lang}/${chapter}`,
                label: stone,
            });
        },
    );

    it('still opens a linked Stone cited without its letter, and cites it with the letter', async () => {
        await expect(
            resolveLink('wmb://book/2/fr/225/1', 'Pierre de Construction Spirituelle n° 101', 'fr'),
        ).resolves.toMatchObject({
            status: 'resolved',
            href: 'wmb://book/2/fr/225/1',
            label: expect.stringMatching(/^Pierre de Construction Spirituelle n° 101B\b/),
        });
    });

    it.each([
        ['en', 'Spiritual Building Stone No. 38'],
        ['en', 'Spiritual Building Stone No. 132'],
        ['es', 'Bloque Espiritual n.º 132'],
    ])(
        'does not guess a %s Stone from a number two lettered Stones share: %s',
        async (lang, label) => {
            await expect(resolveLink(`wmb://book/2/${lang}/9999/1`, label, lang)).resolves.toEqual({
                status: 'unresolved',
                reason: 'chapter',
            });
        },
    );

    it('does not take a Tamil label for the Introduction, whose title is the book title', async () => {
        const [book] = booksService.getBooks('ta').filter((candidate) => candidate.bookId === 1);

        await expect(
            resolveLink('wmb://book/1/ta/99/1', `${book.title}, p. 120`, 'ta'),
        ).resolves.toEqual({ status: 'unresolved', reason: 'page-only' });
    });

    it('maps every Stone it can between the English, French and Spanish editions onto the Stone whose text cites the most of the same sermons', async () => {
        const mismatches: string[] = [];
        let mapped = 0;
        for (const [from, to] of [
            ['en', 'fr'],
            ['en', 'es'],
            ['fr', 'es'],
            ['fr', 'en'],
        ]) {
            const source = booksService.getChapters(2, from);
            const target = booksService.getChapters(2, to);
            const targetTexts = new Map(
                await Promise.all(
                    target.map(
                        async (stone) =>
                            [stone.chapter, await chapterSermonDates(to, stone.chapter)] as const,
                    ),
                ),
            );
            for (const stone of source) {
                const twin = findSameStone(stone, source, target);
                if (!twin) continue;
                mapped += 1;
                const own = await chapterSermonDates(from, stone.chapter);
                if (own.size === 0) continue;
                const overlap = (dates: Set<string>) =>
                    [...own].filter((date) => dates.has(date)).length /
                    new Set([...own, ...dates]).size;
                const best = Math.max(...[...targetTexts.values()].map(overlap));
                if (overlap(targetTexts.get(twin.chapter)!) < best || best === 0) {
                    mismatches.push(`${from}/${stone.chapter} -> ${to}/${twin.chapter}`);
                }
            }
        }

        expect(mapped).toBeGreaterThan(300);
        expect(mismatches).toEqual([]);
    }, 120_000);

    it('repairs a Spanish line key from the ¶ number the edition prints', async () => {
        const lines = await readLines('es', { bookId: 1, chapter: 3, maxLines: 50 });
        const numbered = lines.filter((candidate) => candidate.citation.includes('¶'));
        const line = numbered[numbered.length - 1];

        await expect(resolveLink('wmb://book/1/es/3/99999', line.citation, 'es')).resolves.toEqual({
            status: 'resolved',
            href: line.wmbUrl,
            label: line.citation,
        });
    });

    it.each([
        ['fr', 'Pierre de Construction Spirituelle'],
        ['en', 'Spiritual Building Stone'],
    ])(
        'cites a %s Building Stone with its number and footnote source',
        async (library, chapterName) => {
            const [line] = await readLines(library, { bookId: 2, chapter: 5, maxLines: 1 });

            const resolved = await resolveLink(line.wmbUrl, 'whatever', library);

            expect(resolved).toEqual({
                status: 'resolved',
                href: line.wmbUrl,
                label: line.citation,
            });
            expect(line.citation).toContain(chapterName);
        },
    );

    it('finds a Building Stone from its number when the chapter key is wrong', async () => {
        const chapters = booksService.getChapters(2, 'en');
        const stone = chapters[61];
        const displayNumber = stone.pdf?.displayNumber ?? stone.label;

        const resolved = await resolveLink(
            'wmb://book/2/en/9999/1',
            `Spiritual Building Stone No. ${displayNumber}, [1]`,
            'en',
        );

        expect(resolved).toMatchObject({
            status: 'resolved',
            href: `wmb://book/2/en/${stone.chapter}`,
            label: `Spiritual Building Stone No. ${displayNumber}`,
        });
    });

    it('keeps an English fallback Building Stone link in an Afrikaans library', async () => {
        const [line] = await readLines('af', { bookId: 2, chapter: 5, maxLines: 1 });
        expect(line.wmbUrl).toMatch(/^wmb:\/\/book\/2\/en\/5\//);

        await expect(resolveLink(line.wmbUrl, line.citation, 'af')).resolves.toEqual({
            status: 'resolved',
            href: line.wmbUrl,
            label: line.citation,
        });
    });

    it('moves a Building Stone link written in the library language to the English fallback', async () => {
        const stone = booksService.getChapters(2, 'en')[5];
        const displayNumber = stone.pdf?.displayNumber ?? stone.label;

        await expect(
            resolveLink('wmb://book/2/af/5/1', `Building Stone No. ${displayNumber}`, 'af'),
        ).resolves.toEqual({
            status: 'resolved',
            href: `wmb://book/2/en/${stone.chapter}`,
            label: `Spiritual Building Stone No. ${displayNumber}`,
        });
    });

    it('cites the Spanish Church Ages with the paragraph number the edition prints', async () => {
        const lines = await readLines('es', { bookId: 1, chapter: 3, maxLines: 50 });
        const line = lines.find((candidate) => candidate.citation.includes('¶'));
        expect(line.citation).toMatch(
            /^Una Exposición De Las Siete Edades De La Iglesia, ¶ \d+ \(pp?\. /,
        );

        await expect(resolveLink(line.wmbUrl, 'Una Exposición', 'es')).resolves.toMatchObject({
            label: line.citation,
        });
    });
});
