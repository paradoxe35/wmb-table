import { estimateTokenCount } from 'tokenx';
import lodash from 'lodash';
import type { AiMessage, AiToolResult } from '@shared/ai.types';
import * as aiRepo from '@main/database/repositories/ai.repository';
import log from '@main/lib/logger';
import { DEFAULT_REMOTE_TOKEN_BUDGET } from './token-budget';
import {
    getAgentOutputText,
    normalizeWhitespace,
    stringifyToolOutput,
    summarizeToolResult,
    truncate,
} from './tool-result-summary';

const { omit, pick } = lodash;

export type PromptHistoryMessage = {
    role: 'user' | 'assistant';
    content: string;
};

const MAX_LOADED_MESSAGES = 40;
const MIN_KEPT_TURNS = 4;

// ── Per-message formatting limits ──

export interface ContextLimits {
    summaryCharBudget: number;
    userCharLimit: number;
    assistantCharLimit: number;
    compactedUserCharLimit: number;
    compactedAssistantCharLimit: number;
    toolResultCharLimit: number;
    toolResultCountLimit: number;
}

export const REMOTE_LIMITS: ContextLimits = {
    summaryCharBudget: 12_000,
    userCharLimit: 1200,
    assistantCharLimit: 1600,
    compactedUserCharLimit: 400,
    compactedAssistantCharLimit: 500,
    toolResultCharLimit: 600,
    toolResultCountLimit: 6,
};

/** `buildSummary` prefixes each compacted line with its role, which the raw content misses. */
const SUMMARY_LINE_OVERHEAD_TOKENS = 4;

// ── Text utilities ──

/** Keeps line structure: history is the model's formatting example, and flattening it made
 * replies drift toward run-together text. */
function normalizeStructuredText(value: string): string {
    return value
        .replace(/\r\n?/g, '\n')
        .replace(/[^\S\n]+/g, ' ')
        .replace(/ +$/gm, '')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
}

function estimateTokens(text: string): number {
    try {
        return estimateTokenCount(text);
    } catch {
        return Math.ceil(text.length / 3.5);
    }
}

// ── Tool result formatting (recent / non-compact) ──

/**
 * Strip internal/noisy fields from tool output for recent (non-compact) history.
 * Keeps all reference data (IDs, paragraph numbers, titles, snippets)
 * but removes full text content, pagination cursors, and redundant metadata.
 */

const SHORT_PREVIEW = 120;
const LONG_PREVIEW = 300;

function previewText(value: unknown, maxChars: number): string {
    return truncate(normalizeWhitespace(String(value ?? '')), maxChars);
}

function cleanToolOutput(name: string, output: any): unknown {
    if (output == null || typeof output !== 'object') {
        return output;
    }

    switch (name) {
        case 'getSermonContent':
            if (!Array.isArray(output.paragraphs)) {
                return output;
            }
            return {
                ...output,
                paragraphs: output.paragraphs.map((p: any) => ({
                    paragraphNumber: p.paragraphNumber,
                    content: previewText(p.content, SHORT_PREVIEW),
                })),
            };

        case 'searchContent':
        case 'searchSermons':
            return omit(output, 'nextCursor');

        case 'getBiblePassage':
            if (!output || typeof output !== 'object' || !Array.isArray(output.verses)) {
                return output;
            }
            return {
                ...pick(output, [
                    'bookCode',
                    'bookName',
                    'chapter',
                    'fromVerse',
                    'toVerse',
                    'bibleVersionAbbreviation',
                    'verseCount',
                    'hasMore',
                    'nextFromVerse',
                    'nextToVerse',
                ]),
                verses: output.verses.map((v: any) => ({
                    ...pick(v, [
                        'bookCode',
                        'bookName',
                        'chapter',
                        'verse',
                        'testament',
                        'bibleVersionAbbreviation',
                    ]),
                    content: previewText(v.content, SHORT_PREVIEW),
                })),
            };

        case 'searchBible':
            if (!Array.isArray(output.results)) {
                return omit(output, 'nextCursor');
            }
            return {
                query: output.query,
                bibleVersionAbbreviation: output.bibleVersionAbbreviation,
                total: output.total,
                returned: output.returned,
                hasMore: output.hasMore,
                results: output.results.map((verse: any) => ({
                    ...pick(verse, [
                        'bookCode',
                        'bookName',
                        'chapter',
                        'verse',
                        'testament',
                        'bibleVersionAbbreviation',
                    ]),
                    content: previewText(verse?.content, SHORT_PREVIEW),
                })),
            };

        case 'searchCustomDocuments':
        case 'searchBooks':
            return omit(output, 'nextCursor');

        case 'getBookContent':
            if (!Array.isArray(output.lines)) {
                return output;
            }
            return {
                ...output,
                lines: output.lines.map(
                    (line: { citation?: string; content?: string; wmbUrl?: string }) => ({
                        citation: line.citation,
                        content: previewText(line.content, SHORT_PREVIEW),
                        wmbUrl: line.wmbUrl,
                    }),
                ),
            };

        case 'getCustomDocumentContent':
            return { ...output, content: previewText(output.content, LONG_PREVIEW) };

        case 'researchTopic':
        case 'readSermon': {
            const text = getAgentOutputText(output);
            if (!text) {
                return output;
            }

            return {
                ...output,
                response: previewText(text, LONG_PREVIEW),
            };
        }

        case 'getNoteById':
            if (typeof output.content !== 'string') {
                return output;
            }
            return { ...output, content: previewText(output.content, LONG_PREVIEW) };

        default:
            return output;
    }
}

function formatToolResultRaw(result: AiToolResult): string {
    const cleaned = cleanToolOutput(result.name, result.output);
    const json = stringifyToolOutput(cleaned);
    return json ? `[Tool:${result.name}] ${json}` : `[Tool:${result.name}]`;
}

function formatToolResultCompact(result: AiToolResult, charLimit: number): string {
    return `[Tool] ${summarizeToolResult(result, charLimit)}`;
}

// ── Message formatting ──

function formatMessage(
    message: AiMessage,
    contentLimit: number,
    limits: ContextLimits,
    compact: boolean,
): PromptHistoryMessage | null {
    if (message.role !== 'user' && message.role !== 'assistant') return null;

    const mainText = compact
        ? normalizeWhitespace(message.content)
        : normalizeStructuredText(message.content);

    let toolLines: string[];
    if (compact) {
        toolLines = message.toolResults
            .slice(0, limits.toolResultCountLimit)
            .map((r) => formatToolResultCompact(r, limits.toolResultCharLimit))
            .filter(Boolean);
    } else {
        toolLines = message.toolResults.map((r) => formatToolResultRaw(r)).filter(Boolean);
    }

    const combined = [mainText, ...toolLines].filter(Boolean).join('\n');
    if (!combined) return null;

    return { role: message.role, content: compact ? truncate(combined, contentLimit) : combined };
}

// ── Summary builder ──

function buildSummary(messages: PromptHistoryMessage[], charBudget: number): string | null {
    if (messages.length === 0) return null;

    const lines = messages.map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.content}`);
    const full = lines.join('\n');
    if (full.length <= charBudget) return full;

    // Keep newest lines that fit within budget
    const kept: string[] = [];
    let usedChars = 0;
    let droppedCount = 0;

    for (let i = lines.length - 1; i >= 0; i--) {
        const nextSize = usedChars + lines[i].length + (kept.length > 0 ? 1 : 0);
        if (nextSize > charBudget) {
            droppedCount = i + 1;
            break;
        }
        kept.unshift(lines[i]);
        usedChars = nextSize;
    }

    if (droppedCount > 0) {
        kept.unshift(`[Earlier conversation compacted: ${droppedCount} message(s)]`);
    }

    return kept.join('\n');
}

// ── Token-based compaction ──

export interface ConversationContext {
    recentMessages: PromptHistoryMessage[];
    summary: string | null;
    /** Whole history before compaction; reporting only. */
    historyTokenCount: number;
    /** What the recent messages actually cost after compaction and trimming. */
    recentTokenCount: number;
}

/**
 * `tokenBudget` covers the recent messages and the summary together, since the summary ships in
 * the system prompt of the same request. Recent turns that still overflow are shrunk in place.
 */
function splitByTokenBudget(
    messages: AiMessage[],
    tokenBudget: number,
    limits: ContextLimits,
): ConversationContext {
    const formatted = messages.map((msg) => formatMessage(msg, Infinity, limits, false));

    const compactedCache = new Map<number, PromptHistoryMessage | null>();
    const compactAt = (index: number): PromptHistoryMessage | null => {
        if (!compactedCache.has(index)) {
            const msg = messages[index];
            const charLimit =
                msg.role === 'user'
                    ? limits.compactedUserCharLimit
                    : limits.compactedAssistantCharLimit;
            compactedCache.set(index, formatMessage(msg, charLimit, limits, true));
        }
        return compactedCache.get(index) ?? null;
    };

    let splitIndex = 0;
    const minRecentIndex = Math.max(0, messages.length - MIN_KEPT_TURNS * 2);
    let recentTokens = formatted.reduce((sum, m) => sum + (m ? estimateTokens(m.content) : 0), 0);
    const historyTokenCount = recentTokens;
    let summaryTokens = 0;

    while (recentTokens + summaryTokens > tokenBudget && splitIndex < minRecentIndex) {
        const full = formatted[splitIndex];
        if (full) recentTokens -= estimateTokens(full.content);
        const compacted = compactAt(splitIndex);
        if (compacted) {
            summaryTokens += estimateTokens(compacted.content) + SUMMARY_LINE_OVERHEAD_TOKENS;
        }
        splitIndex++;
    }

    // A pending generation persists an empty assistant message, which formats to null, so the
    // latest turn is the last non-empty entry rather than the last index.
    let latestIndex = formatted.length - 1;
    while (latestIndex >= 0 && formatted[latestIndex] == null) {
        latestIndex--;
    }

    let trimmedCount = 0;
    for (
        let index = splitIndex;
        recentTokens + summaryTokens > tokenBudget && index < latestIndex;
        index++
    ) {
        const full = formatted[index];
        const compacted = compactAt(index);
        if (!full || !compacted) {
            continue;
        }

        const fullTokens = estimateTokens(full.content);
        const compactedTokens = estimateTokens(compacted.content);
        if (compactedTokens >= fullTokens) {
            continue;
        }

        recentTokens += compactedTokens - fullTokens;
        formatted[index] = compacted;
        trimmedCount++;
    }

    if (splitIndex > 0 || trimmedCount > 0) {
        log.info('Context compacted by token budget', {
            totalMessages: messages.length,
            compactedMessages: splitIndex,
            trimmedRecentMessages: trimmedCount,
            recentMessages: messages.length - splitIndex,
            estimatedTokens: recentTokens + summaryTokens,
            tokenBudget,
        });
    }

    const olderFormatted = messages
        .slice(0, splitIndex)
        .map((_msg, index) => compactAt(index))
        .filter((m): m is PromptHistoryMessage => m != null);

    const recentMessages = formatted
        .slice(splitIndex)
        .filter((m): m is PromptHistoryMessage => m != null);

    return {
        recentMessages,
        historyTokenCount,
        recentTokenCount: recentTokens,
        summary: buildSummary(olderFormatted, limits.summaryCharBudget),
    };
}

// ── Public API ──

export function buildConversationContext(
    conversationId: string,
    remoteTokenBudget?: number,
): ConversationContext {
    const limits = REMOTE_LIMITS;
    const tokenBudget = remoteTokenBudget ?? DEFAULT_REMOTE_TOKEN_BUDGET;
    const messages = aiRepo.getRecentMessages(conversationId, MAX_LOADED_MESSAGES);
    return splitByTokenBudget(messages, tokenBudget, limits);
}
