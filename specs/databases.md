# Database Architecture

The app uses several separate SQLite databases.

## 1. `data.sqlite` (Reference Data)

**Location:** `resources/database/data.sqlite` (bundled, read-only)

Contains all sermon metadata, language packs, translator info, and audio links. 14 tables, 68K+ rows. Opened read-only with mmap.

Key tables: `sermon`, `language`, `translator`, `audio`.

See `src/main/database/reference-db.ts` and `src/main/database/repositories/reference.repository.ts`.

## 2. `wmb-table.sqlite` (User Data)

**Location:** `~/.wmb-table/databases/wmb-table.sqlite`

User-created and personalized data. Managed by Drizzle ORM with migrations in `drizzle/`.

### Tables

| Table                    | Purpose                              | Synced |
| ------------------------ | ------------------------------------ | ------ |
| `configurations`         | App settings and UI preferences      | No     |
| `history`                | Document view history                | No     |
| `history_items`          | History entries                      | No     |
| `notes`                  | User notes                           | Yes    |
| `notes_references`       | Sermon paragraph references in notes | Yes    |
| `notes_bible_references` | Bible verse references in notes      | Yes    |
| `subjects`               | Subject/topic groups                 | Yes    |
| `subject_items`          | Items within subjects                | Yes    |
| `suggestions`            | Search suggestions                   | Yes    |
| `custom_documents`       | Uploaded PDF documents               | Yes    |
| `tabs`                   | Open document tabs (single row)      | No     |
| `audio_document_times`   | Audio playback positions             | No     |
| `backup_status`          | Last backup timestamp                | No     |

Schema: `src/main/database/schema.ts`

## 3. Bible SQLite (Per-Version)

**Location:** `resources/database/bible.*.sqlite` (local) or `userData/databases/bibles/` (downloaded)

One file per Bible version. Read-only. Contains `bible_verses` table + FTS5.

See [bible.md](./bible.md) for details.

## 4. `books.sqlite` (Books Catalogue)

**Location:** `resources/database/books.sqlite` (bundled, read-only)

Catalogue for the two books (Seven Church Ages and Spiritual Building Stones): titles per language, chapters, sections and text packages, plus the PDF layer (`book_pdf_layer`, `book_pdf_chapter`, `book_pdf_mark`, `book_pdf_reference`: printed pages, ¶ numbers, footnotes, Reference lists and heading positions of the official PDF editions). 11 tables, about 60K rows, 3.4 MB (1.1 MB gzipped). Opened read-only.

Regenerated from the Android app's `books.isar` by the `reference-db-refresh` workflow (`books_tool` in `scripts/isar-to-sqlite.zip`), which opens a PR when the tables change. The same workflow then rebuilds the PDF layer with `scripts/books-pdf-layer/build.py` (Python + PyMuPDF); only languages whose text or PDF pack changed are rebuilt.

The book text is not in this file. It comes from book packs (one Tantivy index per language) downloaded on demand to `~/.wmb-table/books/<lang>`.

See `src/main/database/books-db.ts`, `src/main/database/repositories/books.repository.ts` and [books.md](./books.md) for details.

## 5. `sync.sqlite` (Change Tracking)

**Location:** `~/.wmb-table/databases/sync.sqlite`

Tracks changes for Google Drive sync. 4 tables: `change_logs`, `sync_state`, `processed_changes`, `apply_failures`.

Schema: `src/main/database/sync-schema.ts`

## Key Patterns

- **Text primary keys** with `crypto.randomUUID()`
- **JSON-in-TEXT columns** serialized/deserialized in the repository layer
- **Read-only databases** opened with mmap (256MB) and cache pragmas
- **Testing:** in-memory SQLite via `_setDbForTesting()` helpers
- **Migrations:** single Drizzle migration in `drizzle/0000_panoramic_ultimatum.sql`
