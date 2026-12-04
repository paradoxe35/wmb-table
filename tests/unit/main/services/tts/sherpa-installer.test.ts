import { createHash } from 'node:crypto';
import {
    existsSync,
    mkdirSync,
    mkdtempSync,
    readFileSync,
    readdirSync,
    rmSync,
    statSync,
    writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';
import { create as tarCreate } from 'tar';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ResumableDownloadOptions } from '@main/lib/resumable-download';
import {
    INCOMPLETE_FILE_ERROR,
    INCOMPLETE_MODEL_ERROR,
    installArchiveModel,
    installMmsModel,
    type ArchiveModelRequest,
    type DependencyFile,
} from '@main/services/tts/sherpa-installer';

/** What each URL serves; a missing URL fails like a dropped connection. */
let served = new Map<string, Buffer>();
let requested: string[] = [];
/** The size a server claims, when it differs from what it actually sends (a cut download). */
let claimed = new Map<string, number>();

vi.mock('@main/lib/resumable-download', () => ({
    downloadResumableFile: async (options: ResumableDownloadOptions) => {
        requested.push(options.url);
        const body = served.get(options.url);
        if (!body) throw new Error('socket hang up');
        writeFileSync(options.destinationPath, body);
        const totalBytes = claimed.get(options.url) ?? body.length;
        for (const percentage of [0, 50, 100]) {
            options.onProgress?.({
                downloadedBytes: (body.length * percentage) / 100,
                totalBytes,
                percentage,
                speedBytesPerSecond: 0,
                resumable: true,
                resumed: false,
            });
        }
        return { filePath: options.destinationPath, totalBytes };
    },
}));

// Archives here are plain tar: bzip2 itself is not what these tests are about.
vi.mock('unbzip2-stream', () => ({ default: () => new PassThrough() }));

const ARCHIVE_URL = 'https://example.invalid/tts-models/matcha-icefall-en_US-ljspeech.tar.bz2';
const VOCODER_URL = 'https://example.invalid/vocoder-models/vocos-22khz-univ.onnx';
const MODEL = 'matcha-icefall-en_US-ljspeech';
const VOCODER_BYTES = Buffer.from('vocos weights');

let root: string;
let modelsDir: string;
let sharedDir: string;

function tarball(files: Record<string, string>): Buffer {
    const staging = mkdtempSync(join(root, 'staging-'));
    for (const [path, content] of Object.entries(files)) {
        mkdirSync(join(staging, path, '..'), { recursive: true });
        writeFileSync(join(staging, path), content);
    }
    const file = join(root, `archive-${Date.now()}-${Math.random()}.tar`);
    tarCreate({ sync: true, file, cwd: staging }, readdirSync(staging));
    return readFileSync(file);
}

function vocoder(overrides: Partial<DependencyFile> = {}): DependencyFile {
    return {
        url: VOCODER_URL,
        path: join(sharedDir, 'vocos-22khz-univ.onnx'),
        sizeBytes: VOCODER_BYTES.length,
        sha256: createHash('sha256').update(VOCODER_BYTES).digest('hex'),
        ...overrides,
    };
}

function request(dependencies: DependencyFile[] = [vocoder()]): ArchiveModelRequest {
    return { url: ARCHIVE_URL, modelName: MODEL, modelsDir, archiveSizeBytes: 1000, dependencies };
}

function recordProgress() {
    const seen: { percentage: number; phase: string }[] = [];
    return {
        seen,
        onProgress: (percentage: number, phase: string) => seen.push({ percentage, phase }),
    };
}

const MATCHA_FILES = {
    [`${MODEL}/model-steps-3.onnx`]: 'acoustic',
    [`${MODEL}/tokens.txt`]: 'tokens',
    [`${MODEL}/espeak-ng-data/fr_dict`]: 'dict',
};

beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'sherpa-installer-'));
    modelsDir = join(root, 'sherpa');
    sharedDir = join(root, 'sherpa-shared');
    served = new Map([
        [ARCHIVE_URL, tarball(MATCHA_FILES)],
        [VOCODER_URL, VOCODER_BYTES],
    ]);
    requested = [];
    claimed = new Map();
});

afterEach(() => {
    rmSync(root, { recursive: true, force: true });
});

describe('installArchiveModel', () => {
    it('unpacks the archive and puts the declared vocoder in the shared folder', async () => {
        const { seen, onProgress } = recordProgress();

        await installArchiveModel(request(), onProgress);

        expect(readdirSync(join(modelsDir, MODEL)).sort()).toEqual([
            'espeak-ng-data',
            'model-steps-3.onnx',
            'tokens.txt',
        ]);
        expect(readFileSync(join(sharedDir, 'vocos-22khz-univ.onnx'))).toEqual(VOCODER_BYTES);
        expect(readdirSync(modelsDir)).toEqual([MODEL]);
        expect(readdirSync(sharedDir)).toEqual(['vocos-22khz-univ.onnx']);

        const percentages = seen.map((p) => p.percentage);
        expect(percentages).toEqual([...percentages].sort((a, b) => a - b));
        expect(seen.at(-1)).toEqual({ percentage: 100, phase: 'finalizing' });
        expect(seen.map((p) => p.phase)).toContain('extracting');
    });

    it('accepts an archive holding the model at its root', async () => {
        served.set(ARCHIVE_URL, tarball({ 'model.onnx': 'vits', 'tokens.txt': 'tokens' }));

        await installArchiveModel(request([]), () => {});

        expect(readdirSync(join(modelsDir, MODEL)).sort()).toEqual(['model.onnx', 'tokens.txt']);
    });

    it('repairs a model installed without its vocoder by fetching the vocoder alone', async () => {
        await installArchiveModel(request([]), () => {});
        const acoustic = join(modelsDir, MODEL, 'model-steps-3.onnx');
        const before = statSync(acoustic).mtimeMs;
        requested = [];
        const { seen, onProgress } = recordProgress();

        await installArchiveModel(request(), onProgress);

        const percentages = seen.map((p) => p.percentage);
        expect(percentages).toEqual([...percentages].sort((a, b) => a - b));
        expect(seen.at(-2)?.phase).toBe('finalizing');
        expect(seen.at(-1)).toEqual({ percentage: 100, phase: 'finalizing' });
        expect(requested).toEqual([VOCODER_URL]);
        expect(statSync(acoustic).mtimeMs).toBe(before);
        expect(existsSync(join(sharedDir, 'vocos-22khz-univ.onnx'))).toBe(true);
    });

    it('downloads a vocoder another model already brought only once', async () => {
        mkdirSync(sharedDir, { recursive: true });
        writeFileSync(join(sharedDir, 'vocos-22khz-univ.onnx'), VOCODER_BYTES);

        await installArchiveModel(request(), () => {});

        expect(requested).toEqual([ARCHIVE_URL]);
    });

    it('reports no warning for a vocoder matching its pinned checksum', async () => {
        expect(await installArchiveModel(request(), () => {})).toEqual({ warnings: [] });
    });

    it('accepts a vocoder upstream replaced, on its size, with a warning', async () => {
        const replaced = Buffer.from('vocos weights, retrained');
        served.set(VOCODER_URL, replaced);

        const report = await installArchiveModel(request(), () => {});

        expect(readFileSync(vocoder().path)).toEqual(replaced);
        expect(report.warnings).toEqual([expect.stringContaining('checksum')]);
    });

    it('refuses a vocoder cut short of the size the server announced', async () => {
        claimed.set(VOCODER_URL, VOCODER_BYTES.length + 100);

        await expect(installArchiveModel(request(), () => {})).rejects.toThrow(
            INCOMPLETE_FILE_ERROR,
        );
        expect(readdirSync(sharedDir)).toEqual([]);
    });

    it('falls back to the pinned size when the server announces none', async () => {
        claimed.set(VOCODER_URL, 0);
        const wrong = vocoder({ sizeBytes: VOCODER_BYTES.length + 1 });

        await expect(installArchiveModel(request([wrong]), () => {})).rejects.toThrow(
            INCOMPLETE_FILE_ERROR,
        );
        expect(existsSync(wrong.path)).toBe(false);
    });

    it('keeps the unpacked model when only the vocoder download fails, so a retry fetches the vocoder', async () => {
        served.delete(VOCODER_URL);

        await expect(installArchiveModel(request(), () => {})).rejects.toThrow('socket hang up');
        expect(existsSync(join(modelsDir, MODEL, 'model-steps-3.onnx'))).toBe(true);

        served.set(VOCODER_URL, VOCODER_BYTES);
        requested = [];
        await installArchiveModel(request(), () => {});
        expect(requested).toEqual([VOCODER_URL]);
    });

    it('rejects an archive with no loadable model and cleans up after itself', async () => {
        served.set(ARCHIVE_URL, tarball({ [`${MODEL}/README.md`]: 'nothing here' }));

        await expect(installArchiveModel(request([]), () => {})).rejects.toThrow(
            INCOMPLETE_MODEL_ERROR,
        );

        expect(readdirSync(modelsDir)).toEqual([]);
    });

    it('leaves no half-installed model when the archive download fails', async () => {
        served.delete(ARCHIVE_URL);

        await expect(installArchiveModel(request(), () => {})).rejects.toThrow('socket hang up');

        expect(existsSync(join(modelsDir, MODEL))).toBe(false);
        expect(existsSync(join(modelsDir, `${MODEL}.partial`))).toBe(false);
    });

    it('replaces a broken previous install of the model', async () => {
        mkdirSync(join(modelsDir, MODEL), { recursive: true });
        writeFileSync(join(modelsDir, MODEL, 'stale.txt'), 'left over');

        await installArchiveModel(request(), () => {});

        expect(readdirSync(join(modelsDir, MODEL))).not.toContain('stale.txt');
    });
});

describe('installMmsModel', () => {
    const MMS = 'https://huggingface.co/willwade/mms-tts-multilingual-models-onnx/resolve/main';

    it('fetches the two files of an MMS voice into their own folder', async () => {
        served.set(`${MMS}/fra/model.onnx`, Buffer.from('model'));
        served.set(`${MMS}/fra/tokens.txt`, Buffer.from('tokens'));
        const { seen, onProgress } = recordProgress();

        await installMmsModel('fra', modelsDir, onProgress);

        expect(readdirSync(join(modelsDir, 'mms-fra')).sort()).toEqual([
            'model.onnx',
            'tokens.txt',
        ]);
        expect(seen.at(-1)).toEqual({ percentage: 100, phase: 'finalizing' });
    });

    it('keeps what it fetched when the network fails, so the next try resumes', async () => {
        mkdirSync(modelsDir, { recursive: true });
        served.set(`${MMS}/fra/model.onnx`, Buffer.from('model'));

        await expect(installMmsModel('fra', modelsDir, () => {})).rejects.toThrow('socket hang up');

        expect(readdirSync(join(modelsDir, 'mms-fra.partial'))).toEqual(['model.onnx']);
        expect(existsSync(join(modelsDir, 'mms-fra'))).toBe(false);
    });
});
