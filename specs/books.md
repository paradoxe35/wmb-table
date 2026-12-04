# Books Architecture

## Overview

The app shows two books: **An Exposition of the Seven Church Ages** (`bookId` 1, slug `church-ages`) and **Spiritual Building Stones** (`bookId` 2, slug `spiritual-building-stones`). Other books in the source data are ignored: only ids 1 and 2 are returned, filtered in SQL and in Tantivy.

The data comes in two parts:

- **Catalogue**: `resources/database/books.sqlite`, bundled and read-only. Titles, languages, chapters, sections and text packages.
- **Text**: one Tantivy index per language (a "book pack"), downloaded on demand to `~/.wmb-table/books/<lang>`. It holds both books for that language.

## Catalogue Database (`books.sqlite`)

Built from the Android app's `books.isar` by the `books_tool` in `scripts/isar-to-sqlite.zip` (slim mode). It keeps only the two books, their titles and languages, the `["text"]` packages, chapters and sections; the PDF layer tables are added afterwards (see [PDF Edition Layer](#pdf-edition-layer)). Isar ids are copied as they are; they are 64-bit, so the app joins on them in SQL only and addresses languages by `code`.

| Table                  | Purpose                                                                                  |
| ---------------------- | ---------------------------------------------------------------------------------------- |
| `book`                 | `isar_id`, `series_id`, `slug`, `title`                                                  |
| `book_title`           | A book in one language: `title`, `chapter_name`, `short_chapter_name`, `surfaces` (JSON) |
| `book_language`        | `code`, `title`, `native_title`, `is_rtl`, `stemmers_supported`, …                       |
| `book_package`         | Text pack per language: `file`, `file_size` (label such as `11.68 MB`), `url`, `type`    |
| `book_chapter`         | `idx` (the chapter id used everywhere), `chapter_index` (display label), `title`         |
| `book_chapter_section` | `line_index` (1-based line in the pack) and `title`                                      |
| `books_revision`       | Source revision number                                                                   |

Indexes: `book_title_book_language`, `book_title_language`, `book_chapter_title_idx`.

Notes:

- `chapter_index` is a label, not a number: it can be `''` (the Introduction), `7`, `38A`, `38B`. It often differs from `idx`. The UI looks the label up from the chapter list.
- Some titles are PDF-only (`surfaces = ["pdf"]`), and some text packages are listed at `0.00 MB` (empty index). Both count as "no text".

Opened by `src/main/database/books-db.ts` (same path rules as `data.sqlite`). If the file is missing or cannot be opened, the app logs and returns empty results. Queries live in `src/main/database/repositories/books.repository.ts`.

## Language Resolution

Books follow the library language, **per book**:

1. Use the library language when its title has `"text"` in `surfaces` and a `["text"]` package with a size above 0.
2. Otherwise use English (`FALLBACK_BOOK_LANGUAGE`) and set `isFallback: true`. The sidebar shows an `EN` badge.

`isFallback` is false when the library language is null or English. See `resolveBookLanguage` in `src/main/services/books/books.service.ts`.

Book, chapter, section and heading titles are title-cased by `books/book-title-case.ts`.

## Book Packs

| Item         | Value                                                             |
| ------------ | ----------------------------------------------------------------- |
| Archive      | `index-books-<lang>.zip` (URL in `book_package.url`)              |
| Fallback     | The same file name as a GitHub release asset                      |
| Install path | `~/.wmb-table/books/<lang>`                                       |
| Content      | A Tantivy index (`meta.json` and segments); `index/` is flattened |

`src/main/services/books/book-pack.service.ts`:

- Downloads only on user request, never automatically. Only the text pack is offered; no PDF.
- Primary URL first, then the GitHub asset; downloads resume (`lib/pack-archive.ts`, shared with sermon language packs).
- Refuses invalid language codes and languages with no text.
- A second install call for the same language joins the first.
- Lock files are skipped, `meta.json` is required, and a bad archive is deleted.
- A loaded index is closed before it is replaced.

### Pack updates

Each install writes `pack-manifest.json` next to the index (`book-pack-manifest.ts`):

| Field           | Source                                   |
| --------------- | ---------------------------------------- |
| `file`          | `book_package.file`                      |
| `fileSize`      | `book_package.file_size` (the label)     |
| `storagePath`   | `book_package.storage_path`              |
| `url`           | `book_package.url`                       |
| `booksRevision` | `books_revision.number`, for diagnostics |
| `installedAt`   | ISO time of the install                  |

`getBooks` sets `pack.updateAvailable` when the installed manifest and the current `book_package` row differ in:

- the storage path (the URL when there is no storage path), or
- the size, compared in bytes so `0.87MB` and `0.87 MB` match.

A new download host alone is not an update. `books_revision` is ignored: it is the upstream catalogue's revision and moves with any catalogue edit (titles, other books, PDF packages). A pack with no manifest (or an unreadable one), for example one installed by an older build, counts as current and gets a manifest from the current row. The catalogue only changes with an app release (`reference-db-refresh.yml`), so no network check is made.

The update is a normal install: the archive is downloaded and extracted into `.tmp-<lang>` first, then swapped in. The swap closes the book index, renames the old folder to `.old-<lang>`, moves the new one into place, puts the old one back if that fails, closes the index again (a read during the swap may have reopened the old files), and deletes `.old-<lang>`. A failed download or a bad archive leaves the installed pack untouched. The renderer shows one quiet `Nouvelle version` line per outdated pack above the book list (with the pack's language badge when it is a fallback pack or there are several, and the full sentence in its tooltip), with a small outlined `Mettre à jour` button, progress and a retry in place; it clears its chapter cache when the install finishes.

The mirror script (`scripts/mirror-to-github-release.sh`, `--books`, `--force-push-books`) copies the packs to the release and skips empty packs.

### Index fields

`book_id`, `chapter_index` (the `idx`), `line_index`, `content_kind` (`text`, `heading`, `epigraph`) and `unstemmed_content` (raw markup).

The Tantivy worker keeps book and sermon indexes in one cache, keyed `book:<lang>` and `sermon:<lang>`, with a residency budget of 1 per kind, so they do not evict each other.

## Markup

Pack lines carry light markup, parsed by `src/shared/book-markup.ts`:

| Markup                 | Meaning                                             |
| ---------------------- | --------------------------------------------------- |
| `^…^`                  | Scripture or emphasis (shown in italics)            |
| `*…*`                  | Bold passage                                        |
| `~[Title - 63-0901E]~` | Sermon citation (link to the sermon in the library) |
| `~[…]~` without an id  | Plain bracketed text (for example translator notes) |

`parseBookMarkup` returns segments whose joined `text` is exactly the plain text, so highlight, search and TTS offsets match the rendered text. `bookMarkupToPlainText` is used by search snippets, the AI tools and exports.

## PDF Edition Layer

The official PDF editions print no paragraph numbers (except the Spanish Church Ages, 2025). Readers cite the Church Ages by printed page and a Building Stone by its number and the footnote [n] that names the source sermon. The app never shows `line_index`; it stays the key of highlights, positions, scrolling, sections and `wmb://book` links.

Tables in `books.sqlite` (absent in older catalogues: the app then shows plain text):

| Table                | Purpose                                                                                                               |
| -------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `book_pdf_layer`     | `language_code`, `book_id`, `pack_storage_path`, `pack_file_size`: the text pack the layer was built from             |
| `book_pdf_chapter`   | `display_number` (Stone number), `pdf_title`, `start_page`, `end_page` per `chapter_idx`                              |
| `book_pdf_mark`      | Per line: `mark` = `page`, `paragraph_number`, `footnote` (`cite_ordinal` = which `~[…]~` it stands for) or `heading` |
| `book_pdf_reference` | A Stone's Reference list: `n`, `title`, `date`, `location`, `raw` per `language_code` and `chapter_idx`               |

- `char_offset` indexes the raw pack line, markup included, like search highlights. `src/main/services/books/book-pdf-marks.ts` maps it to plain-text offsets with `createBookPlainOffsetMapper` and `findBookInsertionRange`.
- The layer applies only while the installed pack is the one it was built for: the pack manifest's storage path and size must match `book_pdf_layer` (`book-pdf-layer.service.ts`). Otherwise nothing is shown rather than wrong references. A fallback-to-English book uses the `en` layer.
- A `heading` mark's `value` is the line the edition prints the heading before; chapter content comes back in that printed order.
- Pages are kept for the Church Ages only: a Stone is cited by number and footnote, and its pages restart in every stone.
- Reference `date`s resolve to a library sermon (`64-04-09` is read as `64-0409`); a location that starts with a plain paragraph number (`par. 23`, `pár.`, `Absch.`) opens the sermon at that paragraph.

Returned data (`src/shared/books.types.ts`):

- `BookChapterSummary.pdf`: `{ displayNumber, startPage?, endPage? }`
- `BookParagraph.reference` and `BookSearchLine.reference`: `{ page?, pageStart, pageBreaks: [{ offset, page }], paragraphNumber?, footnotes: [{ n, start, end }] }` in plain-text offsets; a footnote with `end > start` stands for the citation in that range
- `BookChapterContent.references`: `{ displayNumber, startPage?, endPage?, notes }`

Citations are written by `src/shared/book-citation.ts` with the edition's own words (`p.`/`pp.`, `S.` in German; `No.`, `n°`, `n.º`, `Nr.`): `p. 135`, `pp. 135–136`, `¶ 88 (p. 21)`, `No. 62 · [4]`. Highlights and subject references get a `bookCitation` from main (`book-line-citations.ts`) for their lists and PDF exports.

The reading view draws page labels and page turns as CSS content from data attributes. It shows no footnote number: every sermon citation, footnoted or not, reads inline as `[library title - readable date, § 23]`, drawn as CSS content while the citation text stays in the DOM, visually hidden (and `aria-hidden`), so selection, highlight, copy and TTS offsets are unchanged; read-aloud skips citations. The date is in the book's language; the part of day (matin, morning…) only when the app speaks that language. The place comes from the citation's Reference entry: its footnote's, else the only entry naming that sermon.

A library sermon has paragraphs, not pages, so a place is shown, and the sermon opened at it, only when it names paragraphs (par., pars, pár., párr., párrafos, parágrafo, пар., п., п.п., Absch., Abschn., ndime) numbered the way the library translation the sermon opens in numbers them; it reads `§ X` in every language, the "E-" (or Cyrillic "Е-") of the older tape transcripts left out (`§ 23` for `par. E-23`). A mixed place keeps its paragraphs only (`COD pg. 953-955, par. 151-152` reads `§ 151-152`); the Seals and COD books number their paragraphs like the sermons. Pages (pg., p., página, Seite, стр., pahina, "Seal's Book pg. 129"), the Church Ages book's places ("Church Age Book pg. 43 / par. 90", "CAB par. 149", "Libro Edades par. 180", "Gde-ZA-Buch"), questions (Q-No.), magazine numbers (`(Vol.2 No.17)`), bare numbers and a place naming a second quoted source are never shown. The label and the click come from one place, read for the sermon the citation opens: an entry dating another sermon gives none.

Which numbers fit each translation was checked once, offline, against the Stones' quotes in every language that has Stones (the v6 sermon packs): the share of entries whose quote is within two paragraphs of the cited ones, among those whose quote is found in that translation. A numbering is kept at 80 % or more of ten or more entries; the rule is keyed by language and translation id (the app labels the unattributed French translation "T4"):

| Library translation (id) | `par. 23`                       | `par. E-23`       | Rule          |
| ------------------------ | ------------------------------- | ----------------- | ------------- |
| en (0)                   | 87 % of 1607                    | 31 % of 442       | plain numbers |
| fr SHP (2)               | 81 % of 660                     | 88 % of 131       | both          |
| fr VGR (3)               | 91 % of 613                     | 0 % of 14         | plain numbers |
| fr "-" / T4 (4)          | 84 % of 122                     | —                 | plain numbers |
| es MH (1)                | 17 % of 1123                    | 97 % of 126       | "E" numbers   |
| es VGR (2)               | 90 % of 900                     | 0 % of 13         | plain numbers |
| de MH (1)                | 9 % of 243                      | 93 % of 14        | "E" numbers   |
| de VGR (2)               | 90 % of 382                     | 5 % of 22         | plain numbers |
| pt MH A (1), MH B (2)    | 11 %, 13 %                      | 98 % of 62, of 53 | "E" numbers   |
| pt VGR (3)               | 91 % of 195                     | 0 % of 5          | plain numbers |
| it VGR (2)               | 94 % of 196                     | 0 % of 2          | plain numbers |
| nya VGR (2)              | 95 % of 21                      | —                 | plain numbers |
| ru VGR (6)               | 95 % of 235                     | 0 % of 10         | plain numbers |
| it MH (1)                | 38 % of 80                      | 1 entry           | none          |
| ru Рига (4)              | 79.8 % of 104                   | 1 entry           | none          |
| ru others, ro, ceb, zh   | under 80 % or under ten entries |                   | none          |
| any other translation    | not checked                     |                   | none          |

A sermon not in the library is taken as numbered like the current transcripts; nothing opens then. With no place, the citation opens the sermon at its top, with nothing flashed. Nothing reads a sermon to decide.

A footnote with no citation in the text shows the same label, built from its Reference entry. The Reference list keeps the printed entries, their quoted title as printed and their place written the same way, with the comma before it; a date printed day first, `(25-09-57)` or `(01.09.63у)`, reads as the sermon code `(57-0925)`, `(63-0901M)` when it is the date of the entry's sermon (у, д, в are morning, afternoon, evening). It lists those a footnote in the chapter points to or whose sermon the text cites; a chapter the layer placed no footnote in keeps them all, unless the edition prints it together with a sibling (101 for 101A and 101B) whose footnotes the list belongs to. The list is hidden when nothing is left. An entry cut short in the data (it ends on `-` or `(`, a parenthesis stays open, or a quote opens and none closes it) is completed from its sermon, keeping all that is printed: `“L’Influence” (63-0112, par. E-14` reads `“L’Influence” (63-0112)` and its place. With no sermon in the library or footnoted citation, the chapter's only citation with the same title and a date that fits what is left completes it (`"Dédicace" (11-11-` reads `"Dédicace" (62-1111)` from `[Dédicace - 62-1111]`); with none, the broken date goes: `"Dédicace"`.

### Layer data

All four tables are `WITHOUT ROWID`. The mark key is `language_code, book_id, chapter_idx, line_index, mark, char_offset, value`, so it is also the per-chapter index. Reference `date`s are stored in sermon id form (`63-0901M`; a day-first `20-08-50E` becomes `50-0820E`).

Marks (`char_offset` is into the raw pack line, markup included, like the search highlights; `0` is the line start):

| `mark`             | `value`                               | Notes                                                                                                                           |
| ------------------ | ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `page`             | printed page label                    | One per page change; the first mark of a chapter is its start page. Labels go up within a chapter.                              |
| `paragraph_number` | printed ¶ number                      | Only editions that print them (es Church Ages).                                                                                 |
| `footnote`         | `n` of `[n]`                          | `cite_ordinal` = index of the line's `~[…]~` citation it stands for (then `char_offset` is that citation's start), else `NULL`. |
| `heading`          | `line_index` the PDF prints it before | On a heading line (`content_kind` 1), only when the PDF places it elsewhere than the pack.                                      |

Footnote notes:

- A number can be used again for the same source (`[7]` several times). The first use of each number reads 1, 2, 3… in reading order.
- Markers printed together (`[2] [3] [4]`) share one `char_offset`; order them by `value` as a number.
- Some editions (hye) print the marker before the excerpt; the mark then sits at the excerpt's first word.
- A footnote takes a citation only when the citation and the Reference entry name the same sermon date, or when no date is known on either side and the marker sits on the exact word.

Pages are labels of the edition being read: "p. 135" in English is not "p. 135" in German. en/fr count from the cover; de/es count from chapter 1, so their Introduction has no page. Stones whose PDF prints no folios have no page marks and no `start_page`.

### Building the layer

`scripts/books-pdf-layer/` (Python 3.13 and PyMuPDF, pinned in `requirements.txt`; Node only to read the Tantivy packs with the binding the app uses, `dump-book-pack.mjs`). Python was kept because the alignment needs PyMuPDF's per-glyph positions, flags and fonts (overprinted titles, rotated pages, mojibake fonts); there is no Node library with the same output, and the step runs offline.

```
pip install -r scripts/books-pdf-layer/requirements.txt
python3 -I scripts/books-pdf-layer/build.py [--languages en,fr] [--force] [--cache tmp/books-pdf] [--previous <books.sqlite>] [--report out.json]
python3 -I scripts/books-pdf-layer/validate.py resources/database/books.sqlite [tmp/books-pdf]
python3 -I -m unittest discover -s scripts/books-pdf-layer/tests
```

1. Candidates: languages with a non-empty `["text"]` package and a title whose `surfaces` has both `text` and `pdf`, for books 1 and 2.
2. Sources: the PDF pack `index-books-<code>-pdf.zip` is read by HTTP range requests (central directory, then `pdf/1.pdf` and `pdf/2/*.pdf` only); the text pack is downloaded and dumped. Both are cached in `--cache`.
3. Alignment: pack words against PDF words (unique 8/6/4-gram anchors, then difflib), case, accents, hyphens and apostrophes folded; CJK by character. Private font encodings (hu, ro) are learned from a first alignment and undone.
4. Stones are paired with the PDF whose shingles cover at least 60% of the chapter and whose number is the chapter label (`38A`/`38B`, `132A`/`132B`, fr `101A`/`101B` share one PDF; the other half has no PDF).
5. Validation (`validate.py`) runs before writing: layer matches the catalogue pack, chapters exist, pages go up, footnote first uses go up, offsets inside the line, citations at `cite_ordinal`, heading targets exist, no empty Reference.
6. Idempotent: `sources.json` records each language's text pack, PDF pack (ETag, size) and result. A language is rebuilt only when one of them or `LAYER_VERSION` changes; otherwise its rows are copied from `--previous`. The file is untouched when nothing changed.

Confidence rules (`quality.py`): a chapter's marks are written only when 85% of its pack words align. Page marks need ≥ 95% exact and none more than 3 words off, labels only going up, and folios agreeing with the edition's offset on 95% of numbered pages. Footnotes need 90% of a Stone's markers placed on an exact word. Paragraph numbers need ≥ 50 printed, 95% counting up by one and 95% placed. A Reference list is kept only when it counts 1, 2, 3… as printed; entries with no text are dropped. Book level: Church Ages needs 80% of its numbered chapters with pages; Stones need 80% of chapters paired and 90% of all markers placed. Otherwise no `book_pdf_layer` row is written for that book.

The `reference-db-refresh` workflow runs the tests and the builder after regenerating `books.sqlite` (with `--previous` = the committed file), and opens the refresh PR when the layer or `sources.json` changed.

## Document Identity

```ts
type BookTab = BaseDocumentTab & {
    type: 'book';
    bookId: number;
    bookChapter: number; // book_chapter.idx
    bookLanguageCode: string; // after the English fallback
};
```

| Key                 | Format                                          |
| ------------------- | ----------------------------------------------- |
| Identity / position | `book:<lang>:<bookId>:<chapter>`                |
| Tab key             | `book:<bookId>:<chapter>:<lang>`                |
| Paragraph reference | 1-based `line_index`                            |
| Link                | `wmb://book/<bookId>/<lang>/<chapter>[/<line>]` |

History entries are recorded under the library language. Highlights and subject items store the book identity and are synced; history is not.

## IPC Channels

| Channel                   | Args                              | Returns                      |
| ------------------------- | --------------------------------- | ---------------------------- |
| `books:getBooks`          | `libraryLang`                     | `BookSummary[]`              |
| `books:getChapters`       | `bookId, langCode`                | `BookChapterSummary[]`       |
| `books:getChapterContent` | `bookId, langCode, chapter`       | `BookChapterContent \| null` |
| `books:search`            | `libraryLang, query, page, mode?` | `BookSearchResult`           |
| `books:installPack`       | `langCode`                        | void                         |
| `books:deletePack`        | `langCode`                        | void                         |
| `books:getInstalledPacks` | none                              | `InstalledBookPack[]`        |

- `getChapters` and `getChapterContent` take the resolved language (`BookSummary.languageCode`).
- `getChapterContent` rejects with `Book pack "<lang>" is not installed` when the pack is missing.
- `search` groups hits by chapter (20 per page) and lists languages whose pack is missing in `missingPackLanguages`.

Types: `src/shared/books.types.ts`.

## Push Channels

| Channel                         | Payload                                        |
| ------------------------------- | ---------------------------------------------- |
| `push:bookPackDownloadProgress` | `{ languageCode: string, percentage: number }` |
| `push:bookPackInstalled`        | `{ languageCode: string }`                     |
| `push:bookPackInstallFailed`    | `{ languageCode: string, error: string }`      |

## AI and MCP

`src/main/services/ai/tools/book.tools.ts` adds four read-only tools, available in the chat and over MCP:

- `getBooks({ languageCode? })`
- `getBookChapters({ bookId, languageCode? })`
- `searchBooks({ query, languageCode?, mode?, limit?, cursor? })`: grouped by chapter, snippets cut to about 300 characters, default limit 5
- `getBookContent({ bookId, chapter, languageCode?, startLine?, maxLines? })`: plain text in the printed order, at most 50 lines or 12,000 characters per page. The text carries `[p. 135]` where a printed page starts and `[^4]` after the passage a Stone footnote stands for; a Stone page also returns its `references`.

Each line and search match has `citation` (the ready citation, e.g. "An Exposition of the Seven Church Ages, p. 135" or "Spiritual Building Stone No. 62, [4] “The Seventh Seal” (63-0324E), par. 23"), `wmbUrl` and `lineKey`, an internal key for `startLine` that is never cited. A missing pack returns `{ error, packMissing: true, languageCode }`. Answers cite books as `[{citation}]({wmbUrl})`, never with §.

## Refreshing the Catalogue

The `reference-db-refresh` workflow extracts `books.isar` next to `db.isar`, runs `books_tool compare` against the committed `books.sqlite`, and when the tables differ regenerates the file and opens a PR with a "Books database" summary. The comparison is on table contents, not bytes.

## Document Types From Newer Versions

Books are the first document type added after release, and older versions receive synced book highlights and subject items they cannot open. So that the next new type does not repeat this, `src/shared/document-type.ts` exports `isKnownDocumentType` and `hasKnownDocumentType`:

- `useOpenDocumentRequest` and the tabs store refuse an unknown type: no tab is created, the pending navigation is cleared and the message `Ce document nécessite une version plus récente de Wmb Table.` is shown.
- Saved tabs of an unknown type are dropped when the tabs are read at startup (`tabs.repository`).
- History, highlights and subjects show such items with a neutral `FileUnknownOutlined` icon and a `Document` tag.
- A note reference to an unknown type shows the same message in the reference preview, with nothing to open.
- `getDocumentIdentityKey` gives an unknown identity its own `unknown:<json>` key.
