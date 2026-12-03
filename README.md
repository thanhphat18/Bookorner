# Bookorner

Bookorner is a local macOS library app built with Tauri, React, TypeScript and Vite.

## Development

- `npm ci` installs dependencies from the lockfile.
- `npm run tauri dev` opens the development app. Use a separate macOS QA account or a verified isolated build before launching it. By default it resolves the same application data directory as the installed app in your account.
- `npm run build` type-checks and builds the production frontend.
- `npm test` runs Vitest once. Put new unit tests under `tests/` using the paths of the source files they cover.

Start with the [project instructions](AGENTS.md) and the [architecture and folder structure](BOOKORNER_CONTEXT.md#6-architecture-and-folder-structure-target).

## Recommended IDE Setup

- [VS Code](https://code.visualstudio.com/) + [Tauri](https://marketplace.visualstudio.com/items?itemName=tauri-apps.tauri-vscode) + [rust-analyzer](https://marketplace.visualstudio.com/items?itemName=rust-lang.rust-analyzer)


## JSON import

Enable AI JSON import in Settings, then choose **Import AI JSON** from Add Book.
Version 2 accepts a `books` array with one to 50 entries. Version 1 single-book JSON remains supported, including legacy metadata.
Review each selected entry, resolve author identities, and confirm any duplicate editions, quotes, or related-book links before saving.
Use **Save selected books** to save the selection together. See [the research prompt](BOOK_RESEARCH_PROMPT.md) for the authoring format.
