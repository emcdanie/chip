// Reading the client records, and knowing when something names a private client. No dependencies beyond Node, so the
// server and scripts/private-client-guard.mjs (a git hook) read the same records the same way. Writing them is
// lib/clients.mjs; the routes are lib/client-routes.mjs.
//
// The records live outside CHIP's folder: CHIP_CLIENTS_DIR, else ~/.chip/clients (CHIP_HOME stands in for ~ in tests).
// The folder is the registry: one folder per client, <id>/client.json. The id is random, so an address or a log that
// carries it says nothing about the client. BELLA is built in and has no record.
import { existsSync, readFileSync, readdirSync, realpathSync } from 'node:fs';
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
// the name as written, and as a slug or one word: "Sample client", "sample-client", "SampleClient"
const namePatterns = (name) => {
  const words = name.normalize('NFC').split(/[\s_-]+/).filter(Boolean);
  return words.length ? [new RegExp(`(?<!${EDGE})${words.map(esc).join('[\\s_-]*')}(?!${EDGE})`, 'iu')] : [];
};
// the folder in full, from ~, and from the home folder when that is two names or more
function pathPatterns(folder) {
  const rel = relative(realish(home()), folder);
  const forms = [folder];
  if (rel && !rel.startsWith('..')) forms.push(`~/${rel}`, ...(rel.includes(sep) ? [rel] : []));
  return forms.map((f) => new RegExp(`${esc(f.normalize('NFC'))}(?!${EDGE})`, 'iu'));
}
/** A test for text: does it name any private client, by name or folder? Never says which. */
export function privateMatcher(clients = readRegistry().clients) {
  const patterns = clients.filter((c) => c.private !== false).flatMap((c) => [...namePatterns(c.name), ...(typeof c.folder === 'string' ? pathPatterns(c.folder) : [])]);
  return (text) => {
    const t = String(text).normalize('NFC');
    return patterns.some((p) => p.test(t));
  };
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
