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

Within a language the index follows the order of `scripts/bible-db/config.mjs`: KJV and LSG come first.

`isBibleIndexCurrent` is false only while no index was fetched or only the old release's copy is cached: that copy lacks KJV and LSG, so the screens below show the offline message instead of a download, and ask once for the index when they open. A stale copy of the current index is trusted; offline its download fails with the usual error. Nothing is shown while the first fetch is in flight.

## Bible Language

The Bible follows the library language. When the index has no version of it, King James (`kjv`) stands in; a downloaded Bible of another language never does. `resolveBibleVersionsForDisplay` (`bible.service.ts`) applies the rule to the version list (`bible:getVersions`), the active Bible (`switchBibleForLanguage`, which closes the Bible of the previous language) and the activation after a download; the MCP server and the AI generation environment take the active version from it.

## Downloading a Bible

Nothing is downloaded on its own, as with the book packs. While no version of the Bible language is downloaded, the right column's `Bible` tab, the note references picker (`BibleContent`) and the Bible search show `NoBibleState`: the version picker's download button for the first version of the language (or `kjv`), with its progress ring. A Bible tab whose version is not downloaded, or not in the version list, shows a `Result` with that version's download button, like the book view's missing pack. Once a version of the language is downloaded, « Télécharger d'autres versions » offers the others, as before.

After a download, the version becomes active when it is the only downloaded version of the Bible language; when no Bible is active at that point (two downloads finished together), the normal language resolution opens one. A download of a language the user has since left is not opened.

## Storage Location

Every Bible is downloaded to `~/.wmb-table/databases/bibles/bible.{lang}-{abbr}.sqlite`.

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

| Channel                  | Args                                   | Returns              |
| ------------------------ | -------------------------------------- | -------------------- |
| `bible:getIndexes`       | none                                   | `BibleIndex`         |
| `bible:getBooks`         | `BookRequest`                          | `BibleBook[]`        |
| `bible:search`           | `query, pageNumber, testament?, mode?` | `BibleSearchResult`  |
| `bible:getVersions`      | none                                   | `BibleVersionInfo[]` |
| `bible:getAllVersions`   | none                                   | `BibleVersionInfo[]` |
| `bible:getActiveVersion` | none                                   | `BibleVersionInfo`   |
| `bible:switchVersion`    | `abbreviation`                         | void                 |
| `bible:downloadVersion`  | `abbreviation`                         | void                 |
| `bible:refreshIndex`     | none                                   | `BibleVersionInfo[]` |
| `bible:isIndexCurrent`   | none                                   | `boolean`            |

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
