// Reading the client records, and knowing when something names a private client. No dependencies beyond Node, so the
// server and scripts/private-client-guard.mjs (a git hook) read the same records the same way. Writing them is
// lib/clients.mjs; the routes are lib/client-routes.mjs.
//
// The records live outside CHIP's folder: CHIP_CLIENTS_DIR, else ~/.chip/clients (CHIP_HOME stands in for ~ in tests).
// The folder is the registry: one folder per client, <id>/client.json. The id is random, so an address or a log that
// carries it says nothing about the client. BELLA is built in and has no record.
import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, readFileSync, readdirSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';

export const BELLA_ID = 'bella';
export const CLIENT_ID = /^c-[0-9a-f]{12}$/;
export const home = () => process.env.CHIP_HOME || homedir();
export const clientsRoot = () => resolve(process.env.CHIP_CLIENTS_DIR || join(home(), '.chip', 'clients'));

/** The real path, also for something not there yet (its nearest real parent plus the rest). */
export function realish(p) {
  const full = resolve(p);
  try {
    return realpathSync.native(full);
  } catch {
    return dirname(full) === full ? full : join(realish(dirname(full)), basename(full));
  }
}
const fold = (p) => p.normalize('NFC').toLowerCase(); // a Mac's disk ignores case, so the comparison does too
/** True when path is folder, or is inside it. */
export const within = (path, folder) => fold(path) === fold(folder) || fold(path).startsWith(fold(folder.endsWith(sep) ? folder : folder + sep));

const recordFile = (id) => join(clientsRoot(), id, 'client.json');
/** One record, or null: an id that is not one, nothing there, or a record that can't be read. */
export function readClient(id) {
  if (!CLIENT_ID.test(String(id))) return null;
  try {
    const r = JSON.parse(readFileSync(recordFile(id), 'utf8'));
    return r && typeof r.name === 'string' && r.name ? { ...r, id, private: r.private !== false } : null;
  } catch {
    return null;
  }
}

/** Every record, oldest first. damaged counts records that are there and can't be read. Throws when the registry itself
 *  can't be listed, so a check never passes on records it did not see. */
export function readRegistry() {
  let names;
  try {
    names = readdirSync(clientsRoot());
  } catch (e) {
    if (e.code === 'ENOENT') return { clients: [], damaged: 0 };
    throw e;
  }
  const clients = [];
  let damaged = 0;
  for (const id of names.filter((n) => CLIENT_ID.test(n))) {
    const r = readClient(id);
    if (r) clients.push(r);
    else if (existsSync(recordFile(id))) damaged += 1;
  }
  return { clients: clients.sort((a, b) => String(a.addedAt).localeCompare(String(b.addedAt))), damaged };
}

/* ---------- does this name a private client? ---------- */
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const EDGE = '[\\p{L}\\p{N}]';
const UNSEEN = /[\p{Default_Ignorable_Code_Point}\p{Cf}\p{M}]/gu;
// as read by a person: full-width and other look-alike forms made ordinary (NFKD), accents and characters nobody sees
// (zero-width, soft hyphen) taken out, and "\ " or "\/" read as the space or slash it stands for
const flat = (s) => String(s).normalize('NFKD').replace(UNSEEN, '').replace(/\\(?=[ /])/g, '');
const percent = (s) => s.replace(/(?:%[0-9a-f]{2})+/gi, (run) => {
  try {
    return decodeURIComponent(run);
  } catch {
    return run.replace(/%([0-7][0-9a-f])/gi, (_, h) => String.fromCharCode(parseInt(h, 16)));
  }
});
/** The text, and the text with its percent-encoding undone (up to three times over). */
function readings(text) {
  const raw = flat(text);
  let open = raw;
  for (let i = 0; i < 3; i++) {
    const next = flat(percent(open));
    if (next === open) break;
    open = next;
  }
  return open === raw ? [raw] : [raw, open];
}
// the name's words with anything but letters and numbers between them (spaces, dots, slashes, dashes) or nothing, and
// the last word in the plural too
function namePatterns(name) {
  const words = flat(name).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  if (!words.length) return [];
  const last = words.pop();
  const ends = [`${esc(last)}(?:e?s)?`, ...(/[^aeiou]y$/i.test(last) ? [`${esc(last.slice(0, -1))}ies`] : [])];
  const body = [...words.map(esc), `(?:${ends.join('|')})`].join('[^\\p{L}\\p{N}]{0,8}');
  return [new RegExp(`(?<!${EDGE})${body}(?!${EDGE})`, 'iu')];
}
// the folder in full, from ~, and from the home folder when that is two names or more
function pathPatterns(folder) {
  const rel = relative(realish(home()), folder);
  const forms = [folder];
  if (rel && !rel.startsWith('..')) forms.push(`~/${rel}`, ...(rel.includes(sep) ? [rel] : []));
  return forms.map((f) => new RegExp(`${esc(flat(f))}(?!${EDGE})`, 'iu'));
}
/** A test for text: { id, kind: 'name' | 'folder' } for the first private client it names, else null. */
export function privateMatcher(clients = readRegistry().clients) {
  const patterns = clients.filter((c) => c.private !== false).flatMap((c) => [
    ...namePatterns(c.name).map((re) => ({ re, hit: { id: c.id, kind: 'name' } })),
    ...(typeof c.folder === 'string' ? pathPatterns(c.folder) : []).map((re) => ({ re, hit: { id: c.id, kind: 'folder' } })),
  ]);
  return (text) => {
    if (!patterns.length) return null;
    const read = readings(text);
    // the folder first: a folder is often called after its client, and the path is the closer cause
    return [...patterns].sort((a, b) => a.hit.kind.localeCompare(b.hit.kind)).find((p) => read.some((t) => p.re.test(t)))?.hit ?? null;
  };
}

/* ---------- what may leave for a model, or be shown and saved in BELLA ---------- */
const UNREAD = { kind: 'unreadable' };
/** The matcher, closed when it cannot be sure: a registry or a record that can't be read counts every text as private. */
export function privateTest() {
  try {
    const { clients, damaged } = readRegistry();
    return damaged ? () => UNREAD : privateMatcher(clients);
  } catch {
    return () => UNREAD;
  }
}
/** A refusal that says its cause and its fix, and never the name or path. */
export function privateRefusal(hit) {
  const folder = hit.kind === 'folder';
  const [why, fix] = hit.kind === 'unreadable'
    ? ['CHIP can’t read a client record, so it can’t tell what is private and sent nothing.', 'Check ~/.chip/clients can be opened, or remove the damaged record and add that client again.']
    : [`This holds a private client’s ${folder ? 'folder path' : 'name'}, so CHIP kept it out of BELLA and away from every model.`,
      folder ? 'Take the path out and try again.' : 'Take the name out and try again. If it is an everyday word here, remove that client and add it again under a longer, more exact name.'];
  return { refused: true, cause: hit.kind === 'unreadable' ? 'client-records-unreadable' : `private-client-${hit.kind}`, ...(hit.id ? { client: { id: hit.id } } : {}), why, fix, error: `${why} ${fix}` };
}
/** The last check before text goes to a model: throws that refusal, in words a page shows as they are (said). Each text
 *  is read on its own. */
export function mayLeave(...texts) {
  const going = texts.filter(Boolean);
  if (!going.length) return;
  const test = privateTest();
  const hit = going.map(test).find(Boolean);
  if (!hit) return;
  const { error, cause } = privateRefusal(hit);
  throw Object.assign(new Error(error), { said: true, cause });
}
/** The first tracked text file under a checkout that names a private client: { file, hit }, or null. A run's agent can
 *  open any of them, so they are read before it starts. file is null when the path itself is the match. */
export function privateInFiles(dir) {
  try {
    const { clients, damaged } = readRegistry();
    if (!damaged && !clients.some((c) => c.private)) return null; // nothing to look for
  } catch {} // can't be read: the test below counts everything as private
  const test = privateTest();
  const files = execFileSync('git', ['-C', dir, 'ls-files', '-z'], { encoding: 'utf8', maxBuffer: 64 << 20, env: Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_'))) }).split('\0').filter(Boolean);
  for (const file of files) {
    const named = test(file);
    if (named) return { file: null, hit: named };
    let text = '';
    try {
      const s = lstatSync(join(dir, file));
      if (s.isFile() && s.size < 2_000_000) text = readFileSync(join(dir, file), 'utf8');
    } catch {}
    const hit = text && !text.includes('\0') ? test(text) : null;
    if (hit) return { file, hit };
  }
  return null;
}
/** True when the path is a private client's folder or inside it, however the path is written (a link included). */
export function inPrivateFolder(path) {
  if (typeof path !== 'string' || !path.trim() || path.includes('\0')) return false;
  const real = realish(path.trim().replace(/^~(?=\/|$)/, home()));
  return readRegistry().clients.some((c) => c.private && c.folder && within(real, c.folder));
}

/* ---------- how a request names its client ---------- */
/** From a request's address: { bella: true } when it names none or "bella"; { id } for another client; { id: null }
 *  for anything else written as client (twice, empty, "client[]", "Client"), which is never taken to mean BELLA. */
export function namedClient(url = '') {
  const at = String(url).indexOf('?');
  if (at < 0) return { bella: true };
  const found = [...new URLSearchParams(String(url).slice(at + 1))].filter(([k]) => /^client(\[.*)?$/i.test(k));
  if (!found.length) return { bella: true };
  const [[key, value]] = found;
  if (found.length > 1 || key !== 'client') return { bella: false, id: null };
  if (value === BELLA_ID) return { bella: true };
  return { bella: false, id: CLIENT_ID.test(value) ? value : null };
}
