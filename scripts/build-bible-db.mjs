#!/usr/bin/env node
/**
 * Build Bible SQLite databases from supported free-license sources.
 *
 * Usage:
 *   node scripts/build-bible-db.mjs                  # Build & verify all resolved versions
 *   node scripts/build-bible-db.mjs darby kjv        # Build & verify specific versions
 *   node scripts/build-bible-db.mjs --force          # Delete & rebuild all from scratch
 *   node scripts/build-bible-db.mjs --force darby    # Force rebuild specific versions
 *   node scripts/build-bible-db.mjs --list           # List resolved versions
 *   node scripts/build-bible-db.mjs --missing        # Build only the versions the release lacks
 */

import { mkdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
    CONCURRENCY,
    OUTPUT_DIR,
    VERSION_BLUEPRINTS,
    RELEASE_DOWNLOAD_BASE,
    SUPPORTED_LANGUAGES_DB_PATH,
} from './bible-db/config.mjs';
import {
    fetchSourceBibleData,
    findMissingVersions,
    insertIntoIndex,
    resolveVersionCatalog,
    toIndexEntry,
} from './bible-db/catalog.mjs';
import {
    findBibleFileProblems,
    openOrCreateDatabase,
    syncBibleDatabase,
} from './bible-db/sqlite.mjs';

const INDEX_FILE = 'bible-index.json';

async function buildVersion(config, force) {
    mkdirSync(OUTPUT_DIR, { recursive: true });
    const dbPath = join(OUTPUT_DIR, config.fileName);
    const label = `${config.name} (${config.abbreviation})`;

    console.log(`\n${'─'.repeat(60)}`);
    console.log(`  ${label} [${config.source}]`);
    console.log(`${'─'.repeat(60)}`);

    const sourceData = await fetchSourceBibleData(config);
    if (!sourceData) {
        console.log(`  ✗ Could not fetch Bible content for "${config.abbreviation}", skipping.`);
        return 'error';
    }

    console.log(
        `  ${sourceData.chapterRows.length} chapters, ${sourceData.verseRows.length} verses fetched from ${config.source}`,
    );

    const { db, isNew } = openOrCreateDatabase(dbPath, force);
    const summary = syncBibleDatabase(db, sourceData);
    db.close();

    if (summary.finalVerseCount !== sourceData.verseRows.length) {
        console.error(
            `  ✗ INTEGRITY ERROR: DB has ${summary.finalVerseCount} verses but API returned ${sourceData.verseRows.length} verses.`,
        );
        return 'error';
    }

    const sizeMb = (statSync(dbPath).size / (1024 * 1024)).toFixed(1);

    if (isNew) {
        console.log(`  ✓ Created: ${summary.inserted} verses, ${sizeMb} MB`);
    } else if (summary.inserted === 0 && summary.updated === 0 && summary.deleted === 0) {
        console.log(`  ✓ Verified: ${summary.unchanged} verses accurate, ${sizeMb} MB`);
    } else {
        console.log(
            `  ✓ Synced: +${summary.inserted} inserted, ~${summary.updated} fixed, -${summary.deleted} orphans removed, ${summary.unchanged} ok, ${sizeMb} MB`,
        );
    }

    return summary.inserted === 0 && summary.updated === 0 && summary.deleted === 0 && !isNew
        ? 'unchanged'
        : 'built';
}

async function runParallel(versions, force) {
    let built = 0;
    let unchanged = 0;
    let errors = 0;
    const succeeded = [];

    for (let index = 0; index < versions.length; index += CONCURRENCY) {
        const batch = versions.slice(index, index + CONCURRENCY);
        const results = await Promise.all(batch.map((config) => buildVersion(config, force)));
        results.forEach((result, position) => {
            if (result === 'built') built++;
            else if (result === 'unchanged') unchanged++;
            else errors++;
            if (result !== 'error') succeeded.push(batch[position]);
        });
    }

    return { built, unchanged, errors, succeeded };
}

function writeIndex(entries) {
    const indexPath = join(OUTPUT_DIR, INDEX_FILE);
    mkdirSync(OUTPUT_DIR, { recursive: true });
    writeFileSync(indexPath, JSON.stringify(entries, null, 4) + '\n');
    console.log(`\nindex: ${indexPath} (${entries.length} versions)`);
}

async function fetchReleaseIndex() {
    const response = await fetch(`${RELEASE_DOWNLOAD_BASE}/${INDEX_FILE}`);
    if (!response.ok) {
        throw new Error(`Could not fetch the release ${INDEX_FILE}: HTTP ${response.status}`);
    }
    return response.json();
}

async function isOnRelease(fileName) {
    const response = await fetch(`${RELEASE_DOWNLOAD_BASE}/${encodeURIComponent(fileName)}`, {
        method: 'HEAD',
    });
    return response.ok;
}

// Checks a release file the index does not list; the copy is deleted so the mirror never uploads it.
async function checkReleaseFile(blueprint) {
    mkdirSync(OUTPUT_DIR, { recursive: true });
    const path = join(OUTPUT_DIR, `${blueprint.fileName}.release`);
    const response = await fetch(
        `${RELEASE_DOWNLOAD_BASE}/${encodeURIComponent(blueprint.fileName)}`,
    );
    if (!response.ok) {
        return [`download failed: HTTP ${response.status}`];
    }
    writeFileSync(path, Buffer.from(await response.arrayBuffer()));
    try {
        return findBibleFileProblems(path);
    } finally {
        rmSync(path, { force: true });
    }
}

function writeBuildManifest(indexPath, versions, skippedLanguages, skippedVersions) {
    const manifest = {
        generatedAt: new Date().toISOString(),
        versions: versions.map((version) => ({
            langCode: version.langCode,
            abbreviation: version.abbreviation,
            name: version.name,
            fileName: version.fileName,
            source: version.source,
            sourceVersionId: version.sourceVersionId,
        })),
        skippedLanguages,
        skippedVersions,
    };

    writeFileSync(indexPath, JSON.stringify(manifest, null, 4) + '\n');
    console.log(`build manifest: ${indexPath}`);
}

const args = process.argv.slice(2);
const listFlag = args.includes('--list');
const missingFlag = args.includes('--missing');
const forceFlag = args.includes('--force');
const versionArgs = args.filter((arg) => !arg.startsWith('--'));

const { versions, skippedLanguages, skippedVersions } = await resolveVersionCatalog({
    supportedLanguagesDbPath: SUPPORTED_LANGUAGES_DB_PATH,
});
const versionMap = new Map(versions.map((version) => [version.abbreviation, version]));

if (listFlag) {
    console.log('Available versions:');
    for (const version of versions) {
        console.log(
            `  ${version.abbreviation.padEnd(18)} ${version.name.padEnd(38)} (${version.langCode}) [${version.source}]`,
        );
    }

    if (skippedLanguages.length > 0) {
        console.log('\nSupported languages without a resolved free Bible version:');
        console.log(`  ${skippedLanguages.join(', ')}`);
    }

    if (skippedVersions.length > 0) {
        console.log('\nSkipped version candidates:');
        for (const skipped of skippedVersions) {
            console.log(`  ${skipped.abbreviation}: ${skipped.reason}`);
        }
    }
    process.exit(0);
}

if (missingFlag && versionArgs.length > 0) {
    console.error('Error: --missing picks the versions itself; do not name versions with it.');
    process.exit(1);
}

const releaseIndex = missingFlag ? await fetchReleaseIndex() : null;
const reused = [];
const replacements = new Set();
let versionsToBuild = versions;
if (releaseIndex) {
    const { toReuse, toBuild } = await findMissingVersions(
        VERSION_BLUEPRINTS,
        versions,
        releaseIndex,
        isOnRelease,
    );
    versionsToBuild = toBuild;
    for (const blueprint of toReuse) {
        const problems = await checkReleaseFile(blueprint);
        if (problems.length === 0) {
            console.log(`  ${blueprint.abbreviation}: release file checked, listed as it is`);
            reused.push(blueprint);
        } else if (versionMap.has(blueprint.abbreviation)) {
            console.log(
                `  ${blueprint.abbreviation}: release file rejected (${problems.join('; ')}), rebuilt but not listed; publish it with --force-push-bible, then run --missing again`,
            );
            versionsToBuild.push(versionMap.get(blueprint.abbreviation));
            replacements.add(blueprint.abbreviation);
        } else {
            console.log(
                `  ${blueprint.abbreviation}: release file rejected (${problems.join('; ')}) and no complete source, left unlisted`,
            );
        }
    }
} else if (versionArgs.length > 0) {
    versionsToBuild = versionArgs.map((abbreviation) => {
        const version = versionMap.get(abbreviation);
        if (!version) {
            console.error(
                `Error: Unknown version '${abbreviation}'. Use --list to see available versions.`,
            );
            process.exit(1);
        }
        return version;
    });
}

console.log(`Processing ${versionsToBuild.length} versions (${CONCURRENCY} in parallel)...`);
const { built, unchanged, errors, succeeded } = await runParallel(versionsToBuild, forceFlag);

console.log(`\n${'='.repeat(60)}`);
console.log(
    `Done: ${built} built, ${unchanged} unchanged, ${errors} errors, ${versionsToBuild.length} total`,
);
console.log(`${'='.repeat(60)}`);

if (releaseIndex) {
    const added = new Set(
        [...reused, ...succeeded]
            .map((version) => version.abbreviation)
            .filter((abbreviation) => !replacements.has(abbreviation)),
    );
    writeIndex(
        insertIntoIndex(
            releaseIndex,
            VERSION_BLUEPRINTS.filter((blueprint) => added.has(blueprint.abbreviation)),
        ),
    );
} else {
    const builtVersions = new Set(succeeded.map((version) => version.abbreviation));
    const listed = [];
    for (const version of versions) {
        if (builtVersions.has(version.abbreviation) || (await isOnRelease(version.fileName))) {
            listed.push(version);
        } else {
            console.log(`  ${version.abbreviation}: not built and not on the release, not listed`);
        }
    }
    writeIndex(listed.map(toIndexEntry));
    writeBuildManifest(
        join(OUTPUT_DIR, 'bible-build-manifest.json'),
        versions,
        skippedLanguages,
        skippedVersions,
    );
}

if (skippedLanguages.length > 0) {
    console.log(`\nNo free Bible version resolved for: ${skippedLanguages.join(', ')}`);
}
