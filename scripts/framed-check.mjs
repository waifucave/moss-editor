// Loads the workbench inside a cross-site frame with headless Chromium and prints "loaded: true|false".
// Usage: node scripts/framed-check.mjs <folder where playwright is installed> <server port> <token> <folder to open> <probe file name in it> [parent port]
// Prints: hosts seen, offsite hosts, the cookie check, whether the Explorer lists the probe file, and "loaded: true|false".
import { createRequire } from 'node:module';
import { join } from 'node:path';
import http from 'node:http';

const [pwDir, port, token, openFolder, probe, parentPort = '18900'] = process.argv.slice(2);
const { chromium } = createRequire(join(pwDir, 'x.js'))('playwright');
// The parent page is on "localhost", the server on 127.0.0.1: two different sites.
const parent = http.createServer((q, r) => {
  r.setHeader('content-type', 'text/html');
  r.end(`<!doctype html><iframe id="f" src="http://127.0.0.1:${port}/?tkn=${token}&folder=${encodeURIComponent(openFolder)}" style="width:1200px;height:800px;border:0"></iframe>`);
}).listen(Number(parentPort), '127.0.0.1');
const browser = await chromium.launch();
let loaded = false;
const diag = [];
const summary = [];
const note = t => { if (diag.length < 120) diag.push(t.slice(0, 220)); };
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
  const hosts = new Set();
  const BLOCKLIST = 'https://raw.githubusercontent.com/EclipseFdn/publish-extensions/refs/heads/master/extension-control/extensions.json';
  const rawUrls = new Set();
  const addHost = raw => { try { const u = new URL(raw); if (u.protocol === 'http:' || u.protocol === 'https:' || u.protocol === 'ws:' || u.protocol === 'wss:') { hosts.add(u.hostname || '(empty)'); if (u.hostname === 'raw.githubusercontent.com') rawUrls.add(u.origin + u.pathname); } else if (!['data:', 'blob:', 'about:'].includes(u.protocol)) hosts.add(`(${u.protocol})`); } catch { hosts.add('(unparsable)'); } };
  ctx.on('request', r => addHost(r.url()));
  const page = await ctx.newPage();
  page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') note(`console ${m.type()}: ${m.text()}`); });
  page.on('websocket', ws => { addHost(ws.url()); note(`websocket open: ${ws.url().replace(token, '<token>')}`); ws.on('close', () => note(`websocket closed: ${ws.url().replace(token, '<token>')}`)); ws.on('socketerror', e => note(`websocket error: ${e}`)); });
  page.on('requestfailed', r => note(`requestfailed: ${r.url()} ${r.failure()?.errorText}`));
  page.on('response', r => { if (r.status() >= 300 && r.url().includes(`127.0.0.1:${port}`)) note(`response ${r.status()}: ${r.url().replace(token, '<token>')}`); });
  await page.goto(`http://localhost:${parentPort}/`);
  loaded = await waitLoaded(page, 70000);
  let cookieOk = false, explorerOk = false;
  if (loaded) {
    // Explorer: the remote connection is up when the folder's file is listed.
    const t = Date.now() + 90000;
    while (Date.now() < t && !explorerOk) {
      for (const f of page.frames()) {
        if (!f.url().includes(`127.0.0.1:${port}`)) continue;
        try { if ((await f.evaluate(() => document.body.innerText)).includes(probe)) explorerOk = true; } catch (e) { note(`explorer wait: ${e}`); }
      }
      if (!explorerOk) await new Promise(r => setTimeout(r, 1000));
    }
    for (const f of page.frames()) {
      if (!f.url().includes(`127.0.0.1:${port}`) || f.url().includes('webWorkerExtensionHost')) continue;
      try {
        note(`framed body text: ${(await f.evaluate(() => document.body.innerText)).replace(/\s+/g, ' ').slice(0, 400)}`);
        note(`explorer rows: ${await f.locator('.explorer-folders-view .monaco-list-row').count()}; dialogs: ${await f.locator('.monaco-dialog-box').count()}; sidebar visible: ${await f.locator('.part.sidebar').count()}`);
      } catch (e) { note(`framed body text failed: ${e}`); }
    }
    // ~10 s of further requests after the workbench is up
    await new Promise(r => setTimeout(r, 10000));
  }
  const tc = (await ctx.cookies()).find(c => c.name === 'vscode-tkn');
  cookieOk = !!tc && tc.sameSite === 'None' && tc.secure === true;
  // raw.githubusercontent.com is accepted only for the one Open VSX blocklist URL; any other URL there counts as off-machine.
  const allowed = h => h === '127.0.0.1' || h === 'localhost' || h === 'open-vsx.org' || h.endsWith('.open-vsx.org') || (h === 'raw.githubusercontent.com' && [...rawUrls].every(u => u === BLOCKLIST));
  const off = [...hosts].filter(h => !allowed(h));
  summary.push(`hosts seen: ${[...hosts].sort().join(', ')}`, `raw.githubusercontent.com urls: ${[...rawUrls].join(', ') || 'none'}`, `offsite hosts: ${off.length ? off.join(', ') : 'none'}`, `cookie ok: ${cookieOk}`, `explorer lists the file: ${explorerOk}`);
  for (const f of page.frames()) note(`frame: ${f.url().replace(token, '<token>')}`);
  note(`cookies: ${(await ctx.cookies()).map(c => `${c.name} sameSite=${c.sameSite} secure=${c.secure}`).join(', ') || '(none)'}`);
} finally {
  await browser.close();
  parent.close();
}
for (const d of diag) console.log('diag: ' + d);
for (const l of summary) console.log(l);
console.log(`loaded: ${loaded}`);
