MOSS Editor {{tag}}: the server-backed web workbench of Code - OSS {{upstream}} (MIT licensed), built for the editor panel of MOSS. Extensions come from [Open VSX](https://open-vsx.org). Telemetry is off, and there is no Copilot or chat wiring.

## Archives

One archive per platform, each holding a single top folder named like the archive without its extension.

{{archives}}

`SHA256SUMS` lists the same hashes (`sha256sum -c SHA256SUMS`).

## Starting the server

Unpack an archive and run, from its top folder:

```
bin/moss-editor-server --host 127.0.0.1 --port <port> --connection-token-file <file>
```

On Windows the launcher is `bin\moss-editor-server.cmd`. The file holds the connection token; the workbench opens at `http://127.0.0.1:<port>/?tkn=<token>`. The build's smoke test starts the server with `--accept-server-license-terms`; pass it too if the server asks for the licence terms.

## Licence and notices

Inside each archive, in its top folder:

- `LICENSE.txt`: the Code - OSS licence (MIT).
- `ThirdPartyNotices.txt`: the notices of the third-party components in the build.
- `LICENSE-MOSS-EDITOR.txt`: the licence (MIT) of the MOSS Editor patch set.

## Trademarks

"Visual Studio Code" and "VS Code" are trademarks of Microsoft. MOSS Editor is not affiliated with or endorsed by Microsoft.
