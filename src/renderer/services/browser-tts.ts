const INTERRUPTION_ERRORS = new Set(['interrupted', 'canceled']);

export class BrowserTtsService {
    private onSegmentEnd: (() => void) | null = null;
    private utterance: SpeechSynthesisUtterance | null = null;

    getVoices(): SpeechSynthesisVoice[] {
        return window.speechSynthesis.getVoices();
    }

    supportsLanguage(lang: string): boolean {
        const code = lang.split('-')[0].toLowerCase();
        return this.getVoices().some((v) => v.lang.toLowerCase().startsWith(code));
    }

    speak(
        text: string,
        voiceId: string | undefined,
        options: { rate?: number; pitch?: number; volume?: number },
    ): void {
        this.cancel();
        const u = new SpeechSynthesisUtterance(text);
        if (voiceId) {
            const voice = this.getVoices().find((v) => v.voiceURI === voiceId);
            if (voice) u.voice = voice;
        }
        u.rate = options.rate ?? 1;
        u.pitch = options.pitch ?? 1;
        u.volume = options.volume ?? 1;
        // Some platforms still report `end` for a cancelled utterance
        u.onend = () => {
            if (this.utterance !== u) return;
            this.utterance = null;
            this.onSegmentEnd?.();
        };
        u.onerror = (e) => {
            if (this.utterance !== u || INTERRUPTION_ERRORS.has(e.error)) return;
            console.error('Browser TTS error:', e.error);
        };
        this.utterance = u;
        window.speechSynthesis.speak(u);
    }

    cancel(): void {
        this.utterance = null;
        window.speechSynthesis?.cancel();
    }

    setOnSegmentEnd(cb: () => void): void {
        this.onSegmentEnd = cb;
    }
}

export const browserTts = new BrowserTtsService();
