// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '@renderer/i18n';
import type { TtsProviderInfo, TtsProviderSettings, TtsSettings } from '@shared/tts.types';
import type { OpenAiServerCatalog, OpenAiServerTarget } from '@shared/openai-tts-server';
import { NO_VOICE_CLONING } from '@shared/openai-tts-server';

vi.mock('@renderer/stores/app.store', () => ({
    useAppStore: (select: (state: unknown) => unknown) => select({ contentLanguage: 'fr' }),
}));
vi.mock('@renderer/hooks', async (importOriginal) => ({
    ...(await importOriginal<typeof import('@renderer/hooks')>()),
    useResolvedUiLanguage: () => 'fr',
}));

const { default: OpenAIConfig } =
    await import('@renderer/views/options/settings/tts-provider-openai');

const INFO = {
    defaultModel: 'gpt-4o-mini-tts',
    availableModels: ['gpt-4o-mini-tts', 'tts-1'],
    voices: [{ id: 'nova', name: 'Nova', languageCodes: ['fr'] }],
} as TtsProviderInfo;
const INPUT_DELAY_MS = 700;

const listCatalog = vi.fn<(target: OpenAiServerTarget) => Promise<OpenAiServerCatalog>>();

function renderConfig(openai: TtsProviderSettings, onUpdate = vi.fn()) {
    const settings = { providers: { openai } } as unknown as TtsSettings;
    render(<OpenAIConfig settings={settings} info={INFO} onUpdate={onUpdate} />);
    return onUpdate;
}

const savedOpenAi = (onUpdate: ReturnType<typeof vi.fn>, call = 0) =>
    onUpdate.mock.calls[call][0].providers.openai as TtsProviderSettings;

beforeEach(async () => {
    vi.useFakeTimers();
    await i18n.changeLanguage('fr');
    listCatalog.mockReset();
    vi.stubGlobal('api', {
        tts: {
            listOpenAiServerCatalog: listCatalog,
            getOpenAiVoiceCloning: vi.fn(async () => NO_VOICE_CLONING),
        },
        app: { openExternal: vi.fn() },
    });
});

afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
});

describe('OpenAI TTS', () => {
    it('shows the OpenAI key, its link and the curated lists, with no server address', () => {
        renderConfig({ apiKey: 'sk-1' });

        expect(document.getElementById('tts-openai-base-url')).toBeNull();
        expect(screen.getByText('Clé API OpenAI')).toBeTruthy();
        expect(screen.getByText('Obtenir une clé API')).toBeTruthy();
        expect(screen.queryByText('gpt-4o-mini-tts')).toBeNull();
        fireEvent.click(screen.getByText('Paramètres avancés'));
        expect(screen.getByText('gpt-4o-mini-tts')).toBeTruthy();
        expect(screen.getByText('Nova')).toBeTruthy();
        expect(listCatalog).not.toHaveBeenCalled();
    });

    it('saves the OpenAI key in its own settings', () => {
        const onUpdate = renderConfig({});
        const key = document.getElementById('tts-openai-key') as HTMLInputElement;

        fireEvent.focus(key);
        fireEvent.change(key, { target: { value: 'sk-2' } });
        act(() => vi.advanceTimersByTime(INPUT_DELAY_MS));

        expect(savedOpenAi(onUpdate)).toEqual({ apiKey: 'sk-2' });
    });
});
