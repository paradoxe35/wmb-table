// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDefaultTtsSettings, type TtsSettings } from '@shared/tts.types';

vi.mock('antd', () => ({ message: { error: vi.fn() } }));
const { resetFinishedDocument } = vi.hoisted(() => ({
    resetFinishedDocument: vi.fn<(documentKey: string | null) => void>(),
}));
vi.mock('@renderer/views/document-view/hooks/finished-reading', () => ({ resetFinishedDocument }));
vi.mock('@renderer/lib/tts-segmentation', () => ({
    segmentParagraphsBySentence: async (
        paragraphs: { paragraphIndex: number; content: string }[],
    ) =>
        paragraphs
            .flatMap((p) =>
                p.content.match(/[^.]+\./g)!.map((text) => ({
                    text: text.trim(),
                    paragraphIndex: p.paragraphIndex,
                    startOffset: p.content.indexOf(text),
                    endOffset: p.content.indexOf(text) + text.length,
                })),
            )
            .map((segment, index) => ({ ...segment, index })),
}));

class FakeUtterance {
    voice: unknown = null;
    lang = '';
    rate = 1;
    pitch = 1;
    volume = 1;
    onstart: ((event: unknown) => void) | null = null;
    onend: ((event: unknown) => void) | null = null;
    onerror: ((event: { error: string }) => void) | null = null;
    constructor(readonly text: string) {}
}

/**
 * Mimics Chromium's speechSynthesis with OS voices on Linux: `resume()` after `pause()` never
 * restarts the voice nor fires any event. `cancelFiresEnd` mimics the platforms where a cancelled
 * utterance still reports `end`.
 */
class ChromiumLikeSpeechSynthesis {
    speaking = false;
    paused = false;
    cancelFiresEnd = false;
    readonly spoken: string[] = [];
    private queue: FakeUtterance[] = [];
    private current: FakeUtterance | null = null;

    getVoices = () => [];
    addEventListener = vi.fn();
    removeEventListener = vi.fn();

    speak(utterance: FakeUtterance): void {
        this.queue.push(utterance);
        this.startNext();
    }

    pause(): void {
        this.paused = true;
    }

    resume(): void {}

    cancel(): void {
        const interrupted = this.current;
        this.queue = [];
        this.current = null;
        this.speaking = false;
        if (!interrupted) return;
        if (this.cancelFiresEnd) queueMicrotask(() => interrupted.onend?.({}));
        else queueMicrotask(() => interrupted.onerror?.({ error: 'interrupted' }));
    }

    get speakingUtterance(): FakeUtterance | null {
        return this.paused ? null : this.current;
    }

    get speakingText(): string | null {
        return this.speakingUtterance?.text ?? null;
    }

    finishCurrent(): void {
        const done = this.current;
        if (!done || this.paused) throw new Error('nothing is being spoken');
        this.current = null;
        this.speaking = false;
        done.onend?.({});
        this.startNext();
    }

    private startNext(): void {
        if (this.current || this.paused || this.queue.length === 0) return;
        this.current = this.queue.shift()!;
        this.speaking = true;
        this.spoken.push(this.current.text);
        this.current.onstart?.({});
    }
}

let synth: ChromiumLikeSpeechSynthesis;

vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance);
Object.assign(window, {
    api: {
        tts: {
            stopPlayback: vi.fn(),
            pausePlayback: vi.fn(),
            resumePlayback: vi.fn(),
            startPlayback: vi.fn(async () => {}),
            seekToSegment: vi.fn(async () => {}),
        },
    },
});

const { useTtsStore } = await import('@renderer/stores/tts.store');
const { useTts } = await import('@renderer/hooks/use-tts');
const { pauseBrowserReading } = await import('@renderer/hooks/browser-reading');
const { browserTts } = await import('@renderer/services/browser-tts');

const PARAGRAPHS = [
    { paragraphIndex: 1, content: 'Premier paragraphe.' },
    { paragraphIndex: 2, content: "Deuxième paragraphe sur l'amour." },
    { paragraphIndex: 3, content: 'Troisième paragraphe.' },
];
const TEXTS = PARAGRAPHS.map((p) => p.content);
const GAP_MS = 300;

function browserSettings(): TtsSettings {
    return {
        ...createDefaultTtsSettings(),
        activeProvider: 'browser',
        highlightMode: 'paragraph',
        segmentGapMs: GAP_MS,
        readIntroduction: false,
    };
}

async function startReading(documentKey = 'sermon:1') {
    const hook = renderHook(({ key }) => useTts(PARAGRAPHS, 'fr', key), {
        initialProps: { key: documentKey },
    });
    await act(() => hook.result.current.play());
    return hook;
}

type Hook = Awaited<ReturnType<typeof startReading>>;

async function settle(): Promise<void> {
    await act(async () => {});
}

async function finishSegment(): Promise<void> {
    act(() => synth.finishCurrent());
    await act(async () => {
        await vi.advanceTimersByTimeAsync(GAP_MS);
    });
}

async function pause(hook: Hook): Promise<void> {
    act(() => hook.result.current.pause());
    await settle();
}

async function resume(hook: Hook): Promise<void> {
    act(() => hook.result.current.resume());
    await settle();
}

const currentIndex = () => useTtsStore.getState().currentSegmentIndex;

beforeEach(() => {
    vi.useFakeTimers();
    synth = new ChromiumLikeSpeechSynthesis();
    Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true });
    resetFinishedDocument.mockReset();
    useTtsStore.getState().reset();
    useTtsStore.getState().restoreLastPosition(null);
    useTtsStore.getState().setSettings(browserSettings());
});

afterEach(async () => {
    act(() => useTtsStore.getState().stopAndRemember());
    vi.useRealTimers();
});

describe('browser voice: pause then resume', () => {
    it('reads every segment in the document language, after a resume too', async () => {
        const hook = renderHook(() => useTts(PARAGRAPHS, 'en', 'book:9'));
        await act(() => hook.result.current.play());
        expect(synth.speakingUtterance?.lang).toBe('en');

        await finishSegment();
        await pause(hook);
        await resume(hook);
        expect(synth.speakingUtterance?.lang).toBe('en');
        await finishSegment();
        expect(synth.speakingUtterance?.lang).toBe('en');
    });

    it('speaks the paused segment again and moves on when the engine ignores resume()', async () => {
        const hook = await startReading();
        await finishSegment();
        expect(synth.speakingText).toBe(TEXTS[1]);

        await pause(hook);
        expect(synth.speakingText).toBeNull();
        expect(useTtsStore.getState().status).toBe('paused');

        await resume(hook);
        expect(synth.speakingText).toBe(TEXTS[1]);
        expect(useTtsStore.getState().status).toBe('playing');
        expect(currentIndex()).toBe(1);

        await finishSegment();
        expect(synth.speakingText).toBe(TEXTS[2]);
        expect(currentIndex()).toBe(2);
    });

    it('speaks the paused sentence again in sentence mode', async () => {
        useTtsStore.getState().setSettings({ ...browserSettings(), highlightMode: 'sentence' });
        const hook = renderHook(() =>
            useTts(
                [{ paragraphIndex: 1, content: 'Une phrase. Puis une autre. Et la dernière.' }],
                'fr',
                'book:7',
            ),
        );
        await act(() => hook.result.current.play());
        await finishSegment();
        expect(synth.speakingText).toBe('Puis une autre.');

        await pause(hook);
        await resume(hook);
        expect(synth.speakingText).toBe('Puis une autre.');
        await finishSegment();
        expect(synth.speakingText).toBe('Et la dernière.');
        expect(currentIndex()).toBe(2);
    });

    it('never leaves the engine in its paused state', async () => {
        const hook = await startReading();
        await pause(hook);
        expect(synth.paused).toBe(false);
        await resume(hook);
        expect(synth.paused).toBe(false);
    });

    it('does not skip ahead when a cancelled utterance still reports its end', async () => {
        synth.cancelFiresEnd = true;
        const hook = await startReading();
        await pause(hook);
        await act(async () => {
            await vi.advanceTimersByTimeAsync(GAP_MS * 3);
        });
        expect(currentIndex()).toBe(0);

        await resume(hook);
        expect(synth.speakingText).toBe(TEXTS[0]);
        expect(currentIndex()).toBe(0);
    });

    it('resumes after a long pause', async () => {
        const hook = await startReading();
        await pause(hook);
        await act(async () => {
            await vi.advanceTimersByTimeAsync(30 * 60_000);
        });
        await resume(hook);
        expect(synth.speakingText).toBe(TEXTS[0]);
        await finishSegment();
        expect(synth.speakingText).toBe(TEXTS[1]);
    });

    it('resumes the silence between two segments, even when it was about to end', async () => {
        const hook = await startReading();
        act(() => synth.finishCurrent());
        vi.setSystemTime(Date.now() + GAP_MS);
        await pause(hook);
        expect(synth.speakingText).toBeNull();

        await resume(hook);
        await act(async () => {
            await vi.advanceTimersByTimeAsync(GAP_MS);
        });
        expect(synth.speakingText).toBe(TEXTS[1]);
        expect(currentIndex()).toBe(1);
    });

    it('survives a double click on pause and on resume', async () => {
        const hook = await startReading();
        await pause(hook);
        await pause(hook);
        await resume(hook);
        await resume(hook);
        expect(synth.spoken).toEqual([TEXTS[0], TEXTS[0]]);
        expect(synth.speakingText).toBe(TEXTS[0]);
        await finishSegment();
        expect(synth.speakingText).toBe(TEXTS[1]);
    });

    it('finishes the document when paused on its last segment', async () => {
        const hook = await startReading();
        await finishSegment();
        await finishSegment();
        await pause(hook);
        await resume(hook);
        expect(synth.speakingText).toBe(TEXTS[2]);

        await finishSegment();
        expect(synth.speakingText).toBeNull();
        expect(useTtsStore.getState().status).toBe('idle');
        expect(useTtsStore.getState().completedNaturally).toBe(true);
        expect(resetFinishedDocument).toHaveBeenCalledExactlyOnceWith('sermon:1');
    });

    it('stays silent when stopped while paused', async () => {
        const hook = await startReading();
        await finishSegment();
        await pause(hook);
        act(() => hook.result.current.stop());
        await act(async () => {
            await vi.advanceTimersByTimeAsync(GAP_MS * 3);
        });
        expect(synth.speakingText).toBeNull();
        expect(useTtsStore.getState().status).toBe('idle');
        expect(useTtsStore.getState().lastStoppedSegmentIndex).toBe(1);
    });

    it('reads the new document when another one is started while paused', async () => {
        const first = await startReading('sermon:1');
        await finishSegment();
        await pause(first);

        const second = await startReading('bible:2');
        expect(synth.speakingText).toBe(TEXTS[0]);
        expect(useTtsStore.getState().documentKey).toBe('bible:2');
        expect(second.result.current.isPlaying).toBe(true);
        expect(first.result.current.isPaused).toBe(false);

        await finishSegment();
        expect(synth.speakingText).toBe(TEXTS[1]);
    });

    it('speaks with the speed set while paused', async () => {
        const hook = await startReading();
        await pause(hook);
        act(() => useTtsStore.getState().setSettings({ ...browserSettings(), rate: 1.5 }));
        await resume(hook);
        expect(synth.speakingText).toBe(TEXTS[0]);
        expect(synth.speakingUtterance?.rate).toBe(1.5);
    });

    it('a voice preview while paused leaves the paused segment alone', async () => {
        const hook = await startReading();
        await pause(hook);
        act(() => browserTts.speak('Démonstration.', undefined, { language: 'fr' }));
        await finishSegment();
        expect(useTtsStore.getState().status).toBe('paused');
        expect(currentIndex()).toBe(0);

        await resume(hook);
        expect(synth.speakingText).toBe(TEXTS[0]);
    });

    it('a voice preview while reading pauses the reading', async () => {
        const hook = await startReading();
        await finishSegment();
        act(() => {
            pauseBrowserReading();
            browserTts.speak('Démonstration.', undefined, { language: 'fr' });
        });
        await finishSegment();
        expect(useTtsStore.getState().status).toBe('paused');
        expect(currentIndex()).toBe(1);
        expect(synth.speakingText).toBeNull();

        await resume(hook);
        expect(synth.speakingText).toBe(TEXTS[1]);
    });
});
