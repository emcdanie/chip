// Builds gen/icon.icns (16 to 1024, @1x and @2x) from CHIP's app icon master,
// the same picture the browser app and the Dock use (app/public/app-icon-2/icon-1024.png).
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const src = join(here, '..', 'app', 'public', 'app-icon-2', 'icon-1024.png');
const gen = join(here, 'gen');
const set = join(gen, 'icon.iconset');
rmSync(gen, { recursive: true, force: true });
mkdirSync(set, { recursive: true });
const size = (px, out) => execFileSync('sips', ['-z', String(px), String(px), src, '--out', out], { stdio: 'ignore' });
for (const s of [16, 32, 128, 256, 512]) {
  size(s, join(set, `icon_${s}x${s}.png`));
  size(s * 2, join(set, `icon_${s}x${s}@2x.png`));
}
execFileSync('iconutil', ['-c', 'icns', set, '-o', join(gen, 'icon.icns')]);
size(256, join(gen, 'icon-256.png'));
rmSync(set, { recursive: true, force: true });
console.log('gen/icon.icns ready');
