// Folders as settings (onboarding, 26 Nov): every folder CHIP reads besides its own checkout, in one list, instead of
// paths wired into a dozen files. Each folder is found, in this order: its environment variable (set when CHIP starts),
// the "folders" map in chip.config.local.json (what Connect writes), then the one place CHIP looks first (LOOK_IN: a DEV
// folder in home, else the folder beside CHIP's own checkout). A folder that is not there is "Not connected", with Connect; CHIP never
// makes, moves or deletes one. Only folders under the home folder can be connected.
import { existsSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
// CHIP_CONFIG_FILE: a test, or a second server, keeps its settings in a copy
export const CONFIG_FILE = () => process.env.CHIP_CONFIG_FILE || join(ROOT, 'chip.config.local.json');
const HOME = () => process.env.CHIP_HOME || homedir();
const expand = (p) => (typeof p === 'string' && p ? p.replace(/^~(?=\/|$)/, HOME()) : null);
// where CHIP looks: CHIP_LOOK_IN, else a DEV folder in home and the folder CHIP's own checkout sits in (a fresh clone
// puts BELLA beside CHIP, 4 Dec 2026), in that order
const LOOK_IN = () => {
  const own = expand(process.env.CHIP_LOOK_IN);
  if (own) return [own];
  return [...new Set([join(HOME(), 'DEV'), dirname(ROOT)])].filter((d) => existsSync(d));
};

/** The folders CHIP reads: what each is for in plain words, its variable, and its usual name. restart: read once when
 *  CHIP starts, so a new one takes effect on the next start. */
export const FOLDERS = [
  { id: 'bella', name: 'BELLA', what: 'The design system CHIP’s pages are built from and its checks read', env: ['BELLA_DIR'], usual: ['bella-parts', 'bella'], restart: true, check: ['tokens/bella.css', 'it has no tokens/bella.css, so it is not a BELLA checkout'] },
  { id: 'theme', name: 'BELLA docs', what: 'BELLA’s rules and docs, read by System › Docs and the Processes steps', env: ['BELLA_THEME_DIR'], usual: 'bella-chip-theme' },
  { id: 'site', name: 'Your site', what: 'The site the Playground opens and the reviews read', env: ['CHIP_PLAY_SITE_DIR'], usual: 'ctrl-alt-design', restart: true },
  { id: 'notes', name: 'Private notes', what: 'Notes Ask may read, kept outside the public repo', env: [], legacy: 'notesDir', usual: 'obi-notes', restart: true },
  { id: 'bench', name: 'Benchmark bench', what: 'The bench whose runs fill the audit reports', env: ['CHIP_ODSB_DIR', 'ODSB_DIR'], usual: 'tools/odsb' },
  { id: 'chipMain', name: 'CHIP’s main copy', what: 'The copy of CHIP that keeps the review pictures', env: ['CHIP_MAIN_DIR'], usual: 'chip', restart: true },
];
const byId = (id) => FOLDERS.find((f) => f.id === id) ?? null;

function readConfig() {
  try {
    return JSON.parse(readFileSync(CONFIG_FILE(), 'utf8'));
  } catch {
    return {};
  }
}

/** Where a folder is and how CHIP knows: { path, from: 'env' | 'settings' | 'usual' }. path is where CHIP will read,
 *  even when nothing is there yet (callers already check), so a missing folder reads as missing, never as CHIP's own. */
export function folderWhere(id, cfg = readConfig()) {
  const f = byId(id);
  if (!f) throw new Error(`No folder setting called ${id}`);
  const env = f.env.find((v) => process.env[v]);
  if (env) return { path: expand(process.env[env]), from: 'env', variable: env };
  const set = expand(cfg.folders?.[id]) ?? (f.legacy ? expand(cfg[f.legacy]) : null);
  if (set) return { path: set, from: 'settings' };
  // the first usual name that is there, in the first place it is found; else the first name in the first place
  const names = [f.usual].flat();
  const places = LOOK_IN();
  for (const d of places) for (const n of names) if (existsSync(join(d, n))) return { path: join(d, n), from: 'usual' };
  return { path: join(places[0] ?? dirname(ROOT), names[0]), from: 'usual' };
}
/** The path CHIP reads a folder from (see folderWhere). */
export const folderPath = (id) => folderWhere(id).path;

const isDir = (p) => {
  try {
    return statSync(p).isDirectory();
  } catch {
    return false;
  }
};

/** Every folder for the settings page: connected or not, where, and how it was found. */
export function folderStates() {
  const cfg = readConfig();
  return FOLDERS.map((f) => {
    const w = folderWhere(f.id, cfg);
    const there = isDir(w.path);
    const bad = there && f.check && !existsSync(join(w.path, f.check[0])) ? f.check[1] : null;
    return {
      id: f.id,
      name: f.name,
      what: f.what,
      path: w.path,
      state: there && !bad ? 'connected' : 'missing',
      from: w.from,
      variable: w.variable ?? null,
      restart: !!f.restart,
      // what is wrong and why, in plain words; the fix is Connect (or the variable, when one sets it)
      problem: there ? bad : w.from === 'usual' ? `CHIP looked for it at ${w.path.split(sep).slice(-2).join('/')} and found nothing there` : `nothing is at ${w.path}`,
    };
  });
}

/** Connect: keeps the folder in chip.config.local.json's "folders" map. Only an existing folder under home, and for
 *  BELLA one that holds BELLA's tokens. Says plainly what is wrong and what to do when it refuses. */
export function saveFolder(id, path) {
  const f = byId(String(id));
  if (!f) throw new Error('CHIP has no folder setting by that name.');
  if (typeof path !== 'string' || !path.trim() || path.includes('\0')) throw new Error('Pick a folder first.');
  const want = expand(path.trim());
  if (!want.startsWith(sep) || !isDir(want)) throw new Error('That folder is not there. Pick one that exists.');
  const real = realpathSync(want);
  const home = realpathSync(HOME());
  if (real !== home && !real.startsWith(home + sep)) throw new Error('Only folders inside your home folder can be connected.');
  if (f.check && !existsSync(join(real, f.check[0]))) throw new Error(`That folder can’t be ${f.name}: ${f.check[1]}. Pick the folder that holds it.`);
  const cfg = readConfig();
  cfg.folders = { ...(cfg.folders ?? {}), [f.id]: real };
  writeFileSync(CONFIG_FILE(), JSON.stringify(cfg, null, 2) + '\n');
  const env = f.env.find((v) => process.env[v]);
  return { id: f.id, path: real, restart: !!f.restart, overridden: env ?? null };
}
