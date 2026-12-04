import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
    normalizeVersion,
    parseChecksum,
    releaseAsset,
    sha256,
    verifyChecksum,
    VENDORED_FILES,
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
