// Adding a client, connecting its folder and removing its record. Records are written only under CHIP_CLIENTS_DIR
// (lib/client-records.mjs reads them), folders 0700 and files 0600. A client's own folder is only ever read: the same
// limits as New > Project (lib/project-read.mjs: under the home folder, real path, notes by file name). A private
// client's notes may be headed private; text on the NDA term list is refused either way, and never named. Nothing here
// logs, and no error carries a name or a path.
import { randomBytes } from 'node:crypto';
import { chmodSync, closeSync, constants, existsSync, fstatSync, lstatSync, mkdirSync, openSync, readFileSync, readSync, readdirSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join, sep } from 'node:path';
import { BELLA_DIR, BELLA_JSON, ROOT } from './config.mjs';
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

/* A private client's name is kept out of everything BELLA does, so a name BELLA itself uses would stop ordinary work.
   Route words are CHIP's addresses, request words the keys and values its pages send; server/test/clients.test.mjs
   reads both from the source, so a new one can't be missed. */
const ROUTE_WORDS = 'under-construction accept answers app ask assets audit audit-reports audits avatars bar bella bella-baseline bella-doc bella-doc-discard bella-doc-job bella-gaps bella-history bella-spec board call cancel checks chip clients close cmd compare component-tests components confirm connectors contract contrast-pairs data decide deck dev doc docs drift emoji enable figma-baseline figma-key figma-lint figma-test figma-token fixes folder folders foundations gaps gate-ready github health history host ideas img keep key landed lanes map models needs needs-you not-again note notes notion-token obi-docs openrouter pages picture plan play playground present processes pr projects propose prs push read ready record recurring remove reopen repo report repos revert review review-img reviews run runs screens search sessions settings setup shot site source sources starts state step-facts step-file stories storybook stream system system-docs system-map team term test test-all tools undo update usage view visibility web work';
const REQUEST_WORDS = 'action again agent answer answers approved args auto auto-chose baselines batch before body branch brief cards check chose claude client cloud cmd component contract data deep default enabled fields figma file folder from gap git github head include-private includes kind label lane link local local-only markups match message model name next not-doing notion now note number numbers off ollama override page path paused provider purpose question record replace route run scope server session session-id shipped sources status story stream tags text title token tool type url value';
const key = (s) => String(s).normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
function partNames() {
  const names = [];
  try {
    names.push(...readdirSync(join(BELLA_DIR, 'src', 'components')));
  } catch {}
  try {
    names.push(...JSON.parse(readFileSync(BELLA_JSON, 'utf8')).components.map((c) => c.name));
  } catch {}
  return names;
}
/** True when the name is one CHIP or BELLA already uses, in the singular or the plural. */
export function usedByChip(name) {
  const n = key(name);
  const forms = (w) => [w, `${w}s`, `${w}es`];
  const words = [...`${ROUTE_WORDS} ${REQUEST_WORDS}`.split(' '), ...ROUTE_WORDS.split(/[\s-]+/), ...partNames()].map(key).filter(Boolean);
  return words.some((w) => forms(w).includes(n) || forms(n).includes(w));
}

function cleanName(name, others) {
  const n = typeof name === 'string' ? name.normalize('NFC').replace(/\s+/g, ' ').trim() : '';
  if ((n.match(/\p{L}/gu)?.length ?? 0) < 3 || n.length > 60 || /\p{Cc}/u.test(n)) {
    throw new Refusal('Give the client a name of up to 60 characters with at least three letters: a shorter one would block ordinary work in BELLA. Use the client’s full name.');
  }
  if (touchesNda(n)) throw new Refusal(NDA, 400, 'private');
  const taken = (s) => String(s ?? '').toLowerCase() === n.toLowerCase();
  if (taken(BELLA_ID) || projectList().some((p) => taken(p.id) || taken(p.name) || taken(p.short))) throw new Refusal('CHIP already uses that name. Pick another.', 409);
  if (others.some((c) => taken(c.name))) throw new Refusal('There is already a client with that name.', 409);
  if (usedByChip(n)) throw new Refusal('CHIP or BELLA already uses that word for a page, a part or a request, so a client called it would block ordinary work. Use a longer, more exact name, such as the client’s full name.', 409);
  return n;
}

/** A notes file's text, or null when it is not there, not a plain file, or leads out of the folder. The file is opened
 *  without following a link and checked as opened, so swapping it between the check and the read gets nothing. */
export function readNote(folder, name) {
  let fd;
  try {
    const file = realpathSync(join(folder, name));
    if (!file.startsWith(folder + sep)) return null;
    // NONBLOCK: a pipe in a notes file's place never holds the server
    fd = openSync(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    const opened = fstatSync(fd);
    const there = lstatSync(file);
    if (!opened.isFile() || realpathSync(file) !== file || there.ino !== opened.ino || there.dev !== opened.dev) return null;
    const buf = Buffer.alloc(Math.min(opened.size, MAX_TEXT));
    return buf.subarray(0, readSync(fd, buf, 0, buf.length, 0)).toString('utf8');
  } catch (e) {
    if (['ENOENT', 'ENOTDIR', 'ELOOP'].includes(e.code)) return null;
    throw new Refusal('CHIP could not read the notes in that folder. Check you can open them, then try again.');
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

/** The folder's real path and what its notes say, or a refusal. Keeps one notes file's purpose, writes nothing. */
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
  const notes = new Map(NOTES.map((n) => [n, readNote(real, n)]).filter(([, t]) => t !== null));
  const found = [...notes.keys()];
  const first = found.find((n) => n !== 'AGENTS.md') ?? found[0];
  const text = notes.get(first) ?? '';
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
