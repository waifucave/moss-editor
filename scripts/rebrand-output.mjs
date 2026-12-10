// Rebrands the product names in the settings descriptions of the built-in extensions (package.nls.json) of a BUILT output folder.
// Usage: node scripts/rebrand-output.mjs <output folder>
import { readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const dir = join(process.argv[2] ?? '', 'extensions');
let files = 0, n = 0;
for (const e of readdirSync(dir, { withFileTypes: true })) {
  if (!e.isDirectory()) continue;
  const p = join(dir, e.name, 'package.nls.json');
  if (!existsSync(p)) continue;
  const text = readFileSync(p, 'utf8');
  const hits = (text.match(/Visual Studio Code|VS Code/g) ?? []).length;
  if (!hits) continue;
  writeFileSync(p, text.replace(/Visual Studio Code/g, 'MOSS Editor').replace(/VS Code/g, 'MOSS Editor'));
  files++; n += hits;
}
console.log(`package.nls.json: ${n} replaced in ${files} files`);
