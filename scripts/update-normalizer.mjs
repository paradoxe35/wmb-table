/**
 * Replaces the speech text normalizer vendored in `resources/tts-normalize/` with a release of
 * pocket-tts-server's `tts-normalize-wasm` package, after checking the archive against the
 * `.sha256` published beside it.
 *
 * Usage: pnpm update:normalizer [version]   (the latest release when no version is given)
 */

import { createHash } from 'node:crypto';
import { copyFile, mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { x as extractTar } from 'tar';

const REPO = 'paradoxe35/pocket-tts-server';
const TARGET_DIR = fileURLToPath(new URL('../resources/tts-normalize/', import.meta.url));
export const VENDORED_FILES = ['tts_normalize.wasm', 'tts_normalize.js', 'tts_normalize.d.ts'];
const REQUEST_TIMEOUT_MS = 60_000;

export function normalizeVersion(value) {
    const version = value.trim().replace(/^v/, '');
    if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error(`Not a release version: ${value}`);
    return version;
}

export function releaseAsset(version) {
    const name = `tts-normalize-wasm-${version}`;
    const url = `https://github.com/${REPO}/releases/download/v${version}/${name}.tar.gz`;
    return { folder: name, url, checksumUrl: `${url}.sha256` };
}

/** A `.sha256` file holds `<hex digest>  <file name>`. */
export function parseChecksum(text) {
    const digest = text.trim().split(/\s+/)[0]?.toLowerCase() ?? '';
    if (!/^[0-9a-f]{64}$/.test(digest)) throw new Error('The .sha256 file holds no SHA-256 digest');
    return digest;
}

export function sha256(bytes) {
    return createHash('sha256').update(bytes).digest('hex');
}

export function verifyChecksum(bytes, expected) {
    const actual = sha256(bytes);
    if (actual !== expected) {
        throw new Error(`Checksum mismatch: expected ${expected}, downloaded ${actual}`);
    }
}

async function download(url) {
    const response = await fetch(url, {
        headers: { 'User-Agent': 'wmb-table' },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`${url} responded ${response.status}`);
    return Buffer.from(await response.arrayBuffer());
}

async function latestVersion() {
    const body = await download(`https://api.github.com/repos/${REPO}/releases/latest`);
    return normalizeVersion(JSON.parse(body.toString('utf-8')).tag_name);
}

async function unpack(archive, version) {
    const workDir = await mkdtemp(join(tmpdir(), 'tts-normalize-'));
    await pipeline(Readable.from(archive), extractTar({ cwd: workDir }));
    const packageDir = join(workDir, releaseAsset(version).folder);

    const packagedVersion = (await readFile(join(packageDir, 'VERSION'), 'utf-8')).trim();
    if (packagedVersion !== version) {
        throw new Error(`The archive says it is ${packagedVersion}, not ${version}`);
    }
    return { workDir, packageDir };
}

async function install(packageDir, manifest) {
    await mkdir(TARGET_DIR, { recursive: true });
    for (const file of VENDORED_FILES) {
        await copyFile(join(packageDir, file), join(TARGET_DIR, file));
    }
    await writeFile(join(TARGET_DIR, 'manifest.json'), `${JSON.stringify(manifest, null, 4)}\n`);
}

async function main() {
    const version = process.argv[2] ? normalizeVersion(process.argv[2]) : await latestVersion();
    const asset = releaseAsset(version);

    const expected = parseChecksum((await download(asset.checksumUrl)).toString('utf-8'));
    const archive = await download(asset.url);
    verifyChecksum(archive, expected);

    const { workDir, packageDir } = await unpack(archive, version);
    try {
        const wasm = await readFile(join(packageDir, 'tts_normalize.wasm'));
        await install(packageDir, {
            version,
            source: asset.url,
            sha256: expected,
            wasmSha256: sha256(wasm),
        });
    } finally {
        await rm(workDir, { recursive: true, force: true });
    }

    const { size } = await stat(join(TARGET_DIR, 'tts_normalize.wasm'));
    console.log(`tts-normalize ${version} installed in resources/tts-normalize (${size} bytes)`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    await main();
}
