# User guide screenshots

Takes the screenshots of the user guide (`docs/`) from the built app, in a throwaway profile filled with a pastor's study material: real sermons and Bible verses, the two books, highlights with comments, subjects, notes, personal documents, reading history and an Assistant conversation. The Assistant answers through the mock LLM of `tests/e2e/mock-llm` while running the app's real tools, so its tags and reference links are the app's own. No real AI provider is called.

Every screenshot is 1440×900 at scale 1 (or a crop of it), in the light theme unless `--theme dark` is given, with the interface and the library in the page's language.

The app starts on a computer set to the page's language (`LANG`, see `SYSTEM_LOCALES` in `docs-app.ts`), so the first-start window shows what a new reader of that language sees; nothing forces the interface language.

## One-time setup

```bash
pnpm build
npm install --prefix tmp/docs-screenshot-tools --no-save sharp@0.35.4 dejavu-fonts-ttf@2.37.3
```

- `sharp` compresses the PNGs (palette PNG). It is not an app dependency; `--raw` skips it.
- DejaVu Sans is copied into the throwaway profile only: it draws the app's ❡ † ⇤ ⇥ glyphs, which Windows and macOS have and a bare Linux does not.
- Sermon packs come from `tmp/e2e-cache/index-<lang>.zip` (downloaded there when missing). Book packs must be unpacked in `tmp/books-packs/<lang>/index/`. The Sherpa voice is cached in `tmp/e2e-cache/tts-models`.

## Run

```bash
pnpm docs:screenshots -- --lang fr                       # all screenshots of the French guide
pnpm docs:screenshots -- --lang fr --only history-page   # one or a few (comma-separated)
pnpm docs:screenshots -- --list                          # the names
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --import ./scripts/ts-aliases.mjs scripts/docs-screenshots/apply-to-docs.ts --lang fr
```

The images go to `docs/public/screenshots/<lang>/<lang>-<name>.png`, the placeholder's file name (`--out <dir>` picks another folder). The app runs under its own Xvfb (`xvfb-run` is started by the driver). `apply-to-docs.ts` turns each `<ScreenshotPlaceholder>` whose image exists into a `<DocScreenshot>`; placeholders without an image are kept.

## README and website screenshots

`README.md` and the website's home page show `docs/.vitepress/theme/assets/screenshot-{light,dark}.png`: the French `books-chapter-view` in each theme.

```bash
pnpm docs:screenshots -- --lang fr --only books-chapter-view --out tmp/hero-light
pnpm docs:screenshots -- --lang fr --only books-chapter-view --theme dark --out tmp/hero-dark
cp tmp/hero-light/fr-books-chapter-view.png docs/.vitepress/theme/assets/screenshot-light.png
cp tmp/hero-dark/fr-books-chapter-view.png docs/.vitepress/theme/assets/screenshot-dark.png
```

## Another language

1. Copy `content/fr.ts` to `content/<lang>.ts` and register it in `content/index.ts`. Keep the sermon ids, paragraph numbers and Bible book codes when they exist in that library; translate what a reader writes (notes, subjects, comments, the Assistant question and answer) and copy each `phrase` exactly as the paragraph reads in that language's translation (the run stops and prints the paragraph when a phrase is not found).
2. Put the book pack in `tmp/books-packs/<lang>/index/`.
3. Add the language's computer locale to `SYSTEM_LOCALES` in `docs-app.ts`.
4. Run the tool, look at every image, then run `apply-to-docs.ts`.

The app run from `out/` never starts its updater, so it never looks for a new version. The update screenshots (`shots/updates.ts`) are simulated instead: the main process is started with its Node inspector, and the shots ask it to send the window the update notification a real update would bring (available, downloading, downloaded, up to date). No update server is contacted and the app code has no hook for it.

Menu labels are looked up in the app's own translations (`shots/ui-text.ts`), so the shots click what the reader sees in each language.

## Files

| File                | Role                                                                          |
| ------------------- | ----------------------------------------------------------------------------- |
| `run.ts`            | Command line: starts the mock LLM and the app, prepares the profile, captures |
| `docs-app.ts`       | The app under CDP: mouse, keyboard, waits, captures                           |
| `prepare.ts`        | Installs the library, books and voice, sets languages and theme               |
| `seed.ts`           | Writes the study material through `window.api`                                |
| `content/<lang>.ts` | The study material of one language                                            |
| `chat-scenarios.ts` | The Assistant's scripted answer                                               |
| `shots/*.ts`        | One entry per screenshot, named after the placeholder                         |
| `apply-to-docs.ts`  | Replaces the placeholders with the images                                     |
