// The server keeps the web workbench's UI state itself (patch 0008): its SQLite storage loads on this
// platform and a page's state reaches the server's data folder. Runs on every build job.
// Usage: node scripts/server-storage-check.mjs <folder where playwright is installed> <server folder> <node file name (node or node.exe)>
// Prints "server storage: true|false" and "state written through the server: true|false"; exits 1 when one is false.
// The token is a dummy made here and never printed.
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readdirSync, statSync, existsSync, openSync, closeSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import http from 'node:http';

const [pwDir, serverDir, nodeName] = process.argv.slice(2);
const { chromium } = createRequire(join(pwDir, 'x.js'))('playwright');
const PORT = 18774;
const root = mkdtempSync(join(tmpdir(), 'moss-storage-'));
const D = join(root, 'server-data');
const folder = join(root, 'folder');
mkdirSync(folder, { recursive: true });
writeFileSync(join(folder, 'moss-storage-probe.txt'), 'probe\n');
const tokenFile = join(root, 'token.txt');
const token = 'dummy-storage-token-789';
writeFileSync(tokenFile, token);
const hide = t => String(t).split(token).join('<token>');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const get = path => new Promise(resolve => {
	const q = http.get({ host: '127.0.0.1', port: PORT, path, timeout: 3000 }, r => { r.resume(); resolve(r.statusCode); });
	q.on('error', () => resolve(0));
	q.on('timeout', () => { q.destroy(); resolve(0); });
});
const filesUnder = dir => { const out = []; const walk = d => { let n = []; try { n = readdirSync(d); } catch { return; } for (const x of n) { const p = join(d, x); try { if (statSync(p).isDirectory()) walk(p); else out.push(p); } catch { /* gone */ } } }; walk(dir); return out; };
const size = f => { try { return statSync(f).size; } catch { return 0; } };

const logPath = join(root, 'server.log');
const fd = openSync(logPath, 'w');
const proc = spawn(join(serverDir, nodeName), [join(serverDir, 'out', 'server-main.js'), '--host', '127.0.0.1', '--port', String(PORT),
	'--connection-token-file', tokenFile, '--accept-server-license-terms', '--telemetry-level', 'off', '--server-data-dir', D], { stdio: ['ignore', fd, fd] });
closeSync(fd);
const limit = setTimeout(() => { console.log('server storage check: time limit reached'); proc.kill('SIGKILL'); process.exit(1); }, 6 * 60 * 1000);
let code = 0;
for (let i = 0; i < 60 && code !== 200; i++) { await sleep(1000); code = await get('/version'); }
console.log(`diag: version endpoint ${code}`);

// A page on the folder: the workbench's workspace state goes to the server's storage channel.
// The folder is passed as a remote path (on Windows /C:/...).
const remotePath = (process.platform === 'win32' ? '/' : '') + folder.replace(/\\/g, '/');
const browser = await chromium.launch();
let loaded = false;
try {
	const page = await (await browser.newContext()).newPage();
	await page.goto(`http://127.0.0.1:${PORT}/?tkn=${token}&folder=${encodeURIComponent(remotePath)}`);
	await page.locator('.monaco-workbench').waitFor({ timeout: 90000 });
	await page.locator('.explorer-folders-view .monaco-list-row', { hasText: 'moss-storage-probe.txt' }).first().waitFor({ timeout: 90000 });
	loaded = true;
	await sleep(9000); // past the 5 s storage flush
} catch (e) {
	console.log(`diag: page: ${hide(String(e.message).split('\n')[0]).slice(0, 300)}`);
} finally {
	await browser.close().catch(() => { });
}
const exited = new Promise(r => proc.once('exit', r));
proc.kill('SIGTERM');
await Promise.race([exited, sleep(10000)]);
if (proc.exitCode === null && proc.signalCode === null) proc.kill('SIGKILL');
clearTimeout(limit);

const U = join(D, 'data', 'User');
const globalDb = join(U, 'globalStorage', 'state.vscdb');
const workspaceDbs = filesUnder(join(U, 'workspaceStorage')).filter(f => f.endsWith('state.vscdb') && size(f) > 0);
try { for (const l of readFileSync(logPath, 'utf8').split('\n').filter(l => /sqlite|storage|error/i.test(l)).slice(0, 12)) console.log(`diag: server log: ${hide(l).slice(0, 300)}`); } catch { /* none */ }
console.log(`diag: workbench loaded: ${loaded}; globalStorage/state.vscdb bytes: ${size(globalDb)}; workspace state databases: ${workspaceDbs.length}; User folder: ${existsSync(U) ? readdirSync(U).join(', ') : '(none)'}`);
const rows = [
	['server storage', existsSync(globalDb) && size(globalDb) > 0],
	['state written through the server', loaded && workspaceDbs.length > 0],
];
for (const [n, ok] of rows) console.log(`${n}: ${ok}`);
process.exit(rows.every(([, ok]) => ok) ? 0 : 1);
