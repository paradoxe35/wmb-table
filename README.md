# Wmb Table

<div align="center">
    <img src="docs/public/icon.png" width="120" alt="Wmb Table icon" />
</div>

Wmb Table is a free desktop app for Windows, macOS and Linux to read and study the sermons of William Marrion Branham. It brings together about 1,200 sermons in many languages, the books An Exposition of the Seven Church Ages and Spiritual Building Stones, the Bible, full-text search, notes, subjects, highlights and audio in one place, with an optional AI assistant that develops a study topic with references you can check.

<picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/.vitepress/theme/assets/screenshot-dark.png" />
    <img src="docs/.vitepress/theme/assets/screenshot-light.png" alt="Wmb Table showing a Spiritual Building Stone in French, with open tabs, the cited sermons in the text and the list of Stones on the right" />
</picture>

## Features

**Library and reading**

- About 1,200 sermons, with translations in 80+ languages. Each language is a downloadable pack, and the app tells you when an update of your library is ready.
- Read several documents at once in tabs. The app remembers where you stopped in each one.
- Switch between the available translations of a sermon, change the text size and search inside the open document.
- Reading mode hides everything but the text. Your place stays where it was when you change the text size, resize the window or switch reading mode.
- Find sermons similar to the one you are reading.

**Books**

- An Exposition of the Seven Church Ages and the Spiritual Building Stones, in the Books tab. The text is downloaded once per language; a book without a translation in your language shows in English.
- Cited like the official editions: the printed page for the Church Ages, the Stone number and footnote for the Stones.
- The sermons a Stone quotes are written in the text with their date and paragraph. Click one to open the sermon at that place.
- Highlights, subjects, search and the AI assistant work with the books too.

**Search**

- Fast full-text search across the whole library and the books (powered by Tantivy).
- Search modes: all words, any word, or exact phrase, with typo tolerance.

**Bible**

- The Bible of your library language is downloaded on the first launch (King James Version in English, Louis Segond in French). Other versions in that language can be downloaded from the Bible tab.

**Study tools**

- Notes with a rich text editor, with find and replace. Insert sermon and Bible references, then export a note to PDF or Word (DOCX).
- Subjects to collect passages on a theme.
- Highlights in color, with an optional comment, and a page to review them all.
- Reading history.

**Audio**

- Play the original sermon audio when it exists.
- Have any text read aloud. The sentence or paragraph being read is highlighted and the page follows it. Reading picks up where you stopped.
- Voices: the voices of your computer (also on Linux), Sherpa-ONNX (offline, downloaded once), Microsoft Edge (free, online), Cartesia, ElevenLabs or OpenAI (with your own account), or your own OpenAI-compatible voice server, such as Pocket TTS, Kokoro or Speaches.
- Clone a voice with Cartesia, ElevenLabs or a voice server that supports it.

**AI assistant (optional)**

- A study companion: ask about a topic and it develops it, brings together what the sermons, the books and the Scriptures say, and gives clickable references so you can check for yourself.
- It can also create notes and subjects for you.
- Bring your own provider: OpenRouter, OpenAI, Google Gemini, Anthropic Claude, Ollama (on your computer or in the cloud), or any OpenAI-compatible service.

**MCP server (optional)**

- Lets your own AI app (Claude Desktop, Codex) use your Wmb Table library. One click adds Wmb Table to Claude Desktop.
- Off by default. It only listens on your computer (`127.0.0.1`) and is read-only unless you allow changes.

**And also**

- Import your own documents: PDF, Word (DOCX), EPUB, Markdown and plain text.
- Google Drive sync for notes, subjects, highlights, custom documents and AI conversations.
- Interface in French, English, Spanish, Portuguese and Swahili.
- Light and dark themes.
- Automatic updates. A dot on Settings shows when an app or library update is waiting.

## Download

Get the latest version from the [releases page](https://github.com/paradoxe35/wmb-table/releases/latest).

| System  | Files                                                 |
| ------- | ----------------------------------------------------- |
| Windows | Installer (`.exe`) or `.zip`, x64                     |
| macOS   | `.dmg`, Apple Silicon (arm64) and Intel (x64)         |
| Linux   | `.AppImage`, `.deb`, `.rpm` or `.pacman` package, x64 |

The [installation guide](https://wmb-table.web.app/en/guide/installation) explains each step.

## Links

- Website: [wmb-table.web.app](https://wmb-table.web.app/)
- User guide: [wmb-table.web.app/en/guide/interface-overview](https://wmb-table.web.app/en/guide/interface-overview) (also in French and Spanish)
- Privacy policy: [wmb-table.web.app/en/privacy](https://wmb-table.web.app/en/privacy)
- Releases: [github.com/paradoxe35/wmb-table/releases](https://github.com/paradoxe35/wmb-table/releases)

## Development

Built with Electron 45, React 19, Ant Design 6, Zustand, the Vercel AI SDK 7, SQLite (better-sqlite3 + Drizzle ORM), Tantivy, sherpa-onnx and the MCP SDK. Built with electron-vite and electron-builder, tested with Vitest.

You need Node.js 20 or newer and pnpm 9 or newer.

```bash
git clone https://github.com/paradoxe35/wmb-table.git
cd wmb-table
pnpm install
pnpm dev               # run the app in development mode
pnpm test              # unit and integration tests
pnpm lint              # ESLint (also: pnpm typecheck, pnpm format:check)
pnpm build             # build the app into out/
pnpm package           # make installers for this system in release/
pnpm docs:dev          # run the website and user guide locally
```

`pnpm test:e2e` runs end-to-end tests against the built app (run `pnpm build` first). On Linux it needs Xvfb (`xvfb-run`).

The [developer guide](dev-docs/README.md) covers the project layout, the bundled data and packs and how to regenerate them, testing and releases.

## License

Wmb Table is open source under the MIT license.
