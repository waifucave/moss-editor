// Prints sizes of a built output folder and its archive, the same on every OS.
// Usage: node scripts/measure.mjs <output folder> <archive> [exe suffix]
import { lstatSync, readdirSync, readFileSync, createReadStream } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { createHash } from 'node:crypto';

const [dir, archive, exe = ''] = process.argv.slice(2);
const mb = b => (b / 1048576).toFixed(1);
const folders = new Map();
let files = 0, total = 0;
function walk(d) {
  let sum = 0;
  for (const e of readdirSync(d, { withFileTypes: true })) {
    const p = join(d, e.name);
    if (e.isDirectory()) sum += walk(p);
    else { const s = lstatSync(p).size; files++; sum += s; }
  }
  const depth = relative(dir, d).split(sep).filter(Boolean).length;
  if (depth <= 3) folders.set(relative(dir, d) || '.', sum);
  return sum;
}
total = walk(dir);
const ab = lstatSync(archive).size;
console.log(`archive bytes: ${ab}`);
console.log(`archive MB: ${mb(ab)}`);
console.log(`unpacked bytes: ${total}`);
console.log(`unpacked MB: ${mb(total)}`);
console.log(`file count: ${files}`);
const h = createHash('sha256');
await new Promise((res, rej) => createReadStream(archive).on('data', c => h.update(c)).on('end', res).on('error', rej));
console.log(`sha256: ${h.digest('hex')}`);
const nb = lstatSync(join(dir, 'node' + exe)).size;
console.log(`bundled node bytes: ${nb} (${mb(nb)} MB)`);
console.log('--- 15 largest folders (apparent size, depth 3)');
[...folders.entries()].filter(([k]) => k !== '.').sort((a, b) => b[1] - a[1]).slice(0, 15)
  .forEach(([k, v]) => console.log(`${mb(v).padStart(8)} MB  ${k}`));
