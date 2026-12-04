import {
    existsSync,
    mkdirSync,
    mkdtempSync,
    readdirSync,
    readFileSync,
    rmSync,
    symlinkSync,
    writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { c as createTar } from 'tar';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
    installAtomically,
    normalizeVersion,
    parseChecksum,
    releaseAsset,
    sha256,
    verifyChecksum,
    VENDORED_FILES,
    withUnpackedRelease,
    // @ts-expect-error -- plain ESM script, no type declarations
} from '../../../scripts/update-normalizer.mjs';

const VENDORED_DIR = resolve(import.meta.dirname, '../../../resources/tts-normalize');
const DIGEST = 'a'.repeat(64);

describe('normalizeVersion', () => {
    it('accepts a version with or without the tag prefix', () => {
        expect(normalizeVersion('0.1.3')).toBe('0.1.3');
        expect(normalizeVersion(' v0.2.0 ')).toBe('0.2.0');
    });

    it('refuses anything that is not a release version', () => {
        expect(() => normalizeVersion('latest')).toThrow('Not a release version');
        expect(() => normalizeVersion('0.1')).toThrow();
        expect(() => normalizeVersion('0.1.3/../x')).toThrow();
    });
});

describe('releaseAsset', () => {
    it('points at the tagged release, whose asset name carries no "v"', () => {
        expect(releaseAsset('0.1.3')).toEqual({
            folder: 'tts-normalize-wasm-0.1.3',
            url: 'https://github.com/paradoxe35/pocket-tts-server/releases/download/v0.1.3/tts-normalize-wasm-0.1.3.tar.gz',
            checksumUrl:
                'https://github.com/paradoxe35/pocket-tts-server/releases/download/v0.1.3/tts-normalize-wasm-0.1.3.tar.gz.sha256',
        });
    });
});

describe('parseChecksum', () => {
    it('reads the digest of a sha256sum line', () => {
        expect(parseChecksum(`${DIGEST.toUpperCase()}  tts-normalize-wasm-0.1.3.tar.gz\n`)).toBe(
            DIGEST,
        );
        expect(parseChecksum(DIGEST)).toBe(DIGEST);
    });

    it('refuses a file without a digest', () => {
        expect(() => parseChecksum('')).toThrow('no SHA-256');
        expect(() => parseChecksum('Not Found')).toThrow('no SHA-256');
    });
});

describe('verifyChecksum', () => {
    it('passes the bytes the digest was made from and refuses others', () => {
        const bytes = Buffer.from('archive');

        expect(() => verifyChecksum(bytes, sha256(bytes))).not.toThrow();
        expect(() => verifyChecksum(Buffer.from('tampered'), sha256(bytes))).toThrow(
            'Checksum mismatch',
        );
    });
});

describe('the vendored normalizer', () => {
    const manifest = JSON.parse(readFileSync(resolve(VENDORED_DIR, 'manifest.json'), 'utf-8'));

    it('holds every file the script installs', () => {
        const missing = VENDORED_FILES.filter(
            (file: string) => !existsSync(resolve(VENDORED_DIR, file)),
        );

        expect(missing).toEqual([]);
    });

    it('is the build its manifest describes', () => {
        const wasm = readFileSync(resolve(VENDORED_DIR, 'tts_normalize.wasm'));

        expect(sha256(wasm)).toBe(manifest.wasmSha256);
        expect(manifest.source).toBe(releaseAsset(manifest.version).url);
    });
});

describe('unpacking and installing a release', () => {
    const VERSION = '9.9.9';
    const FOLDER = `tts-normalize-wasm-${VERSION}`;
    let root: string;

    beforeEach(() => {
        root = mkdtempSync(join(tmpdir(), 'update-normalizer-'));
    });
    afterEach(() => {
        rmSync(root, { recursive: true, force: true });
    });

    function packageFolder(extra: (dir: string) => void = () => {}) {
        const dir = join(root, 'src', FOLDER);
        mkdirSync(dir, { recursive: true });
        for (const file of VENDORED_FILES) writeFileSync(join(dir, file), `${file} ${VERSION}`);
        writeFileSync(join(dir, 'VERSION'), `${VERSION}\n`);
        extra(dir);
        return dir;
    }

    async function archiveOf(dir: string): Promise<Buffer> {
        const chunks: Buffer[] = [];
        const stream = createTar({ gzip: true, cwd: join(dir, '..') }, [FOLDER]);
        for await (const chunk of stream) chunks.push(chunk as Buffer);
        return Buffer.concat(chunks);
    }

    const listing = (dir: string) => readdirSync(dir).sort();

    it('hands over only the expected files and removes its folder afterwards', async () => {
        const archive = await archiveOf(
            packageFolder((dir) => writeFileSync(join(dir, 'x.sh'), '')),
        );
        let seen: string[] = [];
        let unpackedAt = '';

        await withUnpackedRelease(archive, VERSION, async (packageDir: string) => {
            seen = listing(packageDir);
            unpackedAt = packageDir;
        });

        expect(seen).toEqual([...VENDORED_FILES, 'VERSION'].sort());
        expect(existsSync(unpackedAt)).toBe(false);
    });

    it('refuses an archive holding a symbolic link, and still cleans up', async () => {
        const archive = await archiveOf(
            packageFolder((dir) => symlinkSync('/etc/passwd', join(dir, 'link'))),
        );
        const before = readdirSync(tmpdir()).filter((name) => name.startsWith('tts-normalize-'));

        await expect(withUnpackedRelease(archive, VERSION, async () => {})).rejects.toThrow(
            'non-regular entries: SymbolicLink',
        );
        expect(readdirSync(tmpdir()).filter((name) => name.startsWith('tts-normalize-'))).toEqual(
            before,
        );
    });

    it('refuses an archive of another version or missing a file', async () => {
        const wrongVersion = await archiveOf(
            packageFolder((dir) => writeFileSync(join(dir, 'VERSION'), '1.0.0')),
        );
        await expect(withUnpackedRelease(wrongVersion, VERSION, async () => {})).rejects.toThrow(
            'says it is 1.0.0',
        );

        rmSync(join(root, 'src'), { recursive: true });
        const incomplete = await archiveOf(
            packageFolder((dir) => rmSync(join(dir, 'tts_normalize.wasm'))),
        );
        await expect(withUnpackedRelease(incomplete, VERSION, async () => {})).rejects.toThrow(
            'lacks tts_normalize.wasm',
        );
    });

    function previousInstall() {
        const target = join(root, 'resources', 'tts-normalize');
        mkdirSync(target, { recursive: true });
        writeFileSync(join(target, 'tts_normalize.wasm'), 'old');
        writeFileSync(join(target, 'manifest.json'), '{"version":"0.0.1"}');
        return target;
    }

    it('replaces the installed files and manifest together', async () => {
        const target = previousInstall();
        const source = packageFolder();
        const wasmSha256 = sha256(readFileSync(join(source, 'tts_normalize.wasm')));

        await installAtomically(source, target, { version: VERSION, wasmSha256 });

        expect(listing(target)).toEqual([...VENDORED_FILES, 'manifest.json'].sort());
        expect(JSON.parse(readFileSync(join(target, 'manifest.json'), 'utf-8')).version).toBe(
            VERSION,
        );
        expect(listing(join(root, 'resources'))).toEqual(['tts-normalize']);
    });

    it('keeps the previous install untouched when the copy fails its check', async () => {
        const target = previousInstall();

        await expect(
            installAtomically(packageFolder(), target, {
                version: VERSION,
                wasmSha256: 'f'.repeat(64),
            }),
        ).rejects.toThrow('does not match its checksum');

        expect(readFileSync(join(target, 'tts_normalize.wasm'), 'utf-8')).toBe('old');
        expect(listing(join(root, 'resources'))).toEqual(['tts-normalize']);
    });
});
