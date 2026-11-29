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
];
