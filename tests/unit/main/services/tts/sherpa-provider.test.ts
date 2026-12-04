import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { sherpaVoiceId } from '@shared/sherpa-voice-id';

const RESOURCES = resolve(import.meta.dirname, '../../../../../resources');
const ROOT = mkdtempSync(join(tmpdir(), 'sherpa-provider-'));
const MODELS = join(ROOT, 'sherpa');

const spoken: { text: string; lang: unknown }[] = [];

vi.mock('electron-log', () => ({
    default: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('@main/lib/app-paths', () => ({
    getTtsModelsDir: () => ROOT,
    getTtsResourceDir: () => join(RESOURCES, 'tts'),
    getTtsNormalizerDir: () => join(RESOURCES, 'tts-normalize'),
}));
vi.mock('@main/lib/simple-cache', () => ({
    SimpleCache: class {
        getStale() {
            return null;
        }
        set() {}
    },
}));
vi.mock('@main/services/tts/sherpa-catalog-remote', () => ({
    getRemoteCatalogEntries: () => [],
    refreshSherpaCatalog: () => Promise.resolve(),
}));
vi.mock('@main/services/tts/sherpa.worker?modulePath', () => ({ default: 'sherpa.worker.js' }));
vi.mock('@main/services/tts/silence', () => ({ trimWavSilence: vi.fn() }));
vi.mock('@main/services/tts/worker-rpc', () => ({
    WorkerRpc: class {
        async call(method: string, ...args: unknown[]) {
            if (method === 'synthesize') spoken.push({ text: args[0] as string, lang: args[3] });
            if (method === 'initialize') return true;
            if (method === 'getNumSpeakers') return 1;
            return '';
        }
        dispose() {}
    },
}));

const { SherpaProvider } = await import('@main/services/tts/sherpa.provider');

const FRENCH = 'vits-piper-fr_FR-siwis-medium';
const ENGLISH = 'vits-piper-en_US-amy-low';
const SWAHILI = 'vits-piper-sw_CD-lanfrica-medium';

function install(modelName: string, files = [`${modelName}.onnx`, 'tokens.txt']) {
    const dir = join(MODELS, modelName);
    mkdirSync(dir, { recursive: true });
    for (const file of files) writeFileSync(join(dir, file), '');
}

async function speak(model: string, text: string, language: string) {
    await new SherpaProvider().synthesize({ text, language, model });
    return spoken.at(-1)!;
}

beforeEach(() => {
    rmSync(MODELS, { recursive: true, force: true });
    for (const model of [FRENCH, ENGLISH, SWAHILI]) install(model);
    spoken.length = 0;
});

afterAll(() => {
    rmSync(ROOT, { recursive: true, force: true });
});

describe('SherpaProvider text sent to the engine', () => {
    it('spells out a French sentence in French', async () => {
        const sent = await speak(FRENCH, 'Le 25 juillet 1965, à 12h30, M. Dupont.', 'fr');

        expect(sent).toEqual({
            text: 'Le vingt-cinq juillet mille neuf cent soixante-cinq, à douze heures trente, Monsieur Dupont.',
            lang: 'fr',
        });
    });

    it('spells out an English sentence in English', async () => {
        const sent = await speak(ENGLISH, 'Dr. Smith paid $2.50 for 3 books.', 'en');

        expect(sent.text).toBe('Doctor Smith paid two dollars and fifty cents for three books.');
    });

    it('reads in the document language, not the language of the voice', async () => {
        const sent = await speak(ENGLISH, '3 livres', 'fr');

        expect(sent.text).toBe('trois livres');
    });

    it('sends the text as written in a language the normalizer does not know', async () => {
        const sent = await speak(SWAHILI, 'Mbula 12, 1965.', 'ln');

        expect(sent.text).toBe('Mbula 12, 1965.');
    });

    it('versions its audio after the normalizer that wrote the text', () => {
        expect(new SherpaProvider().audioPipelineVersion()).toBe('sherpa-tts-normalize-0.1.3');
    });
});
