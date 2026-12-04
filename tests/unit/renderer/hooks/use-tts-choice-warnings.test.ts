// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDefaultTtsSettings, type TtsChoiceWarning } from '@shared/tts.types';

const warning = vi.fn();
const error = vi.fn();
vi.mock('antd', () => ({ message: { warning, error } }));

const i18n = (await import('@renderer/i18n')).default;
const { useTtsStore } = await import('@renderer/stores/tts.store');
const { startTtsPlayback } = await import('@renderer/hooks/use-tts');

const PARAGRAPHS = [{ paragraphIndex: 0, content: 'Au commencement était la Parole.' }];
const startPlayback = vi.fn<() => Promise<TtsChoiceWarning[]>>();

beforeEach(async () => {
    await i18n.changeLanguage('fr');
    warning.mockClear();
    error.mockClear();
    vi.stubGlobal('api', { tts: { startPlayback } });
    useTtsStore.getState().setSettings({
        ...createDefaultTtsSettings(),
        activeProvider: 'openai-compatible',
        highlightMode: 'paragraph',
        readIntroduction: false,
    });
});

afterEach(() => {
    vi.unstubAllGlobals();
});

describe('warnings about the chosen voice when reading starts', () => {
    it('shows each warning main gives back', async () => {
        startPlayback.mockResolvedValue([{ kind: 'voiceLanguage', voice: 'swh', language: 'fr' }]);

        await startTtsPlayback(PARAGRAPHS, 'fr', 'doc-1');

        await vi.waitFor(() =>
            expect(warning).toHaveBeenCalledWith(
                'La voix « swh » ne peut pas lire la langue de ce texte (Français). Choisissez une autre voix.',
            ),
        );
        expect(error).not.toHaveBeenCalled();
    });

    it('translates them in English', async () => {
        await i18n.changeLanguage('en');
        startPlayback.mockResolvedValue([
            { kind: 'modelLanguage', model: 'tts-1', modelLanguage: 'en', language: 'fr' },
        ]);

        await startTtsPlayback(PARAGRAPHS, 'fr', 'doc-2');

        await vi.waitFor(() =>
            expect(warning).toHaveBeenCalledWith(
                'The model “tts-1” reads English, not the language of this text (French). Pick “Automatic” or a model of this language.',
            ),
        );
    });

    it('stays quiet when there is nothing to say', async () => {
        startPlayback.mockResolvedValue([]);
        await startTtsPlayback(PARAGRAPHS, 'fr', 'doc-3');
        await vi.waitFor(() => expect(startPlayback).toHaveBeenCalled());
        expect(warning).not.toHaveBeenCalled();
    });
});
