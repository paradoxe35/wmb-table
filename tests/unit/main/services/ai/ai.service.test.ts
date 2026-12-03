import { beforeEach, describe, expect, it, vi } from 'vitest';

const generateTextMock = vi.fn();
const ensureSettingsMock = vi.fn();
const getContentLanguageMock = vi.fn();
const getActiveBibleVersionAbbreviationMock = vi.fn();
const getInstalledLanguagesMock = vi.fn();
const getResolvedBibleVersionForLanguageMock = vi.fn();
const buildAiToolsMock = vi.fn();
const buildConversationContextMock = vi.fn();
const resolveActiveModelMock = vi.fn();
const resolveLanguageModelMock = vi.fn();
const getModelLimitsMock = vi.fn();
const resolveUiLanguageMock = vi.fn();
const getConversationMock = vi.fn();
const getRecentMessagesMock = vi.fn();
const createMessageMock = vi.fn();
const updateConversationMock = vi.fn();
const touchConversationMock = vi.fn();
const shouldGenerateTitleMock = vi.fn();
const generateConversationTitleMock = vi.fn();
const getMessagesMock = vi.fn().mockReturnValue([]);
const exportHtmlToPdfMock = vi.fn();
const createBookLinkResolverMock = vi.fn();

vi.mock('ai', async (importOriginal) => ({
    ...(await importOriginal<typeof import('ai')>()),
    generateText: generateTextMock,
}));

vi.mock('@main/database/repositories/ai.repository', () => ({
    ensureSettings: ensureSettingsMock,
    updateSettings: vi.fn(),
    trimConversationHistory: vi.fn(),
    getConversation: getConversationMock,
    getRecentMessages: getRecentMessagesMock,
    createMessage: createMessageMock,
    updateConversation: updateConversationMock,
    touchConversation: touchConversationMock,
    syncMessage: vi.fn(),
    getMessage: vi.fn().mockReturnValue(null),
    deleteMessage: vi.fn(),
    getMessages: getMessagesMock,
    deleteConversation: vi.fn(),
    getConversations: vi.fn().mockReturnValue([]),
}));

vi.mock('@main/database/repositories/config.repository', () => ({
    getContentLanguage: getContentLanguageMock,
    getActiveBibleVersionAbbreviation: getActiveBibleVersionAbbreviationMock,
    getUiLanguage: vi.fn(),
}));

vi.mock('@main/services/language-pack.service', () => ({
    getInstalledLanguages: getInstalledLanguagesMock,
}));

const sendToRendererMock = vi.fn();
vi.mock('@main/ipc/ipc-bridge', () => ({
    sendToRenderer: sendToRendererMock,
}));

vi.mock('@main/services/bible.service', () => ({
    getResolvedBibleVersionForLanguage: getResolvedBibleVersionForLanguageMock,
}));

vi.mock('@main/services/ai/tools', () => ({
    buildAiTools: buildAiToolsMock,
}));

vi.mock('@main/services/ai/context-memory', () => ({
    buildConversationContext: buildConversationContextMock,
}));

vi.mock('@main/services/ai/provider-resolver', () => ({
    resolveActiveModel: resolveActiveModelMock,
    resolveLanguageModel: resolveLanguageModelMock,
}));

vi.mock('@main/services/ai/provider-catalog', () => ({
    getAiProviderCatalog: vi.fn(),
}));

vi.mock('@main/services/ai/model-fetcher', () => ({
    fetchProviderModels: vi.fn(),
    getModelLimits: getModelLimitsMock,
    getModelReasoningSupport: vi.fn(async () => undefined),
}));

const runnerRunMock = vi.fn();
vi.mock('@main/services/ai/runners', () => ({
    GenerationRunnerImpl: class {
        run = runnerRunMock;
    },
}));

vi.mock('@main/services/ai/title-generator', () => ({
    shouldGenerateTitle: shouldGenerateTitleMock,
    generateConversationTitle: generateConversationTitleMock,
}));

vi.mock('@shared/constants', () => ({
    resolveUiLanguage: resolveUiLanguageMock,
}));

vi.mock('@main/lib/logger', () => ({
    default: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

vi.mock('@main/lib/pdf-export', () => ({ exportHtmlToPdf: exportHtmlToPdfMock }));
vi.mock('@main/services/books/book-link-resolver', () => ({
    createBookLinkResolver: createBookLinkResolverMock,
}));

const { AiService } = await import('@main/services/ai/ai.service');
const { AI_TIMEOUT_MESSAGE } = await import('@main/services/ai/model-timeouts');
const { default: en } = await import('@shared/i18n/locales/en');

function flushAsync(): Promise<void> {
    return new Promise((resolve) => setImmediate(resolve));
}

describe('AiService', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        ensureSettingsMock.mockReturnValue({
            enabled: true,
            activeProvider: 'openai',
            languagePreference: 'active',
            maxHistoryConversations: 20,
            providers: {
                openrouter: { enabled: true, model: 'openai/gpt-5-mini', apiKey: 'or-key' },
                openai: { enabled: true, model: 'gpt-5-mini', apiKey: 'oa-key' },
                gemini: { enabled: true, model: 'gemini-2.5-flash', apiKey: 'gm-key' },
                claude: { enabled: true, model: 'claude-haiku-4-5', apiKey: 'cl-key' },
                ollama: { enabled: true, model: 'llama3.2' },
            },
            customProviders: [],
        });
        getContentLanguageMock.mockReturnValue('fr');
        getActiveBibleVersionAbbreviationMock.mockReturnValue(undefined);
        getInstalledLanguagesMock.mockResolvedValue([]);
        getResolvedBibleVersionForLanguageMock.mockReturnValue({
            abbreviation: 'kjv',
            langCode: 'en',
        });
        resolveActiveModelMock.mockReturnValue('gpt-5-mini');
        resolveLanguageModelMock.mockReturnValue({ id: 'model' });
        resolveUiLanguageMock.mockReturnValue('en');
        getModelLimitsMock.mockResolvedValue({});
        buildAiToolsMock.mockReturnValue({
            searchContent: { description: 'search', inputSchema: { type: 'object' } },
        });
        buildConversationContextMock.mockReturnValue({
            recentMessages: [],
            summary: null,
            recentTokenCount: 0,
            historyTokenCount: 0,
        });
        runnerRunMock.mockImplementation(() => new Promise(() => {}));
        getRecentMessagesMock.mockReturnValue([]);
        shouldGenerateTitleMock.mockReturnValue(false);
        generateConversationTitleMock.mockResolvedValue(null);
        getConversationMock.mockReturnValue({
            id: 'conv-1',
            title: null,
        });
        createMessageMock
            .mockReturnValueOnce({
                id: 'user-1',
                conversationId: 'conv-1',
                role: 'user',
                content: 'hello world',
            })
            .mockReturnValueOnce({
                id: 'assistant-1',
                conversationId: 'conv-1',
                role: 'assistant',
                content: '',
            });
        updateConversationMock.mockImplementation((_id, updates) => ({
            id: 'conv-1',
            ...updates,
        }));
    });

    it('tests a provider without requiring a configured content language', async () => {
        getContentLanguageMock.mockReturnValue(null);
        const service = new AiService();

        const result = await service.testProvider({
            providerId: 'openai',
            model: 'gpt-5-mini',
        });

        expect(result.valid).toBe(true);
        expect(generateTextMock).toHaveBeenCalledWith(
            expect.objectContaining({
                model: { id: 'model' },
                prompt: 'Reply with the single word OK.',
            }),
        );
    });

    it('does not persist queued user messages when send setup fails before generation can start', async () => {
        getContentLanguageMock.mockReturnValue(null);
        const service = new AiService();

        await expect(
            service.sendMessage({} as never, {
                conversationId: 'conv-1',
                messages: ['hello world', 'second message'],
                generationId: 'gen-1',
            }),
        ).rejects.toThrow('Aucune langue sélectionnée');

        expect(createMessageMock).not.toHaveBeenCalled();
        expect(runnerRunMock).not.toHaveBeenCalled();
    });

    it('refuses a model whose context window is below the supported minimum', async () => {
        getModelLimitsMock.mockResolvedValue({ contextWindow: 8_000 });
        const service = new AiService();

        await expect(
            service.sendMessage({} as never, {
                conversationId: 'conv-1',
                messages: ['hello world'],
                generationId: 'gen-1',
            }),
        ).rejects.toThrow('trop limité');

        expect(createMessageMock).not.toHaveBeenCalled();
        expect(runnerRunMock).not.toHaveBeenCalled();
    });

    // Refused rather than run degraded, since it would fail at the provider anyway.
    it('refuses a window that is below the minimum but far from tiny', async () => {
        getModelLimitsMock.mockResolvedValue({ contextWindow: 24_000 });
        const service = new AiService();

        await expect(
            service.sendMessage({} as never, {
                conversationId: 'conv-1',
                messages: ['hello world'],
                generationId: 'gen-1',
            }),
        ).rejects.toThrow('trop limité');
    });

    it('runs with a configured provider even when the old enabled flag is off', async () => {
        ensureSettingsMock.mockReturnValue({ ...ensureSettingsMock(), enabled: false });
        const service = new AiService();

        await service.sendMessage({} as never, {
            conversationId: 'conv-1',
            messages: ['hello world'],
            generationId: 'gen-1',
        });

        expect(runnerRunMock).toHaveBeenCalled();
    });

    it('still refuses to run without a provider', async () => {
        ensureSettingsMock.mockReturnValue({ ...ensureSettingsMock(), activeProvider: null });
        const service = new AiService();

        await expect(
            service.sendMessage({} as never, {
                conversationId: 'conv-1',
                messages: ['hello world'],
                generationId: 'gen-1',
            }),
        ).rejects.toThrow('Aucun fournisseur IA configuré');
    });

    it('gives the runner one budget computed from the model limits', async () => {
        getModelLimitsMock.mockResolvedValue({ contextWindow: 128_000, maxOutputTokens: 64_000 });
        const service = new AiService();

        await service.sendMessage({} as never, {
            conversationId: 'conv-1',
            messages: ['hello world'],
            generationId: 'gen-1',
        });

        const runArgs = runnerRunMock.mock.calls[0]?.[0];
        expect(runArgs.budget).toMatchObject({ contextWindow: 128_000, answerTokens: 32_000 });
        expect(buildConversationContextMock).toHaveBeenCalledWith(
            'conv-1',
            runArgs.budget.historyBudget,
        );
        expect(runArgs.reasoningControl).toBe(true);
        expect(runArgs.timeouts.firstChunkMs).toBe(3 * 60_000);
    });

    it('keeps the Claude reasoning default and gives local models more time', async () => {
        const settings = ensureSettingsMock();
        const service = new AiService();

        ensureSettingsMock.mockReturnValue({ ...settings, activeProvider: 'claude' });
        await service.sendMessage({} as never, {
            conversationId: 'conv-1',
            messages: ['hello world'],
            generationId: 'gen-1',
        });
        ensureSettingsMock.mockReturnValue({ ...settings, activeProvider: 'ollama' });
        await service.sendMessage({} as never, {
            conversationId: 'conv-2',
            messages: ['hello world'],
            generationId: 'gen-2',
        });

        expect(runnerRunMock.mock.calls[0]?.[0].reasoningControl).toBe(false);
        expect(runnerRunMock.mock.calls[1]?.[0].reasoningControl).toBe(false);
        expect(runnerRunMock.mock.calls[1]?.[0].timeouts.firstChunkMs).toBe(15 * 60_000);
    });

    it('sends the run outcome with the completion event', async () => {
        const outcome = {
            finishReason: 'length',
            stoppedBy: 'model',
            truncated: true,
            stepLimitReached: false,
            steps: 3,
            continuations: 2,
        };
        runnerRunMock.mockResolvedValue(outcome);
        const service = new AiService();

        await service.sendMessage({} as never, {
            conversationId: 'conv-1',
            messages: ['hello world'],
            generationId: 'gen-1',
        });
        await flushAsync();

        expect(sendToRendererMock).toHaveBeenCalledWith(
            expect.anything(),
            'push:aiStreamComplete',
            expect.objectContaining({ generationId: 'gen-1', outcome }),
        );
    });

    it('reports a model timeout as an error code instead of a silent stop', async () => {
        const { AiTimeoutError } = await import('@main/services/ai/model-timeouts');
        runnerRunMock.mockRejectedValue(new AiTimeoutError('first-chunk'));
        const service = new AiService();

        await service.sendMessage({} as never, {
            conversationId: 'conv-1',
            messages: ['hello world'],
            generationId: 'gen-1',
        });
        await flushAsync();

        expect(sendToRendererMock).toHaveBeenCalledWith(
            expect.anything(),
            'push:aiStreamError',
            expect.objectContaining({ code: 'timeout', retryable: true }),
        );
    });

    it.each([
        ['openai', 30_000],
        ['ollama', 180_000],
    ])('limits the %s provider test to %i ms', async (providerId, totalMs) => {
        const service = new AiService();

        await service.testProvider({ providerId, model: 'm' });

        expect(generateTextMock).toHaveBeenCalledWith(
            expect.objectContaining({ timeout: { totalMs } }),
        );
    });

    it('says when the provider test timed out', async () => {
        generateTextMock.mockRejectedValue(
            new DOMException('The operation was aborted due to timeout', 'TimeoutError'),
        );
        const service = new AiService();

        const result = await service.testProvider({ providerId: 'openai', model: 'm' });

        expect(result).toEqual({ valid: false, error: AI_TIMEOUT_MESSAGE });
        expect(Object.keys(en)).toContain(result.error);
    });

    // An unresolvable window cannot be proven too small.
    it('still runs when the remote context window is unknown', async () => {
        getModelLimitsMock.mockResolvedValue({});
        const service = new AiService();

        await service.sendMessage({} as never, {
            conversationId: 'conv-1',
            messages: ['hello world'],
            generationId: 'gen-1',
        });

        expect(runnerRunMock).toHaveBeenCalled();
        expect(runnerRunMock.mock.calls[0]?.[0].systemPrompt).toContain('## Tool routing priority');
    });

    it('keeps delegation instructions for larger remote context windows', async () => {
        getModelLimitsMock.mockResolvedValue({ contextWindow: 64_000 });
        const service = new AiService();

        await service.sendMessage({} as never, {
            conversationId: 'conv-1',
            messages: ['hello world'],
            generationId: 'gen-1',
        });

        const runArgs = runnerRunMock.mock.calls[0]?.[0];
        expect(runArgs.systemPrompt).toContain('## Tool routing priority');
        expect(runArgs.systemPrompt).toContain(
            'Use the subagents as the primary path for sermon-content research.',
        );
    });

    it('uses the Bible version resolved for the content language fallback, not only the active DB state', async () => {
        getResolvedBibleVersionForLanguageMock.mockReturnValue({
            abbreviation: 'kjv',
            langCode: 'en',
        });
        const service = new AiService();

        await service.sendMessage({} as never, {
            conversationId: 'conv-1',
            messages: ['hello world'],
            generationId: 'gen-1',
        });

        expect(getResolvedBibleVersionForLanguageMock).toHaveBeenCalledWith('fr', undefined);

        const runArgs = runnerRunMock.mock.calls[0]?.[0];
        expect(runArgs.systemPrompt).toContain('The user\'s active Bible version is "kjv"');
        expect(buildAiToolsMock).toHaveBeenCalledWith(
            'fr',
            expect.objectContaining({ activeBibleVersion: 'kjv' }),
        );
    });

    it('persists queued batches as separate user messages before the assistant run starts', async () => {
        createMessageMock.mockReset();
        createMessageMock
            .mockReturnValueOnce({
                id: 'user-1',
                conversationId: 'conv-1',
                role: 'user',
                content: 'second question',
            })
            .mockReturnValueOnce({
                id: 'user-2',
                conversationId: 'conv-1',
                role: 'user',
                content: 'third question',
            })
            .mockReturnValueOnce({
                id: 'assistant-1',
                conversationId: 'conv-1',
                role: 'assistant',
                content: '',
            });

        const service = new AiService();

        const result = await service.sendMessage({} as never, {
            conversationId: 'conv-1',
            messages: ['second question', 'third question'],
            generationId: 'gen-1',
        });

        expect(createMessageMock).toHaveBeenNthCalledWith(1, {
            conversationId: 'conv-1',
            role: 'user',
            content: 'second question',
        });
        expect(createMessageMock).toHaveBeenNthCalledWith(2, {
            conversationId: 'conv-1',
            role: 'user',
            content: 'third question',
        });
        expect(result.userMessages).toEqual([
            {
                id: 'user-1',
                conversationId: 'conv-1',
                role: 'user',
                content: 'second question',
            },
            {
                id: 'user-2',
                conversationId: 'conv-1',
                role: 'user',
                content: 'third question',
            },
        ]);
    });

    it('marks the conversation as updated when the reply finishes', async () => {
        runnerRunMock.mockResolvedValue(undefined);

        const service = new AiService();
        await service.sendMessage({} as never, {
            conversationId: 'conv-1',
            messages: ['hello world'],
            generationId: 'gen-1',
        });
        await flushAsync();

        expect(touchConversationMock).toHaveBeenCalledWith('conv-1');
    });

    it('leaves the conversation timestamp alone while the reply is still streaming', async () => {
        const service = new AiService();
        await service.sendMessage({} as never, {
            conversationId: 'conv-1',
            messages: ['hello world'],
            generationId: 'gen-1',
        });
        await flushAsync();

        expect(touchConversationMock).not.toHaveBeenCalled();
    });

    it('re-anchors instructions in the last user turn once the context is compacted', async () => {
        getModelLimitsMock.mockResolvedValue({ contextWindow: 64_000 });
        buildConversationContextMock.mockReturnValue({
            recentMessages: [{ role: 'user', content: 'hello world' }],
            summary: 'earlier turns',
            recentTokenCount: 1_000,
            historyTokenCount: 40_000,
        });

        const service = new AiService();
        await service.sendMessage({} as never, {
            conversationId: 'conv-1',
            messages: ['hello world'],
            generationId: 'gen-1',
        });

        const history = runnerRunMock.mock.calls[0]?.[0].history;
        expect(history).toHaveLength(1);
        expect(history[0].role).toBe('user');
        expect(history[0].content).toContain('hello world');
        expect(history[0].content).toContain('<system-reminder>');
    });

    it('leaves short conversations untouched', async () => {
        getModelLimitsMock.mockResolvedValue({ contextWindow: 64_000 });
        buildConversationContextMock.mockReturnValue({
            recentMessages: [{ role: 'user', content: 'hello world' }],
            summary: null,
            recentTokenCount: 100,
            historyTokenCount: 100,
        });

        const service = new AiService();
        await service.sendMessage({} as never, {
            conversationId: 'conv-1',
            messages: ['hello world'],
            generationId: 'gen-1',
        });

        expect(runnerRunMock.mock.calls[0]?.[0].history).toEqual([
            { role: 'user', content: 'hello world' },
        ]);
    });

    it('still titles the conversation when the user sends the next message', async () => {
        runnerRunMock.mockResolvedValue(undefined);
        // Only the first completed turn asks for a title; the next send must not cancel it.
        shouldGenerateTitleMock.mockReturnValueOnce(true).mockReturnValue(false);
        getRecentMessagesMock.mockReturnValue([
            { id: 'm1', role: 'user', content: 'question' },
            { id: 'm2', role: 'assistant', content: 'answer' },
        ]);

        let resolveTitle: (value: string | null) => void = () => {};
        let titleStarted = () => {};
        const titleRunning = new Promise<void>((resolve) => {
            titleStarted = resolve;
        });
        generateConversationTitleMock.mockImplementation(
            () =>
                new Promise((resolve) => {
                    resolveTitle = resolve;
                    titleStarted();
                }),
        );

        const service = new AiService();
        await service.sendMessage({} as never, {
            conversationId: 'conv-1',
            messages: ['hello world'],
            generationId: 'gen-1',
        });
        await titleRunning;

        createMessageMock.mockReturnValue({
            id: 'user-2',
            conversationId: 'conv-1',
            role: 'user',
            content: 'follow up',
        });
        await service.sendMessage({} as never, {
            conversationId: 'conv-1',
            messages: ['follow up'],
            generationId: 'gen-2',
        });

        resolveTitle('Recent title');
        await flushAsync();

        expect(updateConversationMock).toHaveBeenCalledWith('conv-1', {
            title: 'Recent title',
            aiTitle: true,
        });
    });

    it('cancels a pending title generation when the conversation is deleted', async () => {
        runnerRunMock.mockResolvedValue(undefined);
        shouldGenerateTitleMock.mockReturnValue(true);
        getRecentMessagesMock.mockReturnValue([
            { id: 'm1', role: 'user', content: 'question' },
            { id: 'm2', role: 'assistant', content: 'answer' },
        ]);

        let capturedSignal: AbortSignal | undefined;
        let resolveTitle: (value: string | null) => void = () => {};
        generateConversationTitleMock.mockImplementation(
            (_model, _ui, _content, _messages, signal) => {
                capturedSignal = signal;
                return new Promise((resolve) => {
                    resolveTitle = resolve;
                });
            },
        );

        const service = new AiService();
        await service.sendMessage({} as never, {
            conversationId: 'conv-1',
            messages: ['hello world'],
            generationId: 'gen-1',
        });
        await flushAsync();

        expect(capturedSignal?.aborted).toBe(false);

        service.deleteConversation('conv-1');
        expect(capturedSignal?.aborted).toBe(true);

        resolveTitle('Late title');
        await flushAsync();

        expect(updateConversationMock).not.toHaveBeenCalledWith('conv-1', {
            title: 'Late title',
            aiTitle: true,
        });
    });

    it('does not title a conversation deleted while the title was generating', async () => {
        runnerRunMock.mockResolvedValue(undefined);
        shouldGenerateTitleMock.mockReturnValue(true);
        getRecentMessagesMock.mockReturnValue([
            { id: 'm1', role: 'user', content: 'question' },
            { id: 'm2', role: 'assistant', content: 'answer' },
        ]);

        let deleted = false;
        getConversationMock.mockImplementation(() =>
            deleted ? undefined : { id: 'conv-1', title: null, aiTitle: false },
        );
        generateConversationTitleMock.mockImplementation(async () => {
            deleted = true;
            return 'Orphan title';
        });

        const service = new AiService();
        await service.sendMessage({} as never, {
            conversationId: 'conv-1',
            messages: ['hello world'],
            generationId: 'gen-1',
        });
        await flushAsync();

        expect(updateConversationMock).not.toHaveBeenCalledWith('conv-1', {
            title: 'Orphan title',
            aiTitle: true,
        });
    });

    it('uses only the 20 most recent messages when generating a conversation title', async () => {
        runnerRunMock.mockResolvedValue(undefined);
        shouldGenerateTitleMock.mockReturnValue(true);
        getRecentMessagesMock.mockReturnValue(
            Array.from({ length: 20 }, (_, index) => ({
                id: `message-${index + 1}`,
                conversationId: 'conv-1',
                role: index % 2 === 0 ? 'user' : 'assistant',
                content: `message ${index + 1}`,
            })),
        );
        generateConversationTitleMock.mockResolvedValue('Recent title');

        const service = new AiService();

        await service.sendMessage({} as never, {
            conversationId: 'conv-1',
            messages: ['hello world'],
            generationId: 'gen-1',
        });

        await flushAsync();

        expect(updateConversationMock).toHaveBeenCalledWith('conv-1', {
            title: 'Recent title',
            aiTitle: true,
        });
        expect(getRecentMessagesMock).toHaveBeenCalledWith('conv-1', 20);
        expect(generateConversationTitleMock).toHaveBeenCalledWith(
            { id: 'model' },
            'en',
            'fr',
            expect.arrayContaining([{ role: 'user', content: 'message 1' }]),
            expect.any(AbortSignal),
        );
    });

    describe('updateSettings custom provider checks', () => {
        const lm = {
            id: 'lm',
            name: ' LM Studio ',
            baseUrl: ' http://127.0.0.1:1234/v1/ ',
            apiKey: ' key\n',
            defaultModel: ' qwen ',
        };

        it('saves custom providers trimmed and with a normalized base URL', async () => {
            const { updateSettings } = await import('@main/database/repositories/ai.repository');
            vi.mocked(updateSettings).mockReturnValue(ensureSettingsMock());

            new AiService().updateSettings({ customProviders: [lm], activeProvider: 'lm' });

            expect(updateSettings).toHaveBeenCalledWith({
                activeProvider: 'lm',
                customProviders: [
                    {
                        id: 'lm',
                        name: 'LM Studio',
                        baseUrl: 'http://127.0.0.1:1234/v1',
                        apiKey: 'key',
                        defaultModel: 'qwen',
                        model: undefined,
                    },
                ],
            });
        });

        it.each(['localhost:1234', 'ftp://host/v1', '', 'http://exa mple'])(
            'refuses the base URL %j',
            async (baseUrl) => {
                const { updateSettings } =
                    await import('@main/database/repositories/ai.repository');

                expect(() =>
                    new AiService().updateSettings({ customProviders: [{ ...lm, baseUrl }] }),
                ).toThrow(/Invalid base URL/);
                expect(updateSettings).not.toHaveBeenCalled();
            },
        );

        it('still refuses builtin and duplicate ids', () => {
            const service = new AiService();
            expect(() =>
                service.updateSettings({ customProviders: [{ ...lm, id: 'openai' }] }),
            ).toThrow(/builtin/);
            expect(() => service.updateSettings({ customProviders: [lm, lm] })).toThrow(
                /Duplicate/,
            );
        });
    });

    it('exports a conversation with its book links checked in the content language', async () => {
        getConversationMock.mockReturnValue({
            id: 'c1',
            title: 'Sardes',
            summary: null,
            aiTitle: false,
            createdAt: '2026-12-02T10:00:00.000Z',
            updatedAt: '2026-12-02T10:00:00.000Z',
        });
        getMessagesMock.mockReturnValueOnce([
            {
                id: 'm1',
                conversationId: 'c1',
                role: 'assistant',
                content: '[An Exposition, p. 89-90](wmb://book/1/en/13/89)',
                toolCalls: [],
                toolResults: [],
                createdAt: '2026-12-02T10:00:00.000Z',
            },
        ]);
        createBookLinkResolverMock.mockReturnValue(async () => ({
            status: 'resolved',
            href: 'wmb://book/1/fr/7',
            label: 'Exposé Des Sept Âges De L’Église, Chapitre 7',
        }));
        exportHtmlToPdfMock.mockResolvedValue({ status: 'saved', filePath: '/tmp/x.pdf' });

        await new AiService().exportConversationPdf({} as never, 'c1');

        expect(createBookLinkResolverMock).toHaveBeenCalledWith('fr');
        const [{ html }] = exportHtmlToPdfMock.mock.calls[0];
        expect(html).toContain('Exposé Des Sept Âges De L’Église, Chapitre 7');
        expect(html).not.toContain('An Exposition');
    });
});
