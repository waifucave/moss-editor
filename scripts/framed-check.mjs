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
const diag = [];
const note = t => { if (diag.length < 80) diag.push(t.slice(0, 220)); };
async function waitLoaded(page, ms) {
  const deadline = Date.now() + ms;
  while (Date.now() < deadline) {
    for (const f of page.frames()) {
      if (f.url().includes(`127.0.0.1:${port}`)) {
        try { if ((await f.locator('.monaco-workbench').count()) > 0) return true; } catch { /* navigating */ }
      }
    }
    await new Promise(r => setTimeout(r, 1000));
  }
  return false;
}
try {
  // control: the same URL at top level
  const top = await (await browser.newContext()).newPage();
  top.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') note(`top console ${m.type()}: ${m.text()}`); });
  top.on('pageerror', e => note(`top pageerror: ${e.message}`));
  top.on('requestfailed', r => note(`top requestfailed: ${r.url().replace(token, '<token>')} ${r.failure()?.errorText}`));
  top.on('response', r => { if (r.status() >= 400) note(`top response ${r.status()}: ${r.url().replace(token, '<token>')}`); });
  await top.goto(`http://127.0.0.1:${port}/?tkn=${token}`);
  const topLoaded = await waitLoaded(top, 60000);
  note(`top body class: ${await top.evaluate(() => document.body.className).catch(() => '?')}; body children: ${await top.evaluate(() => document.body.children.length).catch(() => '?')}; text: ${(await top.evaluate(() => document.body.innerText).catch(() => '')).replace(/\s+/g, ' ').slice(0, 150)}`);
  console.log(`control top-level loaded: ${topLoaded}`);
  await top.close();
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') note(`console ${m.type()}: ${m.text()}`); });
  page.on('requestfailed', r => note(`requestfailed: ${r.url()} ${r.failure()?.errorText}`));
  page.on('response', r => { if (r.status() >= 300 && r.url().includes(`127.0.0.1:${port}`)) note(`response ${r.status()}: ${r.url().replace(token, '<token>')}`); });
  await page.goto(`http://localhost:${parentPort}/`);
  loaded = await waitLoaded(page, 70000);
  for (const f of page.frames()) note(`frame: ${f.url().replace(token, '<token>')}`);
  note(`cookies: ${(await ctx.cookies()).map(c => `${c.name} sameSite=${c.sameSite} secure=${c.secure}`).join(', ') || '(none)'}`);
} finally {
  await browser.close();
  parent.close();
}
for (const d of diag) console.log('diag: ' + d);
console.log(`loaded: ${loaded}`);
