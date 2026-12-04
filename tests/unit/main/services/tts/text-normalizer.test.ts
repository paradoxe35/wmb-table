import { resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const NORMALIZER_DIR = resolve(import.meta.dirname, '../../../../../resources/tts-normalize');
const LOADER = resolve(NORMALIZER_DIR, 'tts_normalize.js');

const warn = vi.hoisted(() => vi.fn());
const normalizerDir = vi.hoisted(() => vi.fn<() => string>());

vi.mock('electron-log', () => ({
    default: { info: vi.fn(), warn, error: vi.fn(), debug: vi.fn() },
}));
vi.mock('@main/lib/app-paths', () => ({ getTtsNormalizerDir: normalizerDir }));

async function freshNormalizer() {
    vi.resetModules();
    return import('@main/services/tts/text-normalizer');
}

beforeEach(() => {
    warn.mockClear();
    normalizerDir.mockReset();
    normalizerDir.mockReturnValue(NORMALIZER_DIR);
    vi.doUnmock(LOADER);
});

describe('normalizeForSpeech with the bundled normalizer', () => {
    it('spells out numbers, dates, times and abbreviations in French', async () => {
        const { normalizeForSpeech } = await freshNormalizer();

        expect(
            normalizeForSpeech(
                'Le 25 juillet 1965, à 12h30, 2,5 %, Louis XIV, § 53, M. Dupont.',
                'fr',
            ),
        ).toBe(
            'Le vingt-cinq juillet mille neuf cent soixante-cinq, à douze heures trente, deux virgule cinq pour cent, Louis quatorze, paragraphe cinquante-trois, Monsieur Dupont.',
        );
    });

    it('reads a regional code by its base language', async () => {
        const { normalizeForSpeech } = await freshNormalizer();

        expect(normalizeForSpeech('3 books', 'en-US')).toBe('three books');
        expect(normalizeForSpeech('3 livres', 'FR')).toBe('trois livres');
    });

    it('keeps accents, apostrophes and hyphens of words it has nothing to change in', async () => {
        const { normalizeForSpeech } = await freshNormalizer();
        const text = "L'amour du Saint-Esprit, à présent et à jamais.";

        expect(normalizeForSpeech(text, 'fr')).toBe(text);
        expect(normalizeForSpeech('', 'fr')).toBe('');
    });

    it('returns the text as written for a language it does not know', async () => {
        const { normalizeForSpeech } = await freshNormalizer();

        expect(normalizeForSpeech('Mbula 12', 'ln')).toBe('Mbula 12');
        expect(normalizeForSpeech('12 ans', 'xx')).toBe('12 ans');
        expect(normalizeForSpeech('12 ans', '')).toBe('12 ans');
    });

    it('loads the module once, on first use', async () => {
        const { normalizeForSpeech, speechTextVersion } = await freshNormalizer();
        expect(normalizerDir).not.toHaveBeenCalled();

        normalizeForSpeech('1', 'fr');
        normalizeForSpeech('2', 'en');
        speechTextVersion();

        expect(normalizerDir).toHaveBeenCalledTimes(1);
    });

    it('names its output after the bundled version', async () => {
        const { speechTextVersion } = await freshNormalizer();

        expect(speechTextVersion()).toBe('tts-normalize-0.1.3');
    });
});

describe('normalizeForSpeech when the normalizer cannot run', () => {
    it('reads the text as written and warns once when the files are missing', async () => {
        normalizerDir.mockReturnValue(resolve(NORMALIZER_DIR, 'missing'));
        const { normalizeForSpeech, speechTextVersion } = await freshNormalizer();

        expect(normalizeForSpeech('Le 25 juillet', 'fr')).toBe('Le 25 juillet');
        expect(normalizeForSpeech('On July 25', 'en')).toBe('On July 25');
        expect(speechTextVersion()).toBe('as-written');
        expect(warn).toHaveBeenCalledTimes(1);
    });

    it('reads the text as written when the module throws while normalizing', async () => {
        vi.doMock(LOADER, () => ({
            initSync: () => ({
                supportLevel: () => 'full',
                normalize: () => {
                    throw new Error('unreachable executed');
                },
            }),
        }));
        const { normalizeForSpeech } = await freshNormalizer();

        expect(normalizeForSpeech('Le 25 juillet', 'fr')).toBe('Le 25 juillet');
        expect(warn).toHaveBeenCalledTimes(1);
    });
});
