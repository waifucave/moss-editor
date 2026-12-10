// Checks (and optionally repairs) the shape MOSS's archive reader accepts: no link entries, at most 32 path levels.
// Usage: node scripts/archive-shape.mjs fix <folder>
//        node scripts/archive-shape.mjs check <folder> <archive> <tar|zip>
// `fix` replaces every symbolic link and every hard link inside the folder by a real copy (broken links are removed) and prints what it found.
// `check` prints "links: N" and "deepest path: D" for the folder and the archive listing and exits 1 when N > 0 or D > 32.
import { lstatSync, readdirSync, readlinkSync, statSync, rmSync, cpSync, copyFileSync, renameSync } from 'node:fs';
import { join, basename, dirname, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';

const MAX_DEPTH = 32;
const [mode, folder, archive, kind] = process.argv.slice(2);
const top = basename(resolve(folder));

function walk(dir, visit) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    const st = lstatSync(p);
    visit(p, st);
    if (st.isDirectory() && !st.isSymbolicLink()) walk(p, visit);
  }
}

if (mode === 'fix') {
  const sym = [], hard = [];
  walk(folder, (p, st) => {
    if (st.isSymbolicLink()) sym.push(p);
    else if (st.isFile() && st.nlink > 1) hard.push(p);
  });
  console.log(`links found before the fix: symbolic ${sym.length}, hard ${hard.length}`);
  for (const p of sym.slice(0, 10)) console.log(`  symlink: ${p.slice(folder.length)} -> ${readlinkSync(p)}`);
  for (const p of hard.slice(0, 10)) console.log(`  hardlink: ${p.slice(folder.length)}`);
  let removed = 0;
  for (const p of sym) {
    let target = null;
    try { target = statSync(p); } catch { /* broken */ }
    const real = target ? resolve(dirname(p), readlinkSync(p)) : null;
    rmSync(p, { force: true });
    if (!target) { removed++; continue; }
    cpSync(real, p, { recursive: true, dereference: true });
  }
  for (const p of hard) { copyFileSync(p, p + '.moss-tmp'); rmSync(p); renameSync(p + '.moss-tmp', p); }
  console.log(`replaced ${sym.length - removed} symbolic links by copies, removed ${removed} broken ones, unlinked ${hard.length} hard links`);
  process.exit(0);
}

let links = 0, deepest = 0, deepestPath = '';
walk(folder, (p, st) => {
  if (st.isSymbolicLink() || (st.isFile() && st.nlink > 1)) links++;
  const d = (top + '/' + p.slice(folder.length + 1).split(/[\\/]/).join('/')).split('/').filter(Boolean).length;
  if (d > deepest) { deepest = d; deepestPath = p.slice(folder.length + 1); }
});
console.log(`folder: links: ${links}, deepest path: ${deepest} (${deepestPath})`);

// The archive's own listing.
let aLinks = 0, aDeep = 0, aPath = '';
if (kind === 'tar') {
  const names = execFileSync('tar', ['-tzf', archive], { encoding: 'utf8', maxBuffer: 1 << 28 }).split('\n').filter(Boolean);
  const types = execFileSync('tar', ['-tvzf', archive], { encoding: 'utf8', maxBuffer: 1 << 28 }).split('\n').filter(Boolean).map(l => l[0]);
  aLinks = types.filter(t => t === 'l' || t === 'h').length;
  for (const n of names) { const d = n.split('/').filter(Boolean).length; if (d > aDeep) { aDeep = d; aPath = n; } }
} else {
  const out = execFileSync('7z', ['l', '-slt', archive], { encoding: 'utf8', maxBuffer: 1 << 28 });
  const paths = [...out.matchAll(/^Path = (.*)$/gm)].map(m => m[1]).slice(1);
  for (const n of paths) { const d = n.split(/[\\/]/).filter(Boolean).length; if (d > aDeep) { aDeep = d; aPath = n; } }
  aLinks = (out.match(/^Symbolic Link = \+/gm) ?? []).length;
}
console.log(`archive: links: ${aLinks}, deepest path: ${aDeep} (${aPath})`);
const L = links + aLinks, D = Math.max(deepest, aDeep);
console.log(`links: ${L}`);
console.log(`deepest path: ${D}`);
if (L > 0 || D > MAX_DEPTH) { console.error(`archive shape refused: links ${L}, deepest path ${D} (limit ${MAX_DEPTH})`); process.exit(1); }
