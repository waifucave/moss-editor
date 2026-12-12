// The person's text, settings and UI state come back after the server restarts on another port and the
// page starts with empty browser storage (as MOSS's in-memory window session is after a quit).
// Usage: node scripts/userdata-check.mjs <folder where playwright is installed> <server folder> <node file name (node or node.exe)> <token file> <folder to open> <file name in it>
// Starts the server itself: port A with data folder D, then port B with the same D, then port C with a
// fresh data folder (the control). Prints plain "<row>: true|false" lines and exits 1 when one is false.
// The token is never printed.
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, statSync, existsSync, openSync, closeSync } from 'node:fs';
import { tmpdir } from 'node:os';
import http from 'node:http';

const [pwDir, serverDir, nodeName, tokenFile, folder, fileName] = process.argv.slice(2);
const { chromium } = createRequire(join(pwDir, 'x.js'))('playwright');
const token = readFileSync(tokenFile, 'utf8').trim();
const hide = t => String(t).split(token).join('<token>');
const MARKER = 'mossunsavedmarker7f3a';
const PORT_A = 18771, PORT_B = 18772, PORT_C = 18773;
const filePath = join(folder, fileName);
const original = readFileSync(filePath, 'utf8');
const D = mkdtempSync(join(tmpdir(), 'moss-userdata-'));
const D2 = mkdtempSync(join(tmpdir(), 'moss-userdata-fresh-'));
const diag = [];
const note = t => { if (diag.length < 200) diag.push(hide(t).slice(0, 700)); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const rows = [];
const row = (name, ok) => { rows.push([name, !!ok]); };

// Whole-run limit: a hang fails the row instead of the job's timeout.
const limit = setTimeout(() => { console.log('userdata check: time limit reached'); finish(1); }, 12 * 60 * 1000);

function get(port, path) {
	return new Promise(resolve => {
		const q = http.get({ host: '127.0.0.1', port, path, timeout: 3000 }, r => { r.resume(); resolve(r.statusCode); });
		q.on('error', () => resolve(0));
		q.on('timeout', () => { q.destroy(); resolve(0); });
	});
}

const servers = [];
async function startServer(port, dataDir, label) {
	const logPath = join(tmpdir(), `moss-userdata-server-${label}.log`);
	const fd = openSync(logPath, 'w');
	const proc = spawn(join(serverDir, nodeName), [join(serverDir, 'out', 'server-main.js'),
		'--host', '127.0.0.1', '--port', String(port), '--connection-token-file', tokenFile,
		'--accept-server-license-terms', '--telemetry-level', 'off', '--server-data-dir', dataDir], { stdio: ['ignore', fd, fd] });
	closeSync(fd);
	servers.push(proc);
	let code = 0;
	for (let i = 0; i < 60 && code !== 200; i++) { await sleep(1000); code = await get(port, '/version'); }
	note(`server ${label} on port ${port}: version endpoint ${code}`);
	return { proc, logPath, label };
}
async function stopServer(s) {
	const exited = new Promise(r => s.proc.once('exit', r));
	s.proc.kill('SIGTERM');
	await Promise.race([exited, sleep(10000)]);
	if (s.proc.exitCode === null && s.proc.signalCode === null) { s.proc.kill('SIGKILL'); await exited; }
	try { for (const l of readFileSync(s.logPath, 'utf8').split('\n').filter(l => /error|storage/i.test(l)).slice(0, 15)) note(`server ${s.label} log: ${l}`); } catch { /* none */ }
}

function filesUnder(dir) {
	const out = [];
	const walk = d => { let names = []; try { names = readdirSync(d); } catch { return; } for (const n of names) { const p = join(d, n); try { if (statSync(p).isDirectory()) walk(p); else out.push(p); } catch { /* gone */ } } };
	walk(dir);
	return out;
}
const backupHasMarker = dataDir => filesUnder(join(dataDir, 'data', 'User', 'Backups')).some(f => { try { return readFileSync(f, 'utf8').includes(MARKER); } catch { return false; } });
const settingsOnDisk = dataDir => { try { return readFileSync(join(dataDir, 'data', 'User', 'settings.json'), 'utf8'); } catch { return ''; } };

async function openPage(browser, port, label) {
	const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } }); // a new context: empty cookies, IndexedDB and localStorage
	const page = await ctx.newPage();
	let errors = 0;
	page.on('pageerror', e => { if (errors++ < 8) note(`${label} pageerror: ${e.message}`); });
	page.on('console', m => { if (m.type() === 'error' && errors++ < 8) note(`${label} console error: ${m.text()}`); });
	await page.goto(`http://127.0.0.1:${port}/?tkn=${token}&folder=${encodeURIComponent(folder)}`);
	await page.locator('.monaco-workbench').waitFor({ timeout: 90000 });
	const row = page.locator('.explorer-folders-view .monaco-list-row', { hasText: fileName }).first();
	await row.waitFor({ timeout: 90000 });
	page.mossLabel = label;
	for (let i = 0; i < 8; i++) { if (await answerDialog(page)) break; await sleep(1000); }
	await sleep(3000);
	return { ctx, page };
}
// The workspace-trust question, when it is asked (it can come late), is answered "I trust" through the dialog.
async function answerDialog(page) {
	const box = page.locator('.monaco-dialog-box');
	if (!(await box.count())) return false;
	const buttons = (await box.first().locator('.monaco-button').allInnerTexts()).map(t => t.trim());
	note(`${page.mossLabel}: dialog: ${(await box.first().innerText()).replace(/\s+/g, ' ').slice(0, 160)}; buttons: ${buttons.join(' | ')}`);
	const yes = box.first().locator('.monaco-button', { hasText: /trust/i, hasNotText: /don.t|do not|not trust/i }).first();
	if (await yes.count()) { await yes.click(); await sleep(1500); return true; }
	return false;
}
const panelVisible = page => page.evaluate(() => { const p = document.querySelector('.part.panel'); return !!p && p.offsetParent !== null && p.getBoundingClientRect().height > 0; });
const editorText = page => page.evaluate(() => [...document.querySelectorAll('.part.editor .monaco-editor .view-lines')].filter(e => e.offsetParent !== null).map(e => e.innerText).join('\n').replace(/ /g, ' '));
const fileTabs = page => page.locator('.tabs-container .tab', { hasText: fileName });
async function runCommand(page, label) {
	await answerDialog(page);
	await page.keyboard.press('Escape');
	await page.keyboard.press('F1');
	await page.locator('.quick-input-widget').waitFor({ state: 'visible', timeout: 10000 });
	await page.keyboard.type(label);
	const item = page.locator('.quick-input-list .monaco-list-row', { hasText: label }).first();
	await item.waitFor({ timeout: 10000 });
	await item.click();
	await sleep(1500);
}
async function openFileFromExplorer(page) {
	await answerDialog(page);
	try {
		await page.locator('.explorer-folders-view .monaco-list-row', { hasText: fileName }).first().click({ timeout: 10000 });
	} catch (e) {
		// Something covers the Explorer: open the folder's file through Quick Open instead (the same URI).
		note(`${page.mossLabel}: Explorer click failed (${String(e.message).split('\n').slice(-3).join(' ').slice(0, 200)}); using Quick Open`);
		await answerDialog(page);
		await page.keyboard.press('Escape');
		await page.keyboard.press('Control+P');
		await page.locator('.quick-input-widget').waitFor({ state: 'visible', timeout: 10000 });
		await page.keyboard.type(fileName);
		const item = page.locator('.quick-input-list .monaco-list-row', { hasText: fileName }).first();
		await item.waitFor({ timeout: 15000 });
		await item.click();
	}
	await fileTabs(page).first().waitFor({ timeout: 20000 });
	await sleep(1500);
}
async function settingFromPage(page) {
	await runCommand(page, 'Preferences: Open User Settings (JSON)');
	// Read the editor that opened, whatever its tab is called.
	let text = '';
	for (let i = 0; i < 20; i++) { text = (await editorText(page)).replace(/\s+/g, ''); if (text.includes('{') && !text.includes(MARKER)) break; await sleep(1000); }
	note(`tabs after opening the user settings: ${(await page.locator('.tabs-container .tab').allInnerTexts()).map(t => t.replace(/\s+/g, ' ').trim()).join(' | ')}`);
	return text;
}

let exitCode = 0;
function finish(code) {
	for (const d of diag) console.log('diag: ' + d);
	for (const [name, ok] of rows) console.log(`${name}: ${ok}`);
	for (const s of servers) { try { s.kill('SIGKILL'); } catch { /* exited */ } }
	process.exit(code || (rows.length === 0 || rows.some(([, ok]) => !ok) ? 1 : 0));
}

const browser = await chromium.launch();
try {
	// Port A, data folder D: type without saving, change a setting, open the panel.
	const a = await startServer(PORT_A, D, 'A');
	const pa = await openPage(browser, PORT_A, 'A');
	await openFileFromExplorer(pa.page);
	// The web workbench saves after 1 s by default; auto save is turned off through the page first, so the
	// text stays unsaved (this is also a setting changed through the page).
	let autoSaveOff = false;
	for (let i = 0; i < 2 && !autoSaveOff; i++) {
		await runCommand(pa.page, 'File: Toggle Auto Save');
		for (let j = 0; j < 15 && !autoSaveOff; j++) { autoSaveOff = /"files\.autoSave"\s*:\s*"off"/.test(settingsOnDisk(D)); if (!autoSaveOff) await sleep(1000); }
	}
	console.log(`auto save turned off through the page: ${autoSaveOff}`);
	await pa.page.locator('.part.editor .monaco-editor .view-lines').first().click();
	await pa.page.keyboard.press('Control+End');
	await pa.page.keyboard.type(MARKER);
	await sleep(500);
	if (!(await editorText(pa.page)).includes(MARKER)) { note('A: typed text not shown, inserting it instead'); await pa.page.keyboard.insertText(MARKER); }
	await pa.page.keyboard.press('Escape');
	note(`A: editor shows the marker: ${(await editorText(pa.page)).includes(MARKER)}; tab dirty: ${await fileTabs(pa.page).and(pa.page.locator('.dirty')).count() > 0}`);
	let backup = false;
	for (let i = 0; i < 30 && !backup; i++) { await sleep(1000); backup = backupHasMarker(D); }
	console.log(`backup written in the server's data folder: ${backup}`);
	await runCommand(pa.page, 'View: Toggle Minimap');
	let onDisk = false;
	for (let i = 0; i < 20 && !onDisk; i++) { onDisk = /"editor\.minimap\.enabled"\s*:\s*false/.test(settingsOnDisk(D)); if (!onDisk) await sleep(1000); }
	console.log(`setting written to settings.json in the server's data folder: ${onDisk}`);
	const panelBefore = await panelVisible(pa.page);
	await runCommand(pa.page, 'View: Toggle Panel Visibility');
	const panelAfter = await panelVisible(pa.page);
	note(`A: panel visible before the toggle: ${panelBefore}, after: ${panelAfter}`);
	await sleep(9000); // past the 5 s storage flush and the 1 s backup delay
	await pa.ctx.close();
	await stopServer(a);

	// Port B, the same data folder, a new browser context with empty storage.
	const b = await startServer(PORT_B, D, 'B');
	const pb = await openPage(browser, PORT_B, 'B');
	const panelB = await panelVisible(pb.page);
	note(`B: file tabs before opening from the Explorer: ${await fileTabs(pb.page).count()}`);
	await openFileFromExplorer(pb.page);
	const textB = await editorText(pb.page);
	const tabsB = await fileTabs(pb.page).count();
	const dirtyB = await fileTabs(pb.page).and(pb.page.locator('.dirty')).count() > 0;
	note(`B: file tabs after opening from the Explorer: ${tabsB}`);
	row('text back', textB.includes(MARKER) && tabsB === 1);
	row('still unsaved (dirty)', dirtyB);
	const settingB = await settingFromPage(pb.page);
	row('setting kept', settingB.includes('"editor.minimap.enabled":false') && settingB.includes('"files.autoSave":"off"'));
	row('UI state kept (the panel as it was left)', panelBefore !== panelAfter && panelB === panelAfter);
	row('file on disk unchanged', readFileSync(filePath, 'utf8') === original);
	await pb.ctx.close();
	await stopServer(b);

	// Control: port C with a fresh data folder shows none of it, so it came from the data folder D.
	const c = await startServer(PORT_C, D2, 'C');
	const pc = await openPage(browser, PORT_C, 'C');
	const panelC = await panelVisible(pc.page);
	await openFileFromExplorer(pc.page);
	const textC = await editorText(pc.page);
	const dirtyC = await fileTabs(pc.page).and(pc.page.locator('.dirty')).count() > 0;
	const settingC = await settingFromPage(pc.page);
	note(`C: marker shown: ${textC.includes(MARKER)}, dirty: ${dirtyC}, setting set: ${settingC.includes('"editor.minimap.enabled":false')}, panel visible: ${panelC}`);
	row('a fresh data folder starts empty (no text, no setting, the default panel)', !textC.includes(MARKER) && !dirtyC && !settingC.includes('"editor.minimap.enabled":false') && panelC === panelBefore);
	await pc.ctx.close();
	await stopServer(c);
	row('file on disk unchanged after all three runs', readFileSync(filePath, 'utf8') === original);
	const U = join(D, 'data', 'User');
	const workspaceDbs = filesUnder(join(U, 'workspaceStorage')).filter(f => f.endsWith('state.vscdb'));
	note(`data folder: workspace state databases: ${workspaceDbs.length}`);
	row('the data folder holds the backups, settings.json and the UI state databases', existsSync(join(U, 'Backups')) && existsSync(join(U, 'settings.json'))
		&& existsSync(join(U, 'globalStorage', 'state.vscdb')) && workspaceDbs.length > 0 && existsSync(join(U, 'sharedData', 'sharedStorage', 'state.vscdb')));
} catch (e) {
	note(`error: ${e && e.stack ? e.stack.split('\n').slice(0, 4).join(' | ') : e}`);
	exitCode = 1;
} finally {
	clearTimeout(limit);
	await browser.close().catch(() => { });
}
finish(exitCode);
