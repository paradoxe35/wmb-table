import { VERSION_BLUEPRINTS } from './config.mjs';
import { mapLocalLanguageToHelloaoLanguage, readSupportedLanguageCodes } from './languages.mjs';
import {
    fetchBibleDataForResolvedVersion,
    fetchHelloaoTranslationCatalog,
    getGetBibleAvailability,
    isHelloaoTranslationComplete,
} from './sources.mjs';

function buildResolvedVersion(blueprint, candidate) {
    return {
        abbreviation: blueprint.abbreviation,
        langCode: blueprint.langCode,
        name: blueprint.name,
        fileName: blueprint.fileName,
        source: candidate.source,
        sourceVersionId: candidate.id,
    };
}

async function resolveBlueprint(blueprint, helloaoTranslationsById) {
    const reasons = [];

    for (const candidate of blueprint.sourceCandidates) {
        if (candidate.source === 'getbible') {
            const availability = await getGetBibleAvailability(candidate.id);
            if (availability?.isCanonicalComplete) {
                return {
                    version: buildResolvedVersion(blueprint, candidate),
                    skipped: [],
                };
            }

            reasons.push(
                `${candidate.source}:${candidate.id} does not expose the full canonical 66-book set`,
            );
            continue;
        }

        if (candidate.source === 'helloao') {
            const translation = helloaoTranslationsById.get(candidate.id);
            const expectedLanguage = mapLocalLanguageToHelloaoLanguage(blueprint.langCode);
            if (
                isHelloaoTranslationComplete(translation) &&
                translation.language === expectedLanguage
            ) {
                return {
                    version: buildResolvedVersion(blueprint, candidate),
                    skipped: [],
                };
            }

            reasons.push(
                `${candidate.source}:${candidate.id} is missing, incomplete, or mapped to a different language`,
            );
        }
    }

    return {
        version: null,
        skipped: [{ abbreviation: blueprint.abbreviation, reason: reasons.join('; ') }],
    };
}

export function toIndexEntry(version) {
    return {
        langCode: version.langCode,
        abbreviation: version.abbreviation,
        name: version.name,
        fileName: version.fileName,
        type: 'remote',
    };
}

// Existing entries keep their order and content; a new version goes after those of its language.
export function insertIntoIndex(releaseIndex, versions) {
    const entries = [...releaseIndex];
    for (const version of versions) {
        const lastOfLanguage = entries.findLastIndex(
            (entry) => entry.langCode === version.langCode,
        );
        const nextLanguage = entries.findIndex(
            (entry) => entry.langCode.localeCompare(version.langCode) > 0,
        );
        const at = lastOfLanguage !== -1 ? lastOfLanguage + 1 : nextLanguage;
        entries.splice(at === -1 ? entries.length : at, 0, toIndexEntry(version));
    }
    return entries;
}

/**
 * Configured versions the release index does not list: a file already on the release is reused
 * once it passes validation, any other is built from its resolved source.
 */
export async function findMissingVersions(blueprints, resolvedVersions, releaseIndex, isOnRelease) {
    const listed = new Set(releaseIndex.map((entry) => entry.abbreviation));
    const resolved = new Map(resolvedVersions.map((version) => [version.abbreviation, version]));
    const toReuse = [];
    const toBuild = [];
    for (const blueprint of blueprints.filter((candidate) => !listed.has(candidate.abbreviation))) {
        if (await isOnRelease(blueprint.fileName)) {
            toReuse.push(blueprint);
        } else if (resolved.has(blueprint.abbreviation)) {
            toBuild.push(resolved.get(blueprint.abbreviation));
        } else {
            console.log(
                `  ${blueprint.abbreviation}: no complete source and no release file, skipped`,
            );
        }
    }
    return { toReuse, toBuild };
}

export async function resolveVersionCatalog({ supportedLanguagesDbPath }) {
    const supportedLanguages = new Set(readSupportedLanguageCodes(supportedLanguagesDbPath));
    const helloaoTranslations = await fetchHelloaoTranslationCatalog();
    const helloaoTranslationsById = new Map(
        helloaoTranslations.map((translation) => [translation.id, translation]),
    );

    const versions = [];
    const skippedVersions = [];

    for (const blueprint of VERSION_BLUEPRINTS) {
        if (!supportedLanguages.has(blueprint.langCode)) {
            continue;
        }

        const resolution = await resolveBlueprint(blueprint, helloaoTranslationsById);
        if (resolution.version) {
            versions.push(resolution.version);
        } else {
            skippedVersions.push(...resolution.skipped);
        }
    }

    const resolvedLanguages = new Set(versions.map((version) => version.langCode));
    const skippedLanguages = [...supportedLanguages]
        .filter((language) => !resolvedLanguages.has(language))
        .sort((left, right) => left.localeCompare(right));

    return {
        versions: versions.sort((left, right) => left.langCode.localeCompare(right.langCode)),
        skippedLanguages,
        skippedVersions,
    };
}

export async function fetchSourceBibleData(config) {
    return fetchBibleDataForResolvedVersion(config);
}
