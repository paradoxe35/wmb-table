// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    createDefaultTtsSettings,
    type TtsChoiceWarning,
    type TtsPlaybackStatus,
} from '@shared/tts.types';

const warning = vi.fn();
vi.mock('antd', () => ({ message: { warning } }));
vi.mock('@renderer/stores', () => ({
    useAppStore: (select: (state: unknown) => unknown) => select({ contentLanguage: 'fr' }),
}));

const i18n = (await import('@renderer/i18n')).default;
const { useTtsStore } = await import('@renderer/stores/tts.store');
const { useTtsChoiceWarnings } = await import('@renderer/hooks/use-tts-choice-warnings');

const SWH: TtsChoiceWarning = { kind: 'voiceLanguage', voice: 'swh', language: 'fr' };
const getChoiceWarnings = vi.fn<(language: string) => Promise<TtsChoiceWarning[]>>();
let documentCount = 0;

function status(next: TtsPlaybackStatus) {
    act(() => {
        useTtsStore.getState().setPlaybackState({
            status: next,
            currentSegmentIndex: 0,
            totalSegments: 3,
            provider: 'openai-compatible',
        });
    });
}

async function startReading(documentKey: string) {
    status('idle');
    act(() => useTtsStore.getState().setDocumentKey(documentKey));
    status('loading');
    await act(async () => {});
}

beforeEach(async () => {
    await i18n.changeLanguage('fr');
    warning.mockClear();
    getChoiceWarnings.mockReset();
    getChoiceWarnings.mockResolvedValue([SWH]);
    vi.stubGlobal('api', { tts: { getChoiceWarnings } });
    useTtsStore.getState().setSettings({
        ...createDefaultTtsSettings(),
        activeProvider: 'openai-compatible',
    });
    status('idle');
    renderHook(() => useTtsChoiceWarnings());
});

afterEach(() => {
    vi.unstubAllGlobals();
});

const nextDocument = () => `doc-${++documentCount}`;

describe('warnings about the chosen voice when reading starts', () => {
    it('asks main as the reading starts, in the document language, and shows each warning', async () => {
        await startReading(nextDocument());
        expect(getChoiceWarnings).toHaveBeenCalledWith('fr');
        expect(warning).toHaveBeenCalledWith(
            'La voix « swh » ne peut pas lire la langue de ce texte (Français). Choisissez une autre voix.',
        );
    });

    it('says it once per document, not on every restart', async () => {
        const key = nextDocument();
        await startReading(key);
        status('idle');
        await startReading(key);
        expect(warning).toHaveBeenCalledTimes(1);

        await startReading(nextDocument());
        expect(warning).toHaveBeenCalledTimes(2);
    });

    it('translates them in English', async () => {
        await i18n.changeLanguage('en');
        getChoiceWarnings.mockResolvedValue([
            { kind: 'modelLanguage', model: 'tts-1', modelLanguage: 'en', language: 'fr' },
        ]);
        await startReading(nextDocument());
        expect(warning).toHaveBeenCalledWith(
            'The model “tts-1” reads English, not the language of this text (French). Pick “Automatic” or a model of this language.',
        );
    });

    it('stays quiet when there is nothing to say, or the check fails', async () => {
        getChoiceWarnings.mockResolvedValueOnce([]);
        await startReading(nextDocument());
        getChoiceWarnings.mockRejectedValueOnce(new Error('down'));
        await startReading(nextDocument());
        expect(warning).not.toHaveBeenCalled();
    });

    it('asks nothing for the system voice', async () => {
        useTtsStore.getState().setSettings({
            ...createDefaultTtsSettings(),
            activeProvider: 'browser',
        });
        await startReading(nextDocument());
        expect(getChoiceWarnings).not.toHaveBeenCalled();
    });
});
