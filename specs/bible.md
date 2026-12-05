# Bible Architecture

## Overview

The app supports multiple Bible versions per language. Each Bible is a standalone SQLite file opened read-only. Only one Bible is active at a time. No Bible ships with the installer: every version is downloaded from the GitHub release.

## Database Schema

Each Bible file contains a single table and an FTS5 virtual table for full-text search.

### `bible_verses`

| Column      | Type | Description                           |
| ----------- | ---- | ------------------------------------- |
| `id`        | TEXT | Primary key (e.g. `002RtB2ShziXO7Yq`) |
| `book_name` | TEXT | Human-readable name (e.g. `Luc`)      |
| `book`      | TEXT | Book code (e.g. `42N`)                |
| `testament` | TEXT | `OT` or `NT`                          |
| `chapter`   | TEXT | Chapter number                        |
| `verse`     | TEXT | Verse number                          |
| `content`   | TEXT | Full verse text                       |

### `bible_verses_fts` (FTS5)

```sql
CREATE VIRTUAL TABLE bible_verses_fts USING fts5(
  content, book_name,
  content='bible_verses', content_rowid='rowid',
  tokenize='unicode61'
);
```

Maintained by `AFTER INSERT/DELETE/UPDATE` triggers on `bible_verses`.

## File Naming

```
bible.{langCode}-{abbreviation}.sqlite
```

Examples:

- `bible.fr-lsg.sqlite` (French Louis Segond)
- `bible.en-kjv.sqlite` (English King James Version)

## Version Index

`bible-index.json` on the GitHub release lists every version:

```json
[
    {
        "langCode": "fr",
        "abbreviation": "lsg",
        "name": "Louis Segond",
        "fileName": "bible.fr-lsg.sqlite",
        "type": "remote"
    }
]
```

`type` is always `remote`; the app ignores it (releases up to 2.2.2 merged it with a bundled index in which KJV and LSG were `local` and won over the remote entries).

The index is fetched with `githubDownload` (`src/main/lib/github.ts`): through the public release URL without a token, so the API rate limit does not apply, and through the API with `MAIN_VITE_GITHUB_TOKEN` (private repository). It is cached for 24 hours under `bible-index`. When a fetch fails, the stale copy is used, then the `bible-remote-index` copy older releases cached (it lacks KJV and LSG, so it is only an offline fallback and is removed after the next fetch). Offline on a first launch the index is empty: no version is listed and the `Bible` tab says the list loads once online. The renderer asks again on the window `online` event.

Each language's default version comes first in the index (`isDefault` in `scripts/bible-db/config.mjs`): KJV for English, LSG for French.

## Bible Language

The Bible follows the library language:

1. The library language, when the index lists a version of it.
2. Otherwise English.
3. Otherwise none (empty or unavailable index).

A downloaded Bible of another language never stands in. When no version of the Bible language is downloaded, the active Bible is closed and the `Bible` tab offers the first version of that language to download. `resolveBibleLanguage` and `resolveBibleVersionsForDisplay` (`bible.service.ts`) apply the rule; the version list (`bible:getVersions`), the active Bible (`switchBibleForLanguage`), the activation after a download, the AI tools' default language (`ai-bible.repository.getBibleLanguage`), the MCP server and the generation environment all go through them. An explicit version or language asked by the AI is still served when it is downloaded.

Once a version of the Bible language is downloaded, the other versions of that language stay downloadable from « Télécharger d'autres versions ».

## Storage Location

Every Bible is downloaded to `~/.wmb-table/databases/bibles/bible.{lang}-{abbr}.sqlite`.

## First Download and Selection

`activeBibleVersionAbbreviation` (configuration table) is the selected version.

- **Fresh install**: no selection and no Bible file on disk. Once the index is in, the renderer (`useBibleSetup`) calls `bible:claimFirstDownload`. The main process picks the first version of the Bible language (`getFirstBibleToDownload`), stores it as the selection, then the renderer starts the usual download with its progress. Since the selection is stored first, the claim happens once: not again on the next launch, after a failed download, or after the file is removed.
- **Existing users of 2.2.2 and older**: they always had a selection, since KJV was bundled and always resolved. When the selected file is gone (the bundled KJV and LSG), `switchBibleLanguage` keeps the selection instead of clearing it, nothing is downloaded on its own, and the `Bible` tab offers the first version of the language, which is LSG for French and KJV for English. The selection is replaced only when another version is opened.
- A downloaded version becomes active when it is the only downloaded version of the Bible language.

A Bible tab whose version is not downloaded shows a download prompt instead of an empty chapter.

## Version Switching

1. User picks a version in the version select of the right column's Bible tab (`CompactVersionSelector`), or clicks « Utiliser cette version » in the « Versions bibliques » modal (`BibleVersionsModal`)
2. IPC `bible:switchVersion(abbreviation)` called
3. Service closes current Bible DB, opens new one (read-only, mmap 256MB)
4. `bible-version-changed` event fires, UI reloads book index

`switchBibleForLanguage(langCode, selected)` opens the selected version when it is downloaded, else the first downloaded version of the Bible language, else nothing.

## Note Bible References

Verses saved in notes are **snapshots** — the full `BibleBook` object (id, bookName, chapter, verse, content) is stored at the time of creation. This means:

- Saved references always display correctly regardless of the active Bible version
- Verse IDs are specific to the Bible file they came from
- Adding verses uses whichever Bible is currently active

## IPC Channels

| Channel                    | Args                                   | Returns              |
| -------------------------- | -------------------------------------- | -------------------- |
| `bible:getIndexes`         | none                                   | `BibleIndex`         |
| `bible:getBooks`           | `BookRequest`                          | `BibleBook[]`        |
| `bible:search`             | `query, pageNumber, testament?, mode?` | `BibleSearchResult`  |
| `bible:getVersions`        | none                                   | `BibleVersionInfo[]` |
| `bible:getAllVersions`     | none                                   | `BibleVersionInfo[]` |
| `bible:getActiveVersion`   | none                                   | `BibleVersionInfo`   |
| `bible:switchVersion`      | `abbreviation`                         | void                 |
| `bible:downloadVersion`    | `abbreviation`                         | void                 |
| `bible:refreshIndex`       | none                                   | `BibleVersionInfo[]` |
| `bible:claimFirstDownload` | none                                   | `string \| null`     |

`mode` is `all` (default), `any` or `exact`; it is turned into an FTS5 query by `buildFtsMatchQuery` in `src/main/database/fts-query.ts`.

## Push Channels

| Channel                      | Payload                                        |
| ---------------------------- | ---------------------------------------------- |
| `push:bibleDownloadProgress` | `{ abbreviation: string, percentage: number }` |
| `push:bibleDownloaded`       | `{ abbreviation: string }`                     |

## Creating a New Bible File

A Bible SQLite file must contain:

1. The `bible_verses` table with all verses
2. The `bible_verses_fts` FTS5 virtual table
3. The FTS5 triggers for sync

See `src/main/database/bible-schema.ts` for the exact SQL.

Build it with `scripts/build-bible-db.mjs` and publish it with `mirror-to-github-release.sh` (see `dev-docs/data-and-packs.md`); the app lists it once it reads the new index.
