// Replaces the icons the server and the web workbench show with MOSS's logo.
// Usage: node scripts/apply-branding.mjs <path to the upstream checkout>
// Needs @resvg/resvg-js, installed on the CI runner into the folder named by RESVG_DIR (never run on a laptop).
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const root = process.argv[2];
if (!root) { console.error('usage: apply-branding.mjs <vscode dir>'); process.exit(2); }
if (!process.env.RESVG_DIR) { console.error('RESVG_DIR must name the folder where @resvg/resvg-js is installed'); process.exit(2); }
const { Resvg } = createRequire(join(process.env.RESVG_DIR, 'x.js'))('@resvg/resvg-js');

const here = dirname(fileURLToPath(import.meta.url));
const svgPath = join(here, '..', 'brand', 'moss-editor.svg');
const svgText = readFileSync(svgPath, 'utf8');
const server = join(root, 'resources', 'server');

const png = size => Buffer.from(new Resvg(svgText, { fitTo: { mode: 'width', value: size } }).render().asPng());
writeFileSync(join(server, 'code-192.png'), png(192));
writeFileSync(join(server, 'code-512.png'), png(512));

// favicon.ico: an ICO container with PNG images (16, 32, 48, 256).
const sizes = [16, 32, 48, 256];
const images = sizes.map(png);
const head = Buffer.alloc(6 + 16 * sizes.length);
head.writeUInt16LE(1, 2);
head.writeUInt16LE(sizes.length, 4);
let offset = head.length;
sizes.forEach((s, i) => {
  const e = 6 + 16 * i;
  head.writeUInt8(s === 256 ? 0 : s, e);
  head.writeUInt8(s === 256 ? 0 : s, e + 1);
  head.writeUInt16LE(1, e + 4);
  head.writeUInt16LE(32, e + 6);
  head.writeUInt32LE(images[i].length, e + 8);
  head.writeUInt32LE(offset, e + 12);
  offset += images[i].length;
});
writeFileSync(join(server, 'favicon.ico'), Buffer.concat([head, ...images]));

// Web manifest names.
const mfile = join(server, 'manifest.json');
const m = JSON.parse(readFileSync(mfile, 'utf8'));
m.name = 'MOSS Editor';
m.short_name = 'MOSS Editor';
writeFileSync(mfile, JSON.stringify(m, null, '\t') + '\n');

// Editor watermark (shown in an empty editor group): the logo, faint, for every theme kind.
const inner = svgText.replace(/^<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');
const mark = `<svg width="260" height="260" viewBox="0 0 1024 1024" opacity="0.3" xmlns="http://www.w3.org/2000/svg">${inner}</svg>\n`;
for (const dir of ['src/vs/workbench/browser/parts/editor/media', 'src/vs/sessions/contrib/chat/browser/media']) {
  for (const kind of ['dark', 'light', 'hcDark', 'hcLight']) {
    const f = join(root, dir, dir.includes('sessions') ? `letterpress-sessions-${kind}.svg` : `letterpress-${kind}.svg`);
    if (existsSync(f)) writeFileSync(f, mark); // the sessions folder has only dark and light
  }
}
console.log('branding applied');
