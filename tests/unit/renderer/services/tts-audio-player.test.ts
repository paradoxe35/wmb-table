import { describe, expect, it, vi } from 'vitest';
import { TtsAudioPlayer } from '@renderer/services/tts-audio-player';

class MockAudioElement {
    playbackRate = 1;
    preservesPitch = false;
    onended: (() => void) | null = null;
    onerror: (() => void) | null = null;
    pause = vi.fn();
    play = vi.fn().mockResolvedValue(undefined);
    removeAttribute = vi.fn();
}

describe('TtsAudioPlayer', () => {
    it('updates the active audio element playback rate immediately', () => {
        const player = new TtsAudioPlayer();
        const audio = new MockAudioElement();
        const internal = player as unknown as {
            audio: MockAudioElement | null;
            currentRate: number;
        };

        internal.audio = audio;

        player.setRate(1.6);

        expect(internal.currentRate).toBe(1.6);
        expect(audio.playbackRate).toBe(1.6);
    });

    it('uses the last live-updated rate when resuming playback', () => {
        const player = new TtsAudioPlayer();
        const audio = new MockAudioElement();
        const internal = player as unknown as {
            audio: MockAudioElement | null;
            isPaused: boolean;
        };

        internal.audio = audio;
        internal.isPaused = true;

        player.setRate(1.4);
        player.resume();

        expect(audio.playbackRate).toBe(1.4);
        expect(audio.play).toHaveBeenCalledTimes(1);
    });

    it('prefers a direct audio URL over base64 blob creation for playback', async () => {
        const player = new TtsAudioPlayer();
        const audio = new MockAudioElement();
        const createObjectURL = vi.spyOn(URL, 'createObjectURL');
        const audioCtor = vi.fn(function MockAudio() {
            return audio;
        }) as unknown as typeof Audio;

        vi.stubGlobal('Audio', audioCtor);

        await player.play(undefined, 'audio/mpeg', 1, 'file:///tmp/tts-cache/test.mp3');

        expect(createObjectURL).not.toHaveBeenCalled();
        expect(audioCtor).toHaveBeenCalledWith('file:///tmp/tts-cache/test.mp3');
        expect(audio.play).toHaveBeenCalledTimes(1);

        createObjectURL.mockRestore();
        vi.unstubAllGlobals();
    });

    it('loads a segment without playing it while paused, and plays it on resume', async () => {
        const player = new TtsAudioPlayer();
        const audio = new MockAudioElement();
        vi.stubGlobal(
            'Audio',
            vi.fn(function MockAudio() {
                return audio;
            }),
        );

        await player.play(undefined, 'audio/mpeg', 1.2, 'file:///tmp/tts-cache/a.mp3', true);
        expect(audio.play).not.toHaveBeenCalled();

        player.resume();
        expect(audio.play).toHaveBeenCalledTimes(1);
        expect(audio.playbackRate).toBe(1.2);

        vi.unstubAllGlobals();
    });

    it('moves on instead of replaying a segment that ended just as the reader paused', async () => {
        const player = new TtsAudioPlayer();
        const audio = Object.assign(new MockAudioElement(), { ended: false });
        vi.stubGlobal(
            'Audio',
            vi.fn(function MockAudio() {
                return audio;
            }),
        );
        const onEnded = vi.fn();
        player.setOnEnded(onEnded);

        await player.play(undefined, 'audio/mpeg', 1, 'file:///tmp/tts-cache/a.mp3');
        player.pause();
        audio.ended = true;
        audio.onended?.();
        expect(onEnded).not.toHaveBeenCalled();

        player.resume();
        expect(onEnded).toHaveBeenCalledTimes(1);
        expect(audio.play).toHaveBeenCalledTimes(1);

        vi.unstubAllGlobals();
    });
});
