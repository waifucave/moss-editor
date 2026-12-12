# Third-party notices

Code that this repository's patches are based on, other than Code - OSS itself (see `README.md`).

## code-server

- Source: https://github.com/coder/code-server
- Licence: MIT (below)
- Used in: `patches/0008-user-data-on-the-server.patch`. Its approach follows code-server's patches `local-storage.diff` (the server gives the web workbench a user data home in the server's data folder) and `remote-storage.diff` (the server runs the desktop storage service and the web workbench uses the desktop storage client over the remote connection), adapted: always on, a fixed remote authority, the lifecycle decorator kept by its id, a 5 s flush and the shared storage in the server's data folder.

```
The MIT License

Copyright (c) 2019 Coder Technologies Inc.

Permission is hereby granted, free of charge, to any person obtaining a copy of
this software and associated documentation files (the "Software"), to deal in
the Software without restriction, including without limitation the rights to
use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of
the Software, and to permit persons to whom the Software is furnished to do so,
subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS
FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR
COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER
IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN
CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
```
