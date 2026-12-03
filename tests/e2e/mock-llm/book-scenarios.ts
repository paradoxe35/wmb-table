import {
    complete,
    pause,
    sequence,
    text,
    toolCall,
    type Scenario,
    type ScenarioContext,
} from './scenario';

export const BOOK_PACK_LANGUAGE = 'en';
/** Keeps each tool step on screen long enough for the case to see its tag. */
const TOOL_STEP_PAUSE_MS = 600;

interface BookMatch {
    lineKey: number;
    wmbUrl: string;
}

interface BookHit {
    bookId: number;
    bookTitle: string;
    chapter: number;
    matches: BookMatch[];
}

interface BookLine {
    lineKey: number;
    kind: string;
    content: string;
    citation: string;
    wmbUrl: string;
}

function lastResultOf<T>(ctx: ScenarioContext, toolName: string): T | null {
    const result = ctx.toolResults.filter((item) => item.toolName === toolName).at(-1);
    if (!result) return null;
    try {
        return JSON.parse(result.content) as T;
    } catch {
        return null;
    }
}

function readFirstHit(ctx: ScenarioContext) {
    const search = lastResultOf<{ results?: BookHit[] }>(ctx, 'searchBooks');
    const hit = search?.results?.[0];
    if (!hit) return complete([text('No book hit. MOCK-BOOKS-NO-HIT')]);
    return complete([
        pause(TOOL_STEP_PAUSE_MS),
        toolCall('getBookContent', {
            bookId: hit.bookId,
            chapter: hit.chapter,
            languageCode: BOOK_PACK_LANGUAGE,
            startLine: hit.matches[0].lineKey,
            maxLines: 2,
        }),
    ]);
}

function answerFromRead(ctx: ScenarioContext) {
    const read = lastResultOf<{
        bookTitle?: string;
        chapterName?: string;
        lines?: BookLine[];
        error?: string;
    }>(ctx, 'getBookContent');
    const line = read?.lines?.find((candidate) => candidate.kind !== 'heading') ?? read?.lines?.[0];
    if (!read || !line) {
        return complete([text(`Book read failed: ${read?.error ?? 'none'}. MOCK-BOOKS-NO-READ`)]);
    }
    return complete([
        pause(TOOL_STEP_PAUSE_MS),
        text(
            `## Books\n\n> ${line.content.slice(0, 120)}\n\n` +
                `[${line.citation}](${line.wmbUrl})\n\n` +
                'MOCK-BOOKS-DONE',
            3,
        ),
    ]);
}

interface FoundSermonHit {
    sermonId: string;
    title?: string;
    languageCode: string;
    translationId: number;
}

interface FoundVerse {
    bookCode: string;
    bookName: string;
    chapter: string | number;
    verse: string | number;
}

/**
 * `#lang=fr #bible=lsg` reads the French edition and Bible. `#broken=en` writes the broken link
 * in another language than the tools gave, as the owner's answer did, and `#cross=en` adds a
 * valid link into another edition.
 */
function linkEdition(ctx: ScenarioContext) {
    const lang = ctx.params.lang ?? BOOK_PACK_LANGUAGE;
    return {
        lang,
        stone: Number(ctx.params.stone ?? DEFAULT_STONE_CHAPTER),
        bible: ctx.params.bible ?? 'kjv',
        broken: ctx.params.broken ?? lang,
        cross: ctx.params.cross,
    };
}

/** As the owner's answer wrote it: an English book title around the chapter title, sermon § as pages. */
const OWNER_LABEL: Record<string, string> = {
    en: 'An Exposition of the Seven Church Ages, « THE SARDISEAN CHURCH AGE », p. 89-90',
    fr: "An Exposition of the Seven Church Ages, « L'Âge de l'Église de SARDES », p. 89-90",
};

/** `#stone=225` reads French Stone 101B, which prints the same number as 101A. */
const DEFAULT_STONE_CHAPTER = 5;

function bookReadOf(ctx: ScenarioContext, bookId: number): BookLine | undefined {
    const reads = ctx.toolResults
        .filter((item) => item.toolName === 'getBookContent')
        .map((item) => {
            try {
                return JSON.parse(item.content) as { bookId?: number; lines?: BookLine[] };
            } catch {
                return null;
            }
        });
    return reads
        .filter((read) => read?.bookId === bookId)
        .at(-1)
        ?.lines?.find((candidate) => candidate.kind === 'text');
}

/** The chapter the owner's answer linked to: the Church Ages has chapters 0 to 10 only. */
export const missingChapterLink = (lang: string) => `wmb://book/1/${lang}/13/89`;
export const unplaceableLink = (lang: string) => `wmb://book/1/${lang}/13/91`;
export const crossEditionLink = (lang: string) => `wmb://book/1/${lang}/7/5`;

function citeEverything(ctx: ScenarioContext) {
    const { lang, bible, broken, cross } = linkEdition(ctx);
    const sermon = lastResultOf<{ results?: FoundSermonHit[] }>(ctx, 'searchSermons')?.results?.[0];
    const verse = lastResultOf<{ verses?: FoundVerse[] }>(ctx, 'getBiblePassage')?.verses?.[0];
    const line = bookReadOf(ctx, 1);
    const stoneLine = bookReadOf(ctx, 2);
    if (!sermon || !verse || !line || !stoneLine) {
        return complete([text('A tool returned nothing. MOCK-BOOK-LINKS-MISSING')]);
    }
    const sermonLink = `wmb://sermon/${sermon.sermonId}/${sermon.languageCode}/${sermon.translationId}/2`;
    const bibleLink = `wmb://bible/${verse.bookCode}/${verse.chapter}/${verse.verse}/${bible}/${verse.bookName}`;
    const crossChip = cross
        ? ` It is the fifth age ([An Exposition Of The Seven Church Ages, p. 243](${crossEditionLink(cross)})).`
        : '';
    return complete([
        pause(TOOL_STEP_PAUSE_MS),
        text(
            '## Sardis\n\n' +
                `The age begins with the Reformation [${line.citation}](${line.wmbUrl}), ` +
                `[${OWNER_LABEL[lang] ?? OWNER_LABEL.en}](${missingChapterLink(broken)}).\n\n` +
                `Sardis means "those that escape" ([p. 91](${unplaceableLink(lang)})).${crossChip}\n\n` +
                `"I know thy works" ([${verse.bookName} ${verse.chapter}:${verse.verse}](${bibleLink})), ` +
                `as the prophet preached ([${sermon.title ?? sermon.sermonId}, §2](${sermonLink})).\n\n` +
                `A Building Stone says it too ([${stoneLine.citation}](${stoneLine.wmbUrl})).\n\n` +
                'MOCK-BOOK-LINKS-DONE',
            3,
        ),
    ]);
}

export const bookScenarios: Scenario[] = [
    {
        name: 'books',
        description: 'Searches the books, reads the first matching line, and cites it',
        reply: sequence(
            () =>
                complete([
                    pause(TOOL_STEP_PAUSE_MS),
                    toolCall('searchBooks', {
                        query: 'revelation',
                        mode: 'all',
                        languageCode: BOOK_PACK_LANGUAGE,
                        limit: 3,
                    }),
                ]),
            readFirstHit,
            answerFromRead,
        ),
    },
    {
        name: 'book-links',
        description:
            'Reads a sermon, a verse and a book line, then cites them with right and broken book links',
        reply: sequence(
            () => complete([toolCall('searchSermons', { query: '1963', limit: 1 })]),
            (ctx) =>
                complete([
                    toolCall('getBiblePassage', {
                        bookCode: '66N',
                        chapter: '3',
                        fromVerse: '1',
                        toVerse: '1',
                        bibleVersionAbbreviation: linkEdition(ctx).bible,
                    }),
                ]),
            (ctx) =>
                complete([
                    toolCall('getBookContent', {
                        bookId: 1,
                        chapter: 7,
                        languageCode: linkEdition(ctx).lang,
                        maxLines: 4,
                    }),
                ]),
            (ctx) =>
                complete([
                    toolCall('getBookContent', {
                        bookId: 2,
                        chapter: linkEdition(ctx).stone,
                        languageCode: linkEdition(ctx).lang,
                        maxLines: 2,
                    }),
                ]),
            citeEverything,
        ),
    },
];
