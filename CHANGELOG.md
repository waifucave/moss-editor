# Changelog

Each release is tagged `v<upstream version>-moss.<n>`, where the upstream version is the Code - OSS tag in `upstream.json` and `<n>` is `moss` in `release.json`. A release needs a section here with the tag as its heading.

## v1.150.0-moss.2

The workbench keeps its user data with the server: settings, keybindings, snippets, global storage, unsaved text (hot-exit backups) and the application, profile and workspace storage live in the server's data folder, independent of the port, so they come back after the server restarts on another port. "Developer: Reset User Data" is offered only when the user data is in browser storage. Every build job checks that the server writes its storage. The archives carry THIRD-PARTY.md (code-server's notice and licence; patch 0008 follows its patches).

## v1.150.0-moss.1

First release. MOSS Editor built from Code - OSS 1.150.0 as the server-backed web workbench (`reh-web`) for Linux x64, Linux arm64, macOS arm64, macOS x64 and Windows x64, with Open VSX as the extension gallery, telemetry off and no Copilot or chat wiring.
