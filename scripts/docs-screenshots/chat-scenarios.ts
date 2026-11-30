import {
    complete,
    sequence,
    text,
    toolCall,
    type Reply,
    type Scenario,
    type ScenarioContext,
} from '../../tests/e2e/mock-llm/scenario';
import type { StudyContent } from './content/types';

interface SermonParagraph {
    paragraphNumber?: number;
    paragraphIndex?: number;
    wmbUrl: string;
}

interface SermonRead {
    meta?: { title?: string };
    paragraphs?: SermonParagraph[];
}

interface BookHit {
    bookId: number;
    chapter: number;
    matches: { lineKey: number }[];
}

interface BookLine {
    kind: string;
    citation: string;
    wmbUrl: string;
}

interface Named {
    subjectId?: string;
    noteId?: string;
    name: string;
}

/** Slow enough for the screenshot taken while the answer is still being written. */
export const ANSWER_CHUNK_DELAY_MS = 120;

function results<T>(ctx: ScenarioContext, toolName: string): T[] {
    return ctx.toolResults
        .filter((result) => result.toolName === toolName)
        .map((result) => {
            try {
                return JSON.parse(result.content) as T;
            } catch {
                return null;
            }
        })
        .filter((value): value is T => value !== null);
}

function last<T>(ctx: ScenarioContext, toolName: string): T | undefined {
    return results<T>(ctx, toolName).at(-1);
}

/** Pulls a list out of a tool result whatever key the tool used for it. */
function listOf<T>(value: unknown, keys: string[]): T[] {
    if (Array.isArray(value)) return value as T[];
    if (!value || typeof value !== 'object') return [];
    for (const key of keys) {
        const found = (value as Record<string, unknown>)[key];
        if (Array.isArray(found)) return found as T[];
    }
    return [];
}

function link(label: string, url: string | undefined): string {
    return url ? `[${label}](${url})` : '';
}

/**
 * A study answer that runs the app's real tools (sermon search and reading, Bible, books,
 * documents, subject and note), then cites what they returned, so the tags and reference
 * links in the screenshots are the app's own.
 */
export function chatScenarios(content: StudyContent): Scenario[] {
    const { chat, lang } = content;
    const [firstPassage, secondPassage] = chat.passages;
    const readSermon = (sermonId: string, paragraph: number) =>
        toolCall('getSermonContent', {
            sermonId,
            languageCode: lang,
            startParagraph: paragraph,
            maxParagraphs: 1,
        });

    const answer = (ctx: ScenarioContext): Reply => {
        const reads = results<SermonRead>(ctx, 'getSermonContent');
        const sermonLink = (read: SermonRead | undefined) => {
            const paragraph = read?.paragraphs?.[0];
            const number = paragraph?.paragraphNumber ?? paragraph?.paragraphIndex;
            return link(`${read?.meta?.title ?? ''}, §${number}`, paragraph?.wmbUrl);
        };
        const verse = listOf<{
            wmbUrl: string;
            bookName?: string;
            chapter?: string;
            verse?: string;
        }>(last(ctx, 'getBiblePassage'), ['verses'])[0];
        const lines = listOf<BookLine>(last(ctx, 'getBookContent'), ['lines']);
        const line = lines.find((candidate) => candidate.kind !== 'heading') ?? lines[0];
        const doc = listOf<{ title: string; wmbUrl: string }>(last(ctx, 'searchCustomDocuments'), [
            'results',
        ])[0];
        const filled = chat.answer
            .replace('{sermon1}', sermonLink(reads[0]))
            .replace('{sermon2}', sermonLink(reads[1]))
            .replace(
                '{bible}',
                link(`${verse?.bookName ?? ''} ${verse?.chapter}:${verse?.verse}`, verse?.wmbUrl),
            )
            .replace('{book}', link(line?.citation ?? '', line?.wmbUrl))
            .replace('{doc}', link(doc?.title ?? '', doc?.wmbUrl));
        return complete([text(filled, 2)], { chunkDelayMs: ANSWER_CHUNK_DELAY_MS });
    };

    const study: Scenario = {
        name: 'docs-study',
        description: 'The study answer shown in the Assistant screenshots',
        matches: (ctx) => ctx.userText.trim() === chat.question,
        reply: sequence(
            () =>
                complete([
                    toolCall('searchSermons', {
                        query: chat.sermonSearchQuery,
                        languageCode: lang,
                        limit: 5,
                    }),
                    toolCall('searchContent', {
                        query: chat.searchQuery,
                        languageCode: lang,
                        limit: 5,
                    }),
                ]),
            () =>
                complete([
                    readSermon(firstPassage.sermonId, firstPassage.paragraph),
                    readSermon(secondPassage.sermonId, secondPassage.paragraph),
                    toolCall('getBiblePassage', {
                        bookCode: chat.verse.bookCode,
                        chapter: chat.verse.chapter,
                        fromVerse: chat.verse.verse,
                        languageCode: lang,
                    }),
                ]),
            () =>
                complete([
                    toolCall('searchBooks', {
                        query: chat.bookSearchQuery,
                        languageCode: lang,
                        limit: 10,
                    }),
                    toolCall('searchCustomDocuments', {
                        query: chat.documentSearchQuery,
                        limit: 3,
                    }),
                    toolCall('getSubjects', {}),
                    toolCall('getNotes', {}),
                ]),
            (ctx) => {
                const hits = listOf<BookHit>(last(ctx, 'searchBooks'), ['results']);
                const hit = hits.find((candidate) => candidate.bookId === chat.bookId) ?? hits[0];
                const subject = listOf<Named>(last(ctx, 'getSubjects'), ['subjects']).find(
                    (item) => item.name === chat.subjectName,
                );
                const note = listOf<Named>(last(ctx, 'getNotes'), ['notes']).find(
                    (item) => item.name === chat.noteName,
                );
                const calls = [];
                if (hit) {
                    calls.push(
                        toolCall('getBookContent', {
                            bookId: hit.bookId,
                            chapter: hit.chapter,
                            languageCode: lang,
                            startLine: hit.matches[0]?.lineKey ?? 0,
                            maxLines: 2,
                        }),
                    );
                }
                if (subject) {
                    calls.push(
                        toolCall('addBibleReferenceToSubject', {
                            subjectId: subject.subjectId,
                            languageCode: lang,
                            bookCode: chat.verse.bookCode,
                            chapter: chat.verse.chapter,
                            fromVerse: chat.verse.verse,
                        }),
                    );
                }
                if (note) {
                    calls.push(
                        toolCall('appendToNote', {
                            noteId: note.noteId,
                            content: chat.appendToNote,
                        }),
                    );
                }
                return complete(calls);
            },
            answer,
        ),
    };

    const title: Scenario = {
        name: 'docs-title',
        description: 'Conversation titles',
        matches: (ctx) => ctx.userText.startsWith('Generate a short conversation title'),
        reply: () => complete([text(chat.title)]),
    };

    return [title, study];
}
