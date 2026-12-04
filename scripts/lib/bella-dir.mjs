// The one place CHIP finds BELLA (19 Nov 2026, build review: half the entry
// points fell back to ~/DEV/bella, an old feat/chip-components checkout with
// old tokens and no Lexend). Every build, script and the server resolve BELLA
// here: BELLA_DIR when set, else the folder setting, else bella-parts or bella in ~/DEV or beside CHIP. It must exist
// and hold the parts CHIP's pages use (NEEDS), or this throws with the reason. Its branch is a chip/* line, BELLA's
// main (what a fresh clone gets, 4 Dec 2026) or a detached checkout (the CI gate); NEEDS is what keeps an old
// checkout out. The first call prints which BELLA was used.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { folderWhere } from '../../server/lib/folders.mjs';

// BELLA is one of CHIP's folder settings (server/lib/folders.mjs): BELLA_DIR, else the folder Connect saved, else bella-parts
// where CHIP looks first
export const DEFAULT_BELLA = folderWhere('bella').path;
// parts and props CHIP's pages need, checked on every resolve: [file, a word it must hold]
const NEEDS = [
  ['src/components/NavItem/NavItem.tsx'],
  ['src/components/ListRow/ListRow.tsx', 'statusBar'],
  ['src/components/TaskCard/TaskCard.tsx', 'onOpen'],
];
let said = false;

export function bellaDir({ quiet = false } = {}) {
  const where = folderWhere('bella');
  const dir = resolve(where.path);
  const from = where.from === 'env' ? 'BELLA_DIR' : where.from === 'settings' ? 'CHIP’s folder settings' : 'default';
  if (!existsSync(join(dir, 'tokens', 'bella.css'))) {
    throw new Error(`CHIP: no BELLA at ${dir} (${from}): tokens/bella.css missing. Connect a BELLA checkout on a chip/* branch in Settings › Folders, or set BELLA_DIR.`);
  }
  let branch = '';
  try {
    // a git hook sets GIT_DIR (absolute in a worktree), which would read CHIP's own branch, not BELLA's
    const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^GIT_(DIR|WORK_TREE|INDEX_FILE|COMMON_DIR|PREFIX)$/.test(k)));
    branch = execFileSync('git', ['-C', dir, 'branch', '--show-current'], { encoding: 'utf8', env }).trim();
  } catch {
    throw new Error(`CHIP: BELLA at ${dir} is not a git checkout, so its branch cannot be checked.`);
  }
  if (branch && !branch.startsWith('chip/') && branch !== 'main') {
    throw new Error(`CHIP: BELLA at ${dir} is on "${branch}". CHIP builds against BELLA's main or a chip/* line: switch that checkout, or connect another one in Settings › Folders.`);
  }
  // the parts CHIP's pages use must be there, or the build looks right and renders old parts
  // (audit 21 Nov: the default checkout has an old ListRow): stop with the reason and the fix
  const missing = NEEDS.filter(([file, word]) => !existsSync(join(dir, file)) || (word && !readFileSync(join(dir, file), 'utf8').includes(word))).map(([file, word]) => (word ? `${file} without ${word}` : file));
  if (missing.length) {
    throw new Error(`CHIP: BELLA at ${dir} (${from}) lacks parts CHIP's pages use: ${missing.join('; ')}. Connect the BELLA with them in Settings › Folders, or set BELLA_DIR.`);
  }
  if (!said && !quiet) {
    console.log(`CHIP: using BELLA ${dir} (${branch || 'detached'}, ${from})`);
    said = true;
  }
  return dir;
}
