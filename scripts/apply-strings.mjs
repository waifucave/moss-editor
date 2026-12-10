// Rebrands the product names a user of the web workbench can see in the SOURCE.
// Usage: node scripts/apply-strings.mjs <path to the upstream checkout>   (run after the patches)
// 1. Every line that calls localize()/localize2() under src/vs/{workbench,platform,code,server}: the phrases below become "MOSS Editor".
//    Test folders and the folders of removed parts (sessions, agentHost, copilot) are skipped.
//    A static name is used instead of product.nameLong: the strings are build-time constants and "MOSS Editor" is this product's only name.
// 2. A few files whose text is not passed through localize(): the system-extension notice, the Interactive Playground, callback.html.
// Not touched: comments, ids, URLs (they hold no spaced phrase), extension READMEs.
// Extension package.nls.json files are rebranded on the build output (scripts/rebrand-output.mjs): the js-debug extension arrives after this step.
import { readdirSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import { join, sep } from 'node:path';

const root = process.argv[2];
if (!root) { console.error('usage: apply-strings.mjs <vscode dir>'); process.exit(2); }

const PHRASES = [[/Visual Studio Code/g, 'MOSS Editor'], [/VS Code/g, 'MOSS Editor']];
const rebrand = s => PHRASES.reduce((t, [re, to]) => t.replace(re, to), s);
const count = s => PHRASES.reduce((n, [re]) => n + (s.match(re)?.length ?? 0), 0);

const SKIP = /(^|\/)(test|tests|sessions|agentHost|copilot)(\/|$)/;
// The exact counts for upstream 1.150.0, the same on every platform. Any difference (upstream drift, or a platform reading paths differently) fails the build.
const EXPECTED_LINES = 255, EXPECTED_FILES = 96;
let files = 0, lines = 0;
function walk(dir) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    const rel = p.slice(root.length + 1).split(sep).join('/');
    if (SKIP.test(rel)) continue;
    if (e.isDirectory()) { walk(p); continue; }
    if (!e.name.endsWith('.ts') || e.name.endsWith('.test.ts')) continue;
    const text = readFileSync(p, 'utf8');
    if (!/Visual Studio Code|VS Code/.test(text)) continue;
    let changed = 0;
    const out = text.split('\n').map(line => {
      if (!/\blocalize2?\(/.test(line) || !/Visual Studio Code|VS Code/.test(line)) return line;
      // only the text after the call is changed
      const i = line.search(/\blocalize2?\(/);
      const next = line.slice(0, i) + rebrand(line.slice(i));
      if (next !== line) changed++;
      return next;
    }).join('\n');
    if (changed) { writeFileSync(p, out); files++; lines += changed; }
  }
}
for (const d of ['workbench', 'platform', 'code', 'server']) walk(join(root, 'src', 'vs', d));
console.log(`localize lines rebranded: ${lines} in ${files} files`);
if (lines !== EXPECTED_LINES || files !== EXPECTED_FILES) { console.error(`expected ${EXPECTED_LINES} lines in ${EXPECTED_FILES} files, got ${lines} in ${files}`); process.exit(1); }

const explicit = [
  'src/vs/workbench/contrib/extensions/browser/extensionsWorkbenchService.ts', // "bundled with Visual Studio Code" notice (a template literal)
  'src/vs/workbench/contrib/welcomeWalkthrough/browser/editor/vs_code_editor_walkthrough.ts', // Interactive Playground
  'src/vs/code/browser/workbench/callback.html', // title and body
];
for (const f of explicit) {
  const p = join(root, f);
  const text = readFileSync(p, 'utf8');
  const n = count(text);
  if (n === 0) { console.error(`no phrase found in ${f}; the upstream text changed`); process.exit(1); }
  writeFileSync(p, rebrand(text));
  console.log(`${f}: ${n} replaced`);
}
