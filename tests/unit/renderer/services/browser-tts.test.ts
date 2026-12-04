import { beforeEach, describe, expect, it, vi } from 'vitest';

class FakeUtterance {
    voice: unknown = null;
    lang = '';
    rate = 1;
    pitch = 1;
    volume = 1;
    onend: (() => void) | null = null;
    onerror: ((event: { error: string }) => void) | null = null;
    constructor(readonly text: string) {}
}

const VOICES = [
    { name: 'Afrikaans espeak-ng', lang: 'af', voiceURI: 'Afrikaans espeak-ng', default: true },
    {
        name: 'English (America) espeak-ng',
        lang: 'en-US',
        voiceURI: 'English (America) espeak-ng',
        default: false,
    },
    {
        name: 'French (Belgium)+Adam espeak-ng',
        lang: 'fr-BE',
        voiceURI: 'French (Belgium)+Adam espeak-ng',
        default: false,
    },
    {
        name: 'French (France) espeak-ng',
        lang: 'fr-FR',
        voiceURI: 'French (France) espeak-ng',
        default: false,
    },
];

const synth = { getVoices: vi.fn(() => VOICES), speak: vi.fn(), cancel: vi.fn() };
vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance);
vi.stubGlobal('window', { speechSynthesis: synth });

const { browserTts } = await import('@renderer/services/browser-tts');

function spoken(): FakeUtterance {
    return synth.speak.mock.lastCall![0] as FakeUtterance;
}

describe('browserTts', () => {
    beforeEach(() => synth.speak.mockClear());

    it('reads French text with the French voice when no voice is chosen', () => {
        browserTts.speak("Dieu est l'amour.", undefined, { language: 'fr' });
        expect(spoken().voice).toBe(VOICES[3]);
        expect(spoken().lang).toBe('fr-FR');
    });

    it('reads English text with the English voice when no voice is chosen', () => {
        browserTts.speak('God is love.', undefined, { language: 'en' });
        expect(spoken().voice).toBe(VOICES[1]);
        expect(spoken().lang).toBe('en-US');
    });

    it('keeps the chosen voice', () => {
        browserTts.speak('Saint-Esprit.', 'French (Belgium)+Adam espeak-ng', { language: 'fr' });
        expect(spoken().voice).toBe(VOICES[2]);
    });

    it('still asks for the language when the computer has no voice for it', () => {
        browserTts.speak('Mungu ni upendo.', undefined, { language: 'sw' });
        expect(spoken().voice).toBeNull();
        expect(spoken().lang).toBe('sw');
    });

    it('tells which languages the computer can read', () => {
        expect(browserTts.supportsLanguage('fr')).toBe(true);
        expect(browserTts.supportsLanguage('en-GB')).toBe(true);
        expect(browserTts.supportsLanguage('sw')).toBe(false);
    });
});
