# Books PDF layer

Preachers quote Brother Branham's books from the official PDF editions, so Wmb Table shows and cites them the same way. The book text packs (`index-books-<lang>.zip`, Tantivy) have the words but not the edition marks: no printed pages, no Stone footnotes or Reference lists, and about two-thirds of the section headings sit in the wrong place.

This builder reads the official PDF packs once, at build time, aligns them to the text packs, and writes what it finds into `resources/database/books.sqlite`. The app reads those tables at run time and never opens a PDF.

## What it writes

| Table                | Content                                                                                         |
| -------------------- | ----------------------------------------------------------------------------------------------- |
| `book_pdf_layer`     | One row per language: the text pack (path and size) the layer was built from                    |
| `book_pdf_chapter`   | Per chapter: printed number, PDF title, start and end page                                      |
| `book_pdf_mark`      | Marks on a text line: `page`, `paragraph_number`, `footnote`, `heading`, with their char offset |
| `book_pdf_reference` | Building Stones Reference lists: number, sermon title, date, paragraphs, raw text               |

The marks are keyed on the text pack's `line_index`, the same key highlights and reading positions use. The app applies the layer only when the installed pack's `pack-manifest.json` matches `book_pdf_layer`; otherwise it shows plain text with no references, never wrong ones.

- **Church Ages:** printed page starts, mid-paragraph page turns, true heading positions, and the printed ¶ numbers of the Spanish 2025 edition.
- **Spiritual Building Stones:** the footnote markers `[n]` and each Stone's Reference list.

## Usage

Needs Python 3 and Node (for `dump-book-pack.mjs`, which uses the app's Tantivy binding), from the repo root:

```sh
python3 -m pip install --requirement scripts/books-pdf-layer/requirements.txt
python3 -I scripts/books-pdf-layer/build.py
```

| Option              | Default                           | Meaning                                                          |
| ------------------- | --------------------------------- | ---------------------------------------------------------------- |
| `--db <file>`       | `resources/database/books.sqlite` | Database to write the layer into                                 |
| `--cache <dir>`     | `tmp/books-pdf`                   | Downloaded PDF parts and text pack dumps                         |
| `--previous <file>` | `--db` itself                     | Database whose rows are copied for languages that did not change |
| `--languages en,fr` | all                               | Only (re)consider these; the others keep their previous rows     |
| `--force`           | off                               | Rebuild even when the sources did not change                     |
| `--jobs <n>`        | up to 4                           | Languages built in parallel                                      |
| `--pylib <dir>`     | none                              | Extra directory holding PyMuPDF, if it is not installed globally |
| `--report <file>`   | none                              | Write a JSON report of what was rebuilt, kept or rejected        |

A language is rebuilt only when its text pack, its PDF pack (ETag and length) or the builder changed. Bump `LAYER_VERSION` in `build.py` when a builder change alters its output, so every language is rebuilt.

Check a built database, optionally against the cached pack lines:

```sh
python3 -I scripts/books-pdf-layer/validate.py resources/database/books.sqlite tmp/books-pdf
```

Run the tests:

```sh
python3 -I -m unittest discover -s scripts/books-pdf-layer/tests
```

## How it works

1. `sources.py` fetches only the PDFs it needs from the `-pdf.zip` packs with HTTP range requests, and dumps the text pack lines with `dump-book-pack.mjs`.
2. `pdf_extract.py`, `pdf_lines.py` and `glyph_map.py` pull the text, page numbers and footnotes out of the PDFs (PyMuPDF, pinned in `requirements.txt`).
3. `align.py` and `text_tokens.py` align the PDF words with the text pack lines.
4. `church_ages.py` and `building_stones.py` turn the alignment into marks and Reference lists; `marks.py` places them on lines.
5. `quality.py` holds the confidence thresholds. A family of marks is written for a chapter or book only when it passes them, so a poorly matching pair is left out. Armenian and Swahili Stones are rejected for this reason.
6. `layer_db.py` writes the tables.

`sources.json` records, per language, the pack versions the layer was built from and its quality figures (word match, folio agreement, page marks, heading moves). It is what lets a rerun skip unchanged languages, and its diff shows what a refresh changed.

## When it runs

- **CI** (`ci.yml`) runs the tests on every pull request.
- **`reference-db-refresh.yml`** regenerates `books.sqlite` from the Android app's `books.isar` (see `scripts/isar-to-sqlite.zip`), then rebuilds the layer with `--previous` pointing at the committed database, and opens a refresh pull request.
- **By hand**, after a change to the builder or to check one language: `python3 -I scripts/books-pdf-layer/build.py --languages fr --force`.

The full rules (citation styles, thresholds, coverage) are in `specs/books.md`.
