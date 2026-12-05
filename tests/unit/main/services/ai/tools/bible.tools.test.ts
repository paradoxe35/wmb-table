import { beforeEach, describe, expect, it, vi } from 'vitest';

const getInstalledLanguagesMock = vi.fn(() => ['fr', 'en']);
const getAvailableVersionsMock = vi.fn();
const resolveBibleVersionMock = vi.fn();
const getBibleLanguageMock = vi.fn((languageCode: string) => languageCode);
const getPassageMock = vi.fn();
const searchVersesMock = vi.fn();
const subjectExistsMock = vi.fn(() => true);
const createSubjectItemMock = vi.fn(() => ({ id: 'item-1' }));

vi.mock('@main/services/tantivy.service', () => ({
    getInstalledLanguages: getInstalledLanguagesMock,
}));

vi.mock('@main/database/repositories/subjects.repository', () => ({
    exists: subjectExistsMock,
    createItem: createSubjectItemMock,
}));

vi.mock('@main/database/repositories/ai-bible.repository', () => ({
    getAvailableVersions: getAvailableVersionsMock,
    getBibleLanguage: getBibleLanguageMock,
    resolveBibleVersion: resolveBibleVersionMock,
    getPassage: getPassageMock,
    searchVerses: searchVersesMock,
}));

describe('bible.tools', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        getInstalledLanguagesMock.mockReturnValue(['fr', 'en']);
        subjectExistsMock.mockReturnValue(true);
        createSubjectItemMock.mockReturnValue({ id: 'item-1' });
        getBibleLanguageMock.mockImplementation((languageCode: string) => languageCode);
    });

    describe('the default Bible language', () => {
        beforeEach(() => {
            getBibleLanguageMock.mockImplementation((languageCode: string) =>
                languageCode === 'sw' ? 'en' : languageCode,
            );
            getAvailableVersionsMock.mockReturnValue([]);
            resolveBibleVersionMock.mockReturnValue(null);
        });

        it('lists the English versions for a library language without a Bible', async () => {
            const { buildBibleTools } = await import('@main/services/ai/tools/bible.tools');
            await buildBibleTools('sw').getBibleVersions.execute({});

            expect(getAvailableVersionsMock).toHaveBeenCalledWith('en');
        });

        it('reads English for a library language without a Bible', async () => {
            const { buildBibleTools } = await import('@main/services/ai/tools/bible.tools');
            await buildBibleTools('sw').getBiblePassage.execute({ bookCode: '43N', chapter: '3' });

            expect(resolveBibleVersionMock).toHaveBeenCalledWith(undefined, 'en');
        });

        it('keeps a language the model asks for', async () => {
            const { buildBibleTools } = await import('@main/services/ai/tools/bible.tools');
            await buildBibleTools('sw').getBiblePassage.execute({
                bookCode: '43N',
                chapter: '3',
                languageCode: 'sw',
            });

            expect(resolveBibleVersionMock).toHaveBeenCalledWith(undefined, 'sw');
        });

        it('reads nothing at build time, before the database is open', async () => {
            const { buildBibleTools } = await import('@main/services/ai/tools/bible.tools');
            buildBibleTools('sw');

            expect(getBibleLanguageMock).not.toHaveBeenCalled();
        });
    });

    it('returns only clean bible version fields', async () => {
        getAvailableVersionsMock.mockReturnValue([
            {
                abbreviation: 'lsg',
                languageCode: 'fr',
                name: 'Louis Segond',
                type: 'local',
                fileName: 'bible.fr-lsg.sqlite',
            },
        ]);

        const { buildBibleTools } = await import('@main/services/ai/tools/bible.tools');
        const tools = buildBibleTools('fr');
        const result = (await tools.getBibleVersions.execute({ languageCode: 'fr' })) as Array<{
            bibleVersionAbbreviation: string;
            languageCode: string;
            name: string;
            type?: string;
            fileName?: string;
        }>;

        expect(result).toEqual([
            {
                bibleVersionAbbreviation: 'lsg',
                languageCode: 'fr',
                name: 'Louis Segond',
            },
        ]);
        expect(result[0]).not.toHaveProperty('type');
        expect(result[0]).not.toHaveProperty('fileName');
    });

    it('returns a clean passage response with exact wmb link fields', async () => {
        resolveBibleVersionMock.mockReturnValue({
            abbreviation: 'lsg',
            languageCode: 'fr',
            name: 'Louis Segond',
        });
        getPassageMock.mockReturnValue([
            {
                id: 'verse-1',
                bookName: 'Jean',
                book: '43N',
                testament: 'N',
                chapter: '3',
                verse: '16',
                content: 'Car Dieu a tant aime le monde...',
            },
            {
                id: 'verse-2',
                bookName: 'Jean',
                book: '43N',
                testament: 'N',
                chapter: '3',
                verse: '17',
                content: 'Dieu, en effet, n a pas envoye...',
            },
        ]);

        const { buildBibleTools } = await import('@main/services/ai/tools/bible.tools');
        const tools = buildBibleTools('fr');
        const result = (await tools.getBiblePassage.execute({
            bookCode: '43N',
            chapter: '3',
            fromVerse: '16',
            toVerse: '17',
        })) as {
            bookCode: string;
            bookName: string;
            chapter: string;
            fromVerse: string;
            toVerse: string;
            bibleVersionAbbreviation: string;
            verseCount: number;
            verses: Array<Record<string, unknown>>;
        };

        expect(result).toEqual({
            bookCode: '43N',
            bookName: 'Jean',
            chapter: '3',
            fromVerse: '16',
            toVerse: '17',
            bibleVersionAbbreviation: 'lsg',
            verseCount: 2,
            verses: [
                {
                    bookCode: '43N',
                    bookName: 'Jean',
                    chapter: '3',
                    verse: '16',
                    testament: 'N',
                    bibleVersionAbbreviation: 'lsg',
                    content: 'Car Dieu a tant aime le monde...',
                    wmbUrl: 'wmb://bible/43N/3/16/lsg/Jean',
                },
                {
                    bookCode: '43N',
                    bookName: 'Jean',
                    chapter: '3',
                    verse: '17',
                    testament: 'N',
                    bibleVersionAbbreviation: 'lsg',
                    content: 'Dieu, en effet, n a pas envoye...',
                    wmbUrl: 'wmb://bible/43N/3/17/lsg/Jean',
                },
            ],
        });
        expect(result.verses[0]).not.toHaveProperty('book');
        expect(result.verses[0]).not.toHaveProperty('id');
    });

    describe('the field names a model carries over from a result', () => {
        /** The four payloads that failed in production, named the way results name them. */
        const CARRIED_FORWARD = [
            { bookCode: '46N', chapter: '7', fromVerse: '10', toVerse: '16' },
            { bookCode: '43N', chapter: '3', fromVerse: '3', toVerse: '5' },
            { bookCode: '60N', chapter: '1', fromVerse: '23', toVerse: '25' },
            { bookCode: '45N', chapter: '10', fromVerse: '9', toVerse: '10' },
        ];

        beforeEach(() => {
            resolveBibleVersionMock.mockReturnValue({
                abbreviation: 'lsg',
                languageCode: 'fr',
                name: 'Louis Segond',
            });
            getPassageMock.mockImplementation((input: { book: string }) => [
                {
                    id: 'verse-1',
                    bookName: 'Jean',
                    book: input.book,
                    testament: 'N',
                    chapter: '3',
                    verse: '16',
                    content: 'Car Dieu a tant aime le monde...',
                },
            ]);
        });

        it.each(CARRIED_FORWARD)('reads $bookCode $chapter', async (input) => {
            const { buildBibleTools } = await import('@main/services/ai/tools/bible.tools');
            const tools = buildBibleTools('fr');

            const result = (await tools.getBiblePassage.execute({
                ...input,
                bibleVersionAbbreviation: 'lsg',
                languageCode: 'fr',
            })) as { error?: string; verseCount?: number };

            expect(result.error).toBeUndefined();
            expect(result.verseCount).toBe(1);
            expect(getPassageMock).toHaveBeenCalledWith(
                expect.objectContaining({ book: input.bookCode }),
            );
        });

        it('resolves a book name passed as the code, for a cold lookup', async () => {
            const { buildBibleTools } = await import('@main/services/ai/tools/bible.tools');
            const tools = buildBibleTools('fr');

            await tools.getBiblePassage.execute({ bookCode: '1 Pierre', chapter: '1' });

            expect(getPassageMock).toHaveBeenCalledWith(
                expect.objectContaining({ book: '1 Pierre' }),
            );
        });

        it('honours the version a verse result named, instead of the default', async () => {
            const { buildBibleTools } = await import('@main/services/ai/tools/bible.tools');
            const tools = buildBibleTools('fr', 'lsg');

            await tools.getBiblePassage.execute({
                bookCode: '43N',
                chapter: '3',
                bibleVersionAbbreviation: 'kjv',
            });

            expect(resolveBibleVersionMock).toHaveBeenCalledWith('kjv', 'fr');
        });

        it('honours that version when searching too', async () => {
            searchVersesMock.mockReturnValue({
                end: true,
                itemsPerPage: 10,
                query: 'la foi',
                pageNumber: 1,
                total: 0,
                data: [],
            });
            const { buildBibleTools } = await import('@main/services/ai/tools/bible.tools');
            const tools = buildBibleTools('fr', 'lsg');

            await tools.searchBible.execute({
                query: 'la foi',
                bibleVersionAbbreviation: 'kjv',
            });

            expect(resolveBibleVersionMock).toHaveBeenCalledWith('kjv', 'fr');
        });
    });

    it('returns a clean bible search response without repository wrapper fields', async () => {
        resolveBibleVersionMock.mockReturnValue({
            abbreviation: 'kjv',
            languageCode: 'en',
            name: 'King James Version',
        });
        searchVersesMock.mockReturnValue({
            end: false,
            itemsPerPage: 10,
            query: 'love',
            pageNumber: 1,
            total: 2,
            data: [
                {
                    item: {
                        id: 'verse-1',
                        bookName: 'John',
                        book: '43N',
                        testament: 'N',
                        chapter: '3',
                        verse: '16',
                        content: 'For God so loved the world...',
                    },
                    matches: [{ text: 'loved' }],
                    refIndex: 0,
                },
                {
                    item: {
                        id: 'verse-2',
                        bookName: '1 John',
                        book: '62N',
                        testament: 'N',
                        chapter: '4',
                        verse: '8',
                        content: 'God is love.',
                    },
                    matches: [{ text: 'love' }],
                    refIndex: 1,
                },
            ],
        });

        const { buildBibleTools } = await import('@main/services/ai/tools/bible.tools');
        const tools = buildBibleTools('en');
        const result = (await tools.searchBible.execute({
            query: 'love',
            languageCode: 'en',
            limit: 10,
        })) as Record<string, unknown>;

        expect(result).toEqual({
            query: 'love',
            bibleVersionAbbreviation: 'kjv',
            total: 2,
            returned: 2,
            hasMore: false,
            results: [
                {
                    bookCode: '43N',
                    bookName: 'John',
                    chapter: '3',
                    verse: '16',
                    testament: 'N',
                    bibleVersionAbbreviation: 'kjv',
                    content: 'For God so loved the world...',
                    wmbUrl: 'wmb://bible/43N/3/16/kjv/John',
                },
                {
                    bookCode: '62N',
                    bookName: '1 John',
                    chapter: '4',
                    verse: '8',
                    testament: 'N',
                    bibleVersionAbbreviation: 'kjv',
                    content: 'God is love.',
                    wmbUrl: 'wmb://bible/62N/4/8/kjv/1%20John',
                },
            ],
        });
        expect(result).not.toHaveProperty('data');
        expect(result).not.toHaveProperty('itemsPerPage');
        expect(result).not.toHaveProperty('pageNumber');
        expect(result).not.toHaveProperty('end');
    });

    describe('searchBible pagination', () => {
        function mockVersePage(total: number, returned: number) {
            resolveBibleVersionMock.mockReturnValue({
                abbreviation: 'kjv',
                languageCode: 'en',
                name: 'King James Version',
            });
            searchVersesMock.mockReturnValue({
                end: false,
                itemsPerPage: returned,
                query: 'love',
                pageNumber: 1,
                total,
                data: Array.from({ length: returned }, (_, index) => ({
                    item: {
                        id: `verse-${index}`,
                        bookName: 'John',
                        book: '43N',
                        testament: 'N',
                        chapter: '3',
                        verse: String(index + 1),
                        content: 'For God so loved the world...',
                    },
                    matches: [],
                    refIndex: index,
                })),
            });
        }

        it('returns a cursor when more verses remain', async () => {
            mockVersePage(50, 2);

            const { buildBibleTools } = await import('@main/services/ai/tools/bible.tools');
            const tools = buildBibleTools('en');
            const result = (await tools.searchBible.execute({
                query: 'love',
                languageCode: 'en',
                limit: 2,
            })) as { hasMore: boolean; nextCursor?: string };

            expect(result.hasMore).toBe(true);
            expect(typeof result.nextCursor).toBe('string');
        });

        it('continues from the cursor offset', async () => {
            mockVersePage(50, 2);

            const { buildBibleTools } = await import('@main/services/ai/tools/bible.tools');
            const tools = buildBibleTools('en');
            const first = (await tools.searchBible.execute({
                query: 'love',
                languageCode: 'en',
                limit: 2,
            })) as { nextCursor?: string };

            await tools.searchBible.execute({ cursor: first.nextCursor });

            expect(searchVersesMock).toHaveBeenLastCalledWith(
                expect.objectContaining({ query: 'love', limit: 2, offset: 2 }),
            );
        });

        it('omits the cursor on the last page', async () => {
            mockVersePage(2, 2);

            const { buildBibleTools } = await import('@main/services/ai/tools/bible.tools');
            const tools = buildBibleTools('en');
            const result = (await tools.searchBible.execute({
                query: 'love',
                languageCode: 'en',
                limit: 2,
            })) as { hasMore: boolean; nextCursor?: string };

            expect(result.hasMore).toBe(false);
            expect(result.nextCursor).toBeUndefined();
        });

        it('rejects a cursor that contradicts the explicit query', async () => {
            mockVersePage(50, 2);

            const { buildBibleTools } = await import('@main/services/ai/tools/bible.tools');
            const tools = buildBibleTools('en');
            const first = (await tools.searchBible.execute({
                query: 'love',
                languageCode: 'en',
                limit: 2,
            })) as { nextCursor?: string };

            const result = (await tools.searchBible.execute({
                query: 'grace',
                cursor: first.nextCursor,
            })) as { error?: string };

            expect(result.error).toContain('does not match the pagination cursor');
        });

        it('continues a search made on a version other than the active one', async () => {
            mockVersePage(50, 2);
            resolveBibleVersionMock.mockImplementation((abbreviation?: string) => ({
                abbreviation: abbreviation ?? 'lsg',
                languageCode: 'en',
                name: 'Version',
            }));

            const { buildBibleTools } = await import('@main/services/ai/tools/bible.tools');
            const tools = buildBibleTools('en', 'lsg');
            const first = (await tools.searchBible.execute({
                query: 'love',
                bibleVersionAbbreviation: 'kjv',
                limit: 2,
            })) as { nextCursor?: string };

            const second = (await tools.searchBible.execute({ cursor: first.nextCursor })) as {
                error?: string;
                bibleVersionAbbreviation?: string;
            };

            expect(second.error).toBeUndefined();
            expect(second.bibleVersionAbbreviation).toBe('kjv');
        });

        it('rejects a cursor when a different version is asked for explicitly', async () => {
            mockVersePage(50, 2);
            resolveBibleVersionMock.mockImplementation((abbreviation?: string) => ({
                abbreviation: abbreviation ?? 'lsg',
                languageCode: 'en',
                name: 'Version',
            }));

            const { buildBibleTools } = await import('@main/services/ai/tools/bible.tools');
            const tools = buildBibleTools('en', 'lsg');
            const first = (await tools.searchBible.execute({
                query: 'love',
                bibleVersionAbbreviation: 'kjv',
                limit: 2,
            })) as { nextCursor?: string };

            const second = (await tools.searchBible.execute({
                cursor: first.nextCursor,
                bibleVersionAbbreviation: 'lsg',
            })) as { error?: string };

            expect(second.error).toContain('does not match the pagination cursor');
        });

        it('rejects a malformed cursor', async () => {
            mockVersePage(50, 2);

            const { buildBibleTools } = await import('@main/services/ai/tools/bible.tools');
            const tools = buildBibleTools('en');
            const result = (await tools.searchBible.execute({ cursor: 'not-a-cursor' })) as {
                error?: string;
            };

            expect(result.error).toBe('Invalid pagination cursor.');
        });
    });
});
