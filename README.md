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
- `.github/workflows/build.yml`: builds Linux x64 on a runner, smoke-tests the server and prints sizes and times. Nothing is uploaded.

## Notes for the panel embed (not built yet)

The server sends no `X-Frame-Options` and no `frame-ancestors` directive, so the workbench can be framed as it stands. The page's own Content-Security-Policy is `frame-src 'self' data:` (for the webviews, which are same-origin) and the connection token is carried by a cookie (`SameSite=Lax`), so a framing page on another origin will need the token passed in the URL (`?tkn=`) on the first load and a `SameSite=None; Secure` cookie, or the panel and the server served from one site. Use `--connection-token-file` for the token.

## Licence

The files of this repository are MIT licensed (see `LICENSE`). The built product contains Code - OSS under its own MIT licence.
