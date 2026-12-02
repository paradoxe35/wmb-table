import { describe, expect, it } from 'vitest';
import { buildSystemPrompt } from '@main/services/ai/system-prompt';

const baseInput = {
    contentLanguageCode: 'fr',
    uiLanguageCode: 'fr',
    installedLanguages: [],
    languagePreference: 'active' as const,
    activeBibleVersion: 'lsg',
};

describe('AI system prompt', () => {
    it('prioritizes subagents while keeping direct sermon tools available', () => {
        const prompt = buildSystemPrompt({ ...baseInput });

        expect(prompt).toContain('## Tool routing priority');
        expect(prompt).toContain('Use the subagents as the primary path');
        expect(prompt).toContain('For broad topic research, call **researchTopic** once');
        expect(prompt).toContain('Use direct sermon tools');
        expect(prompt).toContain('`searchContent` finds words inside sermon text');
        expect(prompt).toContain('returns a synthesis with citations');
        expect(prompt).toContain('search again with the wording they use');
    });

    it('tells models to use sermon titles as visible citation labels', () => {
        const prompt = buildSystemPrompt({ ...baseInput });

        expect(prompt).toContain(
            'The visible link label should use the human-readable sermon title from tool results, not the sermonId.',
        );
        expect(prompt).toContain('Bad: `[65-0801M, §133](...)`');
    });

    it('tells the model about the two books, their tools and their links', () => {
        const prompt = buildSystemPrompt({ ...baseInput });

        expect(prompt).toContain(
            "two books compiled from the prophet's sermons: An Exposition of the Seven Church Ages, and Spiritual Building Stones, which are excerpts from his sermons",
        );
        expect(prompt).toContain(
            'the Church Ages by printed page, a Building Stone by its number and footnote',
        );
        expect(prompt).toContain('name the sermon the passage comes from');
        expect(prompt).not.toContain("Cite them as the prophet's teaching");
        expect(prompt).toContain('Use `searchBooks` to find words in them, `getBookContent`');
        expect(prompt).toContain('download it from the Livres tab');
        expect(prompt).toContain('Format: `[{citation}]({wmbUrl})`');
        expect(prompt).toContain('never cite a book with §');
        expect(prompt).toContain('copy both fields verbatim from the book tool result');
        expect(prompt).toContain('The link text is the whole citation field, book title included');
        expect(prompt).toContain('[{book title}, ¶ {n} (p. {page})]({wmbUrl})');
        expect(prompt).not.toMatch(/wmb:\/\/book\/\d/);
        expect(prompt).not.toMatch(/An Exposition of the Seven Church Ages, p\./);
        expect(prompt).toContain('Never build, edit or guess a book link');
        expect(prompt).toContain('never turn sermon paragraph numbers into book pages');
        expect(prompt).toContain('a question about "l’Exposé"');
        expect(prompt).not.toMatch(/lineNumber|§\{/);
        expect(prompt).toContain('(`sermon`, `bible`, `book`, or `doc`)');
        expect(prompt).toContain('sermon, Bible, book, and custom document citations');
    });
});
