// Loads the workbench inside a cross-site frame with headless Chromium and prints "loaded: true|false".
// Usage: node scripts/framed-check.mjs <folder where playwright is installed> <server port> <token> [parent port]
import { createRequire } from 'node:module';
import { join } from 'node:path';
import http from 'node:http';

const [pwDir, port, token, parentPort = '18900'] = process.argv.slice(2);
const { chromium } = createRequire(join(pwDir, 'x.js'))('playwright');
// The parent page is on "localhost", the server on 127.0.0.1: two different sites.
const parent = http.createServer((q, r) => {
  r.setHeader('content-type', 'text/html');
  r.end(`<!doctype html><iframe id="f" src="http://127.0.0.1:${port}/?tkn=${token}" style="width:1200px;height:800px;border:0"></iframe>`);
}).listen(Number(parentPort), '127.0.0.1');
const browser = await chromium.launch();
let loaded = false;
try {
  const page = await (await browser.newContext()).newPage();
  await page.goto(`http://localhost:${parentPort}/`);
  const deadline = Date.now() + 70000;
  while (Date.now() < deadline && !loaded) {
    for (const f of page.frames()) {
      if (f.url().includes(`127.0.0.1:${port}`)) {
        try { loaded = (await f.locator('.monaco-workbench').count()) > 0; } catch { /* navigating */ }
      }
    }
    if (!loaded) await new Promise(r => setTimeout(r, 1000));
  }
} finally {
  await browser.close();
  parent.close();
}
console.log(`loaded: ${loaded}`);
