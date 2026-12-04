import { effectiveSystemVoice, systemVoicesOf } from './system-voices';

const INTERRUPTION_ERRORS = new Set(['interrupted', 'canceled']);

export class BrowserTtsService {
    private utterance: SpeechSynthesisUtterance | null = null;

    getVoices(): SpeechSynthesisVoice[] {
        return window.speechSynthesis?.getVoices() ?? [];
    }

    supportsLanguage(lang: string): boolean {
        return systemVoicesOf(this.getVoices(), lang).length > 0;
    }

    speak(
        text: string,
        voiceId: string | undefined,
        options: { language: string; rate?: number; pitch?: number; volume?: number },
        onEnd?: () => void,
    ): void {
        this.cancel();
        const u = new SpeechSynthesisUtterance(text);
        const voice = effectiveSystemVoice(
            this.getVoices(),
            voiceId,
            options.language,
            navigator.languages,
        );
        if (voice) u.voice = voice;
        u.lang = voice?.lang ?? options.language;
        u.rate = options.rate ?? 1;
        u.pitch = options.pitch ?? 1;
        u.volume = options.volume ?? 1;
        // Some platforms still report `end` for a cancelled utterance
        u.onend = () => {
            if (this.utterance !== u) return;
            this.utterance = null;
            onEnd?.();
        };
        u.onerror = (e) => {
            if (this.utterance !== u || INTERRUPTION_ERRORS.has(e.error)) return;
            console.error('Browser TTS error:', e.error);
        };
        this.utterance = u;
        window.speechSynthesis?.speak(u);
    }

    cancel(): void {
        this.utterance = null;
        window.speechSynthesis?.cancel();
    }
}

export const browserTts = new BrowserTtsService();
