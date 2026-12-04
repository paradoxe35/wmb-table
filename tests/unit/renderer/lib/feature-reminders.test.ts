import { describe, expect, it } from 'vitest';
import { canDisplayFeatureReminders, isTtsConfigured } from '@renderer/lib/feature-reminders';
import { createDefaultTtsSettings } from '@shared/tts.types';

describe('feature reminders visibility', () => {
    const baseInput = {
        hydrated: true,
        backendLoaded: true,
        loaded: true,
        syncing: false,
        readingMode: false,
        aiChatInUse: false,
        hasInteracted: true,
        sessionDelayElapsed: true,
        sessionHiddenUntil: null,
        contentLanguage: 'fr',
        now: 1_000,
    };

    it('returns false when content language is not set', () => {
        expect(canDisplayFeatureReminders({ ...baseInput, contentLanguage: null })).toBe(false);
    });

    it('returns true when content language is set and other conditions are met', () => {
        expect(canDisplayFeatureReminders(baseInput)).toBe(true);
    });

    it('waits while the assistant is answering or its chat is open', () => {
        expect(canDisplayFeatureReminders({ ...baseInput, aiChatInUse: true })).toBe(false);
    });
});

describe('isTtsConfigured with the OpenAI voice', () => {
    const openAi = (
        openai: Record<string, string>,
        activeProvider: 'openai' | 'openai-compatible' = 'openai',
    ) => ({
        ...createDefaultTtsSettings(),
        activeProvider,
        providers: { ...createDefaultTtsSettings().providers, [activeProvider]: openai },
    });

    it('needs the OpenAI key for the official server', () => {
        expect(isTtsConfigured(openAi({}), [])).toBe(false);
        expect(isTtsConfigured(openAi({ apiKey: 'sk' }), [])).toBe(true);
    });

    it('needs an address, and no key, for an OpenAI-compatible server', () => {
        expect(isTtsConfigured(openAi({}, 'openai-compatible'), [])).toBe(false);
        expect(isTtsConfigured(openAi({ apiKey: 'k' }, 'openai-compatible'), [])).toBe(false);
        const server = { baseUrl: 'http://localhost:8000/v1' };
        expect(isTtsConfigured(openAi(server, 'openai-compatible'), [])).toBe(true);
    });

    it('does not count an address left in OpenAI settings', () => {
        expect(isTtsConfigured(openAi({ baseUrl: 'http://localhost:8000/v1' }), [])).toBe(false);
    });
});
