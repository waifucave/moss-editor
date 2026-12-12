# MOSS Editor

MOSS Editor is a small patch set on top of [Code - OSS](https://github.com/microsoft/vscode), built as the server-backed web workbench (the `reh-web` build) for the editor panel of MOSS.

It is built from Code - OSS **1.150.0** (pinned in `upstream.json`), which is MIT licensed. Nothing of upstream is copied into this repository: the build checks out the tag, applies the overlay, the icons and the patches, and builds. A new upstream tag is a rebuild with a new tag in `upstream.json`, not a merge.

Extensions come from [Open VSX](https://open-vsx.org). Telemetry is off, and there is no Copilot or chat wiring.

"Visual Studio Code" and "VS Code" are trademarks of Microsoft. MOSS Editor is not affiliated with or endorsed by Microsoft.

## What is here

- `upstream.json`: the upstream repository, tag and commit.
- `scripts/apply-product.mjs`: the product overlay. Every upstream `product.json` key is decided in that file, with a one-line reason.
- `scripts/apply-branding.mjs` and `brand/moss-editor.svg`: the favicon, the 192 and 512 icons, the web manifest names and the editor watermark SVGs. PNG and ICO files are made on the CI runner from the SVG.
- `patches/*.patch`: changes the overlay and the icons cannot make.
  - `0001`: webviews are served by the server itself (same origin) instead of a Microsoft CDN, and the CDN is dropped from the page's `frame-src`.
  - `0002`: the page title and the home-screen app name read "MOSS Editor".
  - `0003`: the build leaves out the built-in Copilot extension.
  - `0004`: the output leaves out the Copilot agent-host SDK (`@microsoft/copilot-sdk*`; the server bundle imports four names from it at start-up, so `stubs/copilot-sdk` is copied in as a stand-in that throws when used), `out/nls.metadata.json` (nothing reads it at run time; the server reads `nls.keys.json` and `nls.messages.json`) the two colorize test extensions, the agent host (`out/vs/platform/agentHost`, which only the Copilot/agent chat features start) and the agents-window media (`out/vs/sessions`, 19 MB of images that the web workbench never loads: the sessions window is not an entry point of the server-web build).
  - `0005`: the server registers the agent-host channel as unavailable, so a client request is refused at once instead of forking the removed `agentHostMain.js` (each request would otherwise cost up to six failed forks, `MaxRestarts` = 5 in `ServerAgentHostManager`).
  - `0006`: the page config switches the AI features off (`chat.disableAIFeatures`), and with the environment variable `MOSS_EDITOR_FRAMED=1` the connection-token cookie is `SameSite=None; Secure` (a workbench shown in a frame of another site never receives a `Lax` cookie; 127.0.0.1 counts as a secure context) and the page config also sets `window.autoDetectColorScheme`. Without the variable nothing changes.
  - `0007`: the Copilot sign-in wizard asserts `product.defaultChatAgent` when its module is imported, and the overlay drops that key, so the whole workbench stopped at start-up ("Onboarding requires a default chat agent product configuration"). The service the welcome page asks for is now a stand-in that shows nothing.
  - `0008`: the person's settings, keybindings, snippets, unsaved text (hot-exit backups) and UI state are kept in the server's data folder through the remote connection instead of browser storage, and the workbench's remote URIs use the fixed authority `moss-editor` instead of `127.0.0.1:<port>`, so none of it depends on the port. Based on code-server's patches (`THIRD-PARTY.md`).
- `.github/workflows/build.yml`: builds the five platforms (Linux x64 and arm64, macOS arm64 and x64, Windows x64) on their own runners, smoke-tests the server, prints sizes and times, and prints each archive's name, bytes and SHA-256. A run on a lane branch, or by hand without `release`, publishes nothing.
- `release.json`, `CHANGELOG.md`, `release/notes.md`, `scripts/release-*.mjs`, `test/`: the release path (below).

## Network

MOSS Editor fetches the Open VSX gallery and Open VSX's list of blocked extensions (raw.githubusercontent.com).

The workbench keeps the person's data in the server's data folder (`--server-data-dir`, under `data/User`), not in the browser; its logs, a few caches, the display language and the list of profiles other than the default one stay in browser storage.

## Notes for the panel embed (not built yet)

The server sends no `X-Frame-Options` and no `frame-ancestors` directive, so the workbench can be framed as it stands. The page's own Content-Security-Policy is `frame-src 'self' data:` (for the webviews, which are same-origin) and the connection token is carried by a cookie (`SameSite=Lax`), so a framing page on another origin will need the token passed in the URL (`?tkn=`) on the first load and a `SameSite=None; Secure` cookie, or the panel and the server served from one site. Use `--connection-token-file` for the token.

## Notes on running the server

- Webviews are served from the server's own origin, so every webview shares one origin with the workbench and a webview's scripts share the workbench's origin. MOSS opens the server on 127.0.0.1 for the person's own use.
- Behind a TLS proxy the proxy must send `X-Forwarded-Proto: https` (and the usual `X-Forwarded-Host`), or the webview base is built with `http`.

## Rebranded strings

`scripts/apply-strings.mjs` rewrites "Visual Studio Code" and "VS Code" to "MOSS Editor" on every `localize()` line of `src/vs/{workbench,platform,code,server}` (tests, sessions, agentHost and copilot skipped), and in three files that do not use `localize()`: the system-extension notice (`extensionsWorkbenchService.ts`), the Interactive Playground and `callback.html`. `scripts/rebrand-output.mjs` does the same on the built-in extensions' `package.nls.json` after the build. Not rebranded: extension READMEs, comments, ids, URLs and multi-line `localize()` calls. The build prints a per-pattern scan of the output (see the last workflow step) that scopes the rest.

## Releases

A release is started by hand: run the `build` workflow on `main` with `release` checked. The tag is `v<upstream version>-moss.<n>`, from `release.json` (`upstream` must equal the tag in `upstream.json`; `moss` is `<n>`), and `CHANGELOG.md` needs a section headed with the tag. The gate refuses a run that is not on `main`, or when the tag or a release for it exists. The run builds and smoke-tests all five platforms, makes a draft pre-release with the five archives and `SHA256SUMS`, downloads every file back and compares its SHA-256 with what was built, then publishes. A failure before publishing deletes only the draft that run made. Every run prints each archive's name, bytes and SHA-256 in one block. The gate and the file list are tested by `node --test test/release.test.mjs`.

## Licence

The files of this repository are MIT licensed (see `LICENSE`). The built product contains Code - OSS under its own MIT licence.
