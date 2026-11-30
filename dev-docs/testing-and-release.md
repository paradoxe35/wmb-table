# Testing and release

## Unit and integration tests

`pnpm test` runs Vitest over `tests/**/*.test.{ts,tsx}`:

- `tests/unit/` mirrors `src/` (main, renderer, shared). Renderer tests set `// @vitest-environment jsdom`.
- `tests/integration/` and `tests/sync/` exercise several services together, with real SQLite.
- `tests/helpers/` and `tests/setup/` hold shared fixtures.

Some tests read real sermon or book packs from `tmp/`; they skip when the packs are missing, as in CI.

The books PDF layer builder has its own Python tests:

```bash
python3 -I -m unittest discover -s scripts/books-pdf-layer/tests
```

## End-to-end tests

`pnpm test:e2e` drives the built app over the Chrome DevTools Protocol, with a fresh profile. Build first:

```bash
pnpm build
xvfb-run -a pnpm test:e2e                         # Linux needs a display, Xvfb works
pnpm test:e2e -- --list                           # list the cases
pnpm test:e2e -- --scenario books,books-ui        # run some cases
pnpm test:e2e -- --scenario books --repeat 5 --shuffle
```

The cases are in `tests/e2e/*-cases.ts`, registered in `tests/e2e/cases.ts`. Output, including screenshots, goes to `tmp/e2e-output/<time>`, and downloaded packs are cached in `tmp/e2e-cache`. AI cases use the mock LLM in `tests/e2e/mock-llm`.

The app sees a French computer (`LANG=fr_FR.UTF-8`) whatever the machine's locale, because with no library and no language chosen the interface follows the computer's language. `AppProcess` takes `systemLocale` to start it as another computer would.

## Continuous integration

`.github/workflows/ci.yml` runs on pushes and pull requests to `main`, `develop` and `stage`: format check, lint, typecheck, Vitest, the PDF layer builder tests, and the build.

## Release

1. Merge into `main` what the release should contain.
2. Push a tag such as `v2.2.0`, or run the **Release** workflow by hand with that version.
3. `.github/workflows/release.yml` checks, builds and packages the app on Windows, macOS and Linux, runs `scripts/check-package-contents.mjs` on each package, then creates the GitHub release and uploads the files and `latest.json` (from `scripts/build-release-manifest.mjs`) to Firebase Storage for the updater.

Run `node scripts/check-package-contents.mjs` after a local `pnpm package` too: it fails when the package ships source, tooling or secrets, or misses a bundled database.

## Website

The user guide in `docs/` is deployed to Firebase Hosting by `.github/workflows/firebase-hosting.yml` on every push to `main`. Preview it with `pnpm docs:dev`.

Its screenshots are taken from the built app by `pnpm docs:screenshots -- --lang <fr|en|es>`, in a throwaway profile seeded with study material; see [`scripts/docs-screenshots`](../scripts/docs-screenshots/README.md).
