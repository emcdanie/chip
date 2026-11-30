// Adding a client, connecting its folder and removing its record. Records are written only under CHIP_CLIENTS_DIR
// (lib/client-records.mjs reads them), folders 0700 and files 0600. A client's own folder is only ever read: the same
// limits as New > Project (lib/project-read.mjs: under the home folder, real path, notes by file name). A private
// client's notes may be headed private; text on the NDA term list is refused either way, and never named. Nothing here
// logs, and no error carries a name or a path.
import { randomBytes } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, sep } from 'node:path';
import { BELLA_DIR, ROOT } from './config.mjs';
import { folderStates } from './folders.mjs';
import { MAX_TEXT, NOTES, privateHeading, touchesNda, underHome, understand } from './project-read.mjs';
import { projectList } from './projects.mjs';
import { BELLA_ID, clientsRoot, home, readClient, readRegistry, realish, within } from './client-records.mjs';

/** A refusal in plain words: what is wrong and what to do. */
export class Refusal extends Error {
  constructor(message, status = 400, refused) {
    super(message);
    this.status = status;
    this.refused = refused;
  }
}
const NDA = 'That holds a word on your NDA list, so CHIP will not keep it. Pick another name or folder, or take the word out of the notes.';

/* ---------- checks ---------- */
/** A folder that can't be opened or is out of bounds, in plain words: the system's own message holds the path. */
export const folderProblem = (e) => new Refusal(
  e.code ? 'That folder is not there, or CHIP may not open it. Pick another.'
    : e.message === 'Not a folder' ? 'That is not a folder. Pick a folder inside your home folder.'
      : 'Only folders inside your home folder can be used. Pick one there.');
const overlaps = (a, b) => within(a, b) || within(b, a);

/** The records' folder, only when it is clear of CHIP's and BELLA's own folders. */
function safeRoot() {
  const root = realish(clientsRoot());
  if ([ROOT, BELLA_DIR].some((p) => overlaps(root, realish(p)))) {
    throw new Refusal('The clients folder is set inside CHIP’s or BELLA’s own folder. Set CHIP_CLIENTS_DIR to a folder of its own.', 500);
  }
  return root;
}

function cleanName(name, others) {
  const n = typeof name === 'string' ? name.normalize('NFC').replace(/\s+/g, ' ').trim() : '';
  // two letters or numbers at least: anything shorter would match ordinary words and block BELLA's own pages
  if ((n.match(/[\p{L}\p{N}]/gu)?.length ?? 0) < 2 || n.length > 60 || /\p{Cc}/u.test(n)) throw new Refusal('Give the client a name of 2 to 60 characters, with at least two letters or numbers.');
  if (touchesNda(n)) throw new Refusal(NDA, 400, 'private');
  const taken = (s) => String(s ?? '').toLowerCase() === n.toLowerCase();
  if (taken(BELLA_ID) || projectList().some((p) => taken(p.id) || taken(p.name) || taken(p.short))) throw new Refusal('CHIP already uses that name. Pick another.', 409);
  if (others.some((c) => taken(c.name))) throw new Refusal('There is already a client with that name.', 409);
  return n;
}

/** The folder's real path and what its notes say, or a refusal. Reads one notes file at most, writes nothing. */
function readClientFolder(dir, { isPrivate, id }) {
  let real;
  try {
    real = underHome(dir);
  } catch (e) {
    throw folderProblem(e);
  }
  if (real === realpathSync(home())) throw new Refusal('That is your whole home folder. Pick the client’s own folder.');
  const chips = [ROOT, BELLA_DIR, clientsRoot(), ...folderStates().map((f) => f.path), ...projectList().map((p) => p.repo)];
  if (chips.some((p) => overlaps(real, realish(p)))) {
    throw new Refusal('CHIP already reads that folder, or part of it, for BELLA, for itself or for a project. Pick the client’s own folder.');
  }
  if (readRegistry().clients.some((c) => c.id !== id && c.folder && overlaps(real, c.folder))) {
    throw new Refusal('Another client already uses that folder, or part of it. Pick this client’s own folder.', 409);
  }
  // a notes file that is a link out of the folder is not this client's, so it is not read
  const found = NOTES.filter((n) => {
    const file = join(real, n);
    return existsSync(file) && statSync(file).isFile() && realpathSync(file).startsWith(real + sep);
  });
  const first = found.find((n) => n !== 'AGENTS.md') ?? found[0];
  let text = '';
  try {
    if (first) text = readFileSync(join(real, first), 'utf8').slice(0, MAX_TEXT);
  } catch {
    throw new Refusal('CHIP could not read the notes in that folder. Check you can open them, then try again.');
  }
  if (touchesNda(`${real}\n${text}`)) throw new Refusal(NDA, 400, 'private');
  if (!isPrivate && privateHeading(text)) throw new Refusal('This looks like private work. Add the client as private to connect it.', 400, 'private');
  const purpose = text ? understand(text).purpose?.value ?? null : null;
  return { folder: real, connectedAt: new Date().toISOString(), notes: { found, purpose } };
}

/* ---------- writing ---------- */
function privateDir(dir) {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  chmodSync(dir, 0o700);
}
function save(root, { id, ...rec }) {
  privateDir(root);
  const dir = join(root, id);
  privateDir(dir);
  const next = join(dir, `client.${process.pid}.tmp`);
  try {
    writeFileSync(next, JSON.stringify(rec, null, 2) + '\n', { mode: 0o600 });
    chmodSync(next, 0o600);
    renameSync(next, join(dir, 'client.json'));
  } finally {
    rmSync(next, { force: true });
  }
}

/* ---------- what the app is told ---------- */
const BELLA = { id: BELLA_ID, name: 'BELLA', private: false, builtIn: true, folder: null, notes: null, measured: true, reason: null, fix: null };
const CONNECT = { action: 'connect-folder', label: 'Connect a folder' };

/** Why a client has nothing measured, and the fix when there is one. */
export function notMeasured(c) {
  if (!c.folder) return { reason: 'Nothing is measured for this client yet. Connect its folder.', fix: CONNECT };
  if (!existsSync(c.folder)) return { reason: 'The connected folder is not there any more. Connect it again.', fix: CONNECT };
  return { reason: 'The folder is connected. Nothing is measured until a design system is planned from its code.', fix: null };
}
const view = (c) => ({ id: c.id, name: c.name, private: c.private, builtIn: false, folder: c.folder ?? null, notes: c.notes ?? null, measured: false, ...notMeasured(c) });

export const listClients = () => [BELLA, ...readRegistry().clients.map(view)];
export function clientDetail(id) {
  if (id === BELLA_ID) return BELLA;
  const c = readClient(id);
  if (!c) throw new Refusal('No such client', 404);
  return view(c);
}
const own = (id, what) => {
  if (id === BELLA_ID) throw new Refusal(`BELLA is built in, so it can’t be ${what}. Its folders are set under Connectors.`);
  const c = readClient(id);
  if (!c) throw new Refusal('No such client', 404);
  return c;
};

/** { name, private?, folder? }: private unless told false. Nothing is written when anything is refused. */
export function addClient({ name, private: asked, folder } = {}) {
  const root = safeRoot();
  const others = readRegistry().clients;
  const rec = { id: `c-${randomBytes(6).toString('hex')}`, name: cleanName(name, others), private: asked !== false, addedAt: new Date().toISOString(), folder: null };
  const connected = folder == null || folder === '' ? {} : readClientFolder(folder, { isPrivate: rec.private, id: rec.id });
  save(root, { ...rec, ...connected });
  return clientDetail(rec.id);
}

export function connectClientFolder(id, folder) {
  const c = own(id, 'given another folder');
  if (typeof folder !== 'string' || !folder.trim()) throw new Refusal('Pick a folder first.');
  save(safeRoot(), { ...c, ...readClientFolder(folder.trim(), { isPrivate: c.private, id: c.id }) });
  return clientDetail(c.id);
}

/** CHIP's record only. The client's own folder is never touched. */
export function removeClient(id) {
  const c = own(id, 'removed');
  rmSync(join(safeRoot(), c.id), { recursive: true, force: true });
  return { removed: c.id };
}
