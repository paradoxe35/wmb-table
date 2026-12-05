# Developer guide

This guide is for people working on Wmb Table's code and data. It is not published on the website; the user guide lives in [`docs/`](../docs) (VitePress, published to wmb-table.web.app).

| Page                                          | What it covers                                                                 |
| --------------------------------------------- | ------------------------------------------------------------------------------ |
| This page                                     | Setup, project layout, everyday commands                                       |
| [Data and packs](data-and-packs.md)           | The bundled databases, the downloadable packs, and how each one is regenerated |
| [Testing and release](testing-and-release.md) | Unit, integration and end-to-end tests, CI, and how a release is made          |

Architecture notes for single features are in [`specs/`](../specs): [databases](../specs/databases.md), [Bible](../specs/bible.md), [books](../specs/books.md) and the [feature roadmap](../specs/feature-roadmap.md).

## Setup

You need Node.js 20 or newer (CI uses 22) and pnpm 9 or newer.

```bash
pnpm install       # also downloads Electron and rebuilds native modules for it
cp .env.sample .env
pnpm dev
```

`.env` is optional for local work and is never committed. Its variables:

| Variable                                                           | Used for                                                               |
| ------------------------------------------------------------------ | ---------------------------------------------------------------------- |
| `VITE_GITHUB_OWNER`, `VITE_GITHUB_REPO`, `VITE_GITHUB_RELEASE_TAG` | The GitHub release that serves as the pack fallback (default `v1.0.0`) |
| `MAIN_VITE_GITHUB_TOKEN`                                           | Optional token for GitHub API calls, to avoid rate limits              |
| `MAIN_VITE_GOOGLE_DRIVE_CREDENTIALS`                               | Google Drive OAuth client JSON, for sync                               |
| `VITE_DOCS_LINK`                                                   | Link to the user guide                                                 |

If native modules break after switching Node or Electron versions, run `pnpm rebuild:electron`.

## Project layout

```
src/
  main/        Electron main process
    database/  SQLite access (better-sqlite3 + Drizzle), repositories
    ipc/       IPC handlers, one file per area
    services/  features: search (Tantivy worker), books, Bible, language packs, TTS, AI, MCP, sync
    lib/       paths, GitHub, pack download and extraction helpers
    cli/       command-line entry points (MCP server)
  preload/     the `window.api` bridge
  renderer/    React UI: views, components, zustand stores, i18n, styles
  shared/      code and types used by both sides (search tokenizing, book markup and citations, links)
resources/     bundled files: reference databases, Bibles, icons, TTS catalogue, speech text normalizer
drizzle/       migrations of the user database
scripts/       build, data and release tooling (see Data and packs)
tests/         unit, integration and e2e tests (see Testing and release)
docs/          user guide and website (fr, en, es)
specs/         architecture notes
```

At run time the app keeps its data in `~/.wmb-table/`: `databases/` (user data), `indexes/` (sermon packs), `books/` (book packs), plus TTS, audio and AI model caches.

## Everyday commands

| Command                             | What it does                                     |
| ----------------------------------- | ------------------------------------------------ |
| `pnpm dev`                          | Run the app with hot reload                      |
| `pnpm build`                        | Build into `out/`                                |
| `pnpm package`                      | Build installers for this system into `release/` |
| `pnpm test` / `pnpm test:watch`     | Unit and integration tests (Vitest)              |
| `pnpm test:e2e`                     | End-to-end tests against the built app           |
| `pnpm typecheck`                    | TypeScript for main, preload and renderer        |
| `pnpm lint` / `pnpm lint:fix`       | ESLint                                           |
| `pnpm format` / `pnpm format:check` | Prettier                                         |
| `pnpm db:generate`                  | Create a Drizzle migration after a schema change |
| `pnpm docs:dev`                     | Run the website and user guide locally           |

## Conventions

- Run `pnpm format`, `pnpm lint` and `pnpm typecheck` before pushing; CI checks all three. A pre-commit hook formats staged files.
- Commit messages are one short line, such as `feat: …`, `fix: …`, `docs: …`, `test: …`.
- Work on a branch and open a pull request against `main`. Don't edit `pnpm-lock.yaml` by hand.
- New user-visible text goes through i18n (`src/renderer/i18n`, `src/shared/i18n`) in every interface language.
- A feature that changes what users see also updates the user guide in `docs/` in French, English and Spanish.
