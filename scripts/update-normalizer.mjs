/**
 * Replaces the speech text normalizer vendored in `resources/tts-normalize/` with a release of
 * pocket-tts-server's `tts-normalize-wasm` package, after checking the archive against the
 * `.sha256` published beside it.
 *
 * Usage: pnpm update:normalizer [version]   (the latest release when no version is given)
 */

import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { copyFile, mkdtemp, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { x as extractTar } from 'tar';

const REPO = 'paradoxe35/pocket-tts-server';
const TARGET_DIR = fileURLToPath(new URL('../resources/tts-normalize', import.meta.url));
export const VENDORED_FILES = ['tts_normalize.wasm', 'tts_normalize.js', 'tts_normalize.d.ts'];
const EXTRACTED_FILES = [...VENDORED_FILES, 'VERSION'];
const REGULAR_ENTRY_TYPES = new Set(['File', 'OldFile', 'Directory']);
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
    let response;
    try {
        response = await fetch(url, {
            headers: { 'User-Agent': 'wmb-table' },
            signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        });
    } catch (error) {
        throw new Error(`cannot reach ${url} (${error.cause?.code ?? error.message})`);
    }
    if (!response.ok) throw new Error(`${url} responded ${response.status}`);
    return Buffer.from(await response.arrayBuffer());
}

async function latestVersion() {
    const body = await download(`https://api.github.com/repos/${REPO}/releases/latest`);
    return normalizeVersion(JSON.parse(body.toString('utf-8')).tag_name);
}

/**
 * Extracts only the package folder and the files it is expected to hold. A link, device or any
 * other non-regular entry fails the whole archive: a release never needs one.
 */
async function extractPackage(archive, folder, workDir) {
    const refused = [];
    const wanted = new Set([`${folder}/`, ...EXTRACTED_FILES.map((file) => `${folder}/${file}`)]);
    const filter = (path, entry) => {
        if (!REGULAR_ENTRY_TYPES.has(entry.type)) {
            refused.push(`${entry.type} ${path}`);
            return false;
        }
        return wanted.has(path);
    };

    await pipeline(Readable.from(archive), extractTar({ cwd: workDir, filter }));
    if (refused.length > 0)
        throw new Error(`the archive holds non-regular entries: ${refused.join(', ')}`);
}

/** Unpacks the release archive into a temporary folder, removed once `use` is done with it. */
export async function withUnpackedRelease(archive, version, use) {
    let workDir;
    try {
        workDir = await mkdtemp(join(tmpdir(), 'tts-normalize-'));
        const { folder } = releaseAsset(version);
        await extractPackage(archive, folder, workDir);

        const packageDir = join(workDir, folder);
        const missing = EXTRACTED_FILES.filter((file) => !existsSync(join(packageDir, file)));
        if (missing.length > 0) throw new Error(`the archive lacks ${missing.join(', ')}`);

        const packagedVersion = (await readFile(join(packageDir, 'VERSION'), 'utf-8')).trim();
        if (packagedVersion !== version) {
            throw new Error(`the archive says it is ${packagedVersion}, not ${version}`);
        }
        return await use(packageDir);
    } finally {
        if (workDir) await rm(workDir, { recursive: true, force: true });
    }
}

async function stage(packageDir, stagingDir, manifest) {
    for (const file of VENDORED_FILES) {
        await copyFile(join(packageDir, file), join(stagingDir, file));
    }
    await writeFile(join(stagingDir, 'manifest.json'), `${JSON.stringify(manifest, null, 4)}\n`);

    if (sha256(await readFile(join(stagingDir, 'tts_normalize.wasm'))) !== manifest.wasmSha256) {
        throw new Error('the copied tts_normalize.wasm does not match its checksum');
    }
}

/**
 * Replaces `targetDir` with the package and its manifest in one rename, so a failure at any step
 * leaves the previous normalizer in place.
 */
export async function installAtomically(packageDir, targetDir, manifest) {
    const parent = dirname(targetDir);
    const stagingDir = await mkdtemp(join(parent, `.${basename(targetDir)}-staging-`));
    const previousDir = `${stagingDir}-previous`;
    try {
        await stage(packageDir, stagingDir, manifest);

        const hadPrevious = existsSync(targetDir);
        if (hadPrevious) await rename(targetDir, previousDir);
        try {
            await rename(stagingDir, targetDir);
        } catch (error) {
            if (hadPrevious) await rename(previousDir, targetDir);
            throw error;
        }
    } finally {
        await rm(stagingDir, { recursive: true, force: true });
        await rm(previousDir, { recursive: true, force: true });
    }
}

async function main() {
    const version = process.argv[2] ? normalizeVersion(process.argv[2]) : await latestVersion();
    const asset = releaseAsset(version);

    const expected = parseChecksum((await download(asset.checksumUrl)).toString('utf-8'));
    const archive = await download(asset.url);
    verifyChecksum(archive, expected);

    await withUnpackedRelease(archive, version, async (packageDir) => {
        const wasm = await readFile(join(packageDir, 'tts_normalize.wasm'));
        await installAtomically(packageDir, TARGET_DIR, {
            version,
            source: asset.url,
            sha256: expected,
            wasmSha256: sha256(wasm),
        });
    });

    const { size } = await stat(join(TARGET_DIR, 'tts_normalize.wasm'));
    console.log(`tts-normalize ${version} installed in resources/tts-normalize (${size} bytes)`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    try {
        await main();
    } catch (error) {
        console.error(`update:normalizer: ${error.message}`);
        process.exitCode = 1;
    }
}
