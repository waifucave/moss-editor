// Replaces the icons the server and the web workbench show with MOSS's logo.
// Usage: node scripts/apply-branding.mjs <path to the upstream checkout>
// Needs rsvg-convert (librsvg2-bin) and ImageMagick's `convert` on the runner; never run on a laptop.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync, mkdtempSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';

const root = process.argv[2];
if (!root) { console.error('usage: apply-branding.mjs <vscode dir>'); process.exit(2); }
const here = dirname(fileURLToPath(import.meta.url));
const svg = join(here, '..', 'brand', 'moss-editor.svg');
const server = join(root, 'resources', 'server');

const png = (size, out) => execFileSync('rsvg-convert', ['-w', String(size), '-h', String(size), '-o', out, svg]);
png(192, join(server, 'code-192.png'));
png(512, join(server, 'code-512.png'));

const tmp = mkdtempSync(join(tmpdir(), 'moss-editor-ico-'));
for (const s of [16, 32, 48, 256]) png(s, join(tmp, `${s}.png`));
execFileSync('convert', [16, 32, 48, 256].map(s => join(tmp, `${s}.png`)).concat(join(server, 'favicon.ico')));

// Web manifest names.
const mfile = join(server, 'manifest.json');
const m = JSON.parse(readFileSync(mfile, 'utf8'));
m.name = 'MOSS Editor';
m.short_name = 'MOSS Editor';
writeFileSync(mfile, JSON.stringify(m, null, '\t') + '\n');

// Editor watermark (shown in an empty editor group): the logo, faint, for every theme kind.
const inner = readFileSync(svg, 'utf8').replace(/^<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');
const mark = `<svg width="260" height="260" viewBox="0 0 1024 1024" opacity="0.3" xmlns="http://www.w3.org/2000/svg">${inner}</svg>\n`;
for (const dir of ['src/vs/workbench/browser/parts/editor/media', 'src/vs/sessions/contrib/chat/browser/media']) {
  for (const kind of ['dark', 'light', 'hcDark', 'hcLight']) {
    const f = join(root, dir, dir.includes('sessions') ? `letterpress-sessions-${kind}.svg` : `letterpress-${kind}.svg`);
    if (existsSync(f)) writeFileSync(f, mark); // the sessions folder has only dark and light
  }
}
console.log('branding applied');
