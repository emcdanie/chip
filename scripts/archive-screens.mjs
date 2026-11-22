#!/usr/bin/env node
// Runs on Elleta's answers from docs/reference/screens/2026-11-23-cleanup/ (23 Nov 2026). The screens folder is
// gitignored and exists only on her Mac, so a group she marks Archive is packed into ~/DEV/chip-archive/<group>.zip,
// the zip is read back and must match the originals (file count and bytes), and only then are the originals removed.
// A group marked Delete for good is removed with no zip, and only after every Archive group has been verified.
// Dry run unless --run is given. Usage:
//   node scripts/archive-screens.mjs --archive "<id>,<id>" --delete "<id>" [--run]
// Group ids are the keys of docs/reference/screens/2026-11-23-cleanup/manifest.json.
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(homedir(), 'DEV/chip-archive');
const manifest = JSON.parse(readFileSync(join(ROOT, 'docs/reference/screens/2026-11-23-cleanup/manifest.json'), 'utf8'));
const arg = (k) => { const i = process.argv.indexOf(k); return i > -1 ? (process.argv[i + 1] || '').split(',').map((s) => s.trim()).filter(Boolean) : []; };
const run = process.argv.includes('--run');
const archive = arg('--archive'), del = arg('--delete');
for (const id of [...archive, ...del]) if (!manifest[id]) { console.error(`unknown group: ${id}`); process.exit(1); }
if (archive.some((id) => del.includes(id))) { console.error('a group cannot be both Archive and Delete for good'); process.exit(1); }

const tally = (p) => {
  const st = statSync(p);
  if (!st.isDirectory()) return { n: 1, b: st.size };
  let n = 0, b = 0;
  for (const f of readdirSync(p)) { const t = tally(join(p, f)); n += t.n; b += t.b; }
  return { n, b };
};
const sum = (paths) => paths.filter((p) => existsSync(join(ROOT, p))).reduce((a, p) => { const t = tally(join(ROOT, p)); return { n: a.n + t.n, b: a.b + t.b }; }, { n: 0, b: 0 });
const slug = (id) => id.replace(/[^\w.-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');

const verified = [];
for (const id of archive) {
  const paths = manifest[id].filter((p) => existsSync(join(ROOT, p)));
  const want = sum(paths);
  const zip = join(OUT, `${slug(id)}.zip`);
  console.log(`${id}: ${paths.length} items, ${want.n} files, ${want.b} bytes -> ${zip}`);
  if (!run) continue;
  mkdirSync(OUT, { recursive: true });
  execFileSync('zip', ['-r', '-q', '-y', zip, '--', ...paths], { cwd: ROOT, maxBuffer: 1 << 28 });
  // read the zip back: every file present, bytes equal
  const rows = execFileSync('unzip', ['-Zl', zip], { maxBuffer: 1 << 28 }).toString().split('\n').filter((l) => /^[-d]/.test(l));
  const files = rows.filter((l) => l[0] === '-');
  const got = { n: files.length, b: files.reduce((a, l) => a + Number(l.trim().split(/\s+/)[3]), 0) };
  if (got.n !== want.n || got.b !== want.b) { console.error(`MISMATCH ${id}: zip has ${got.n} files / ${got.b} bytes, originals ${want.n} / ${want.b}. Nothing removed.`); process.exit(1); }
  console.log(`  verified: ${got.n} files, ${got.b} bytes match`);
  verified.push({ id, paths });
}
if (!run) { console.log('dry run: nothing packed or removed. Add --run.'); process.exit(0); }
for (const { id, paths } of verified) { for (const p of paths) rmSync(join(ROOT, p), { recursive: true, force: true }); console.log(`removed originals of ${id}`); }
for (const id of del) { for (const p of manifest[id]) rmSync(join(ROOT, p), { recursive: true, force: true }); console.log(`deleted for good: ${id}`); }
