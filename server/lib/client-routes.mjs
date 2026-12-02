// Clients: BELLA, built in, and private ones whose records live outside CHIP's folder (lib/clients.mjs).
//
// HOW THE APP NAMES A CLIENT, one way only: ?client=<id> on the address of the request, any method, pictures, streams
// and the terminal socket included. No client, or ?client=bella, is BELLA and reads today's files. Never in a body or a
// header, and never a client's name in an address: the id is random.
//
//   GET    /clients                    { clients: [Client] }, BELLA first
//   GET    /clients/:id                Client
//   GET    /clients/folders?dir=       { dir, up, folders } for the folder picker (the home folder by default)
//   POST   /clients                    { name, private? = true, folder? } -> 201 Client
//   POST   /clients/:id/folder         { folder } -> Client
//   DELETE /clients/:id                { removed: id }: CHIP's record only, never the client's folder
//   Client { id, name, private, builtIn, folder, notes: { found, purpose } | null, measured, reason, fix }
//
// Every other route, for a client that is not BELLA, is answered here and never reaches BELLA's data:
//   unknown id                  404 { error }
//   GET                         200 { client: { id }, measured: false, state: 'not measured', reason, fix }
//   anything that changes       409 the same, plus { refused: true, why, error }: runs, Ask and commands included
import express from 'express';
import { existsSync } from 'node:fs';
import { onlyChip } from './origin.mjs';
import { listFolders } from './project-read.mjs';
import { Refusal, addClient, clientDetail, connectClientFolder, folderProblem, listClients, notMeasured, removeClient } from './clients.mjs';
import { BELLA_ID, namedClient, privateMatcher, privateRefusal, readClient, readRegistry } from './client-records.mjs';

const OWN = /^\/clients(\/|$)/i;
const reads = (req) => req.method === 'GET' || req.method === 'HEAD';
const quiet = (res) => res.set({ 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
const MODEL = /^\/(ask|runs|cmd)(\/|$)/i;

function refusal(path, client) {
  if (MODEL.test(path)) {
    return {
      why: client.private ? 'This client is private, so CHIP sends nothing about it to any model.' : 'CHIP can’t ask or start runs for a client yet.',
      fix: 'Switch to BELLA to ask or start a run.',
    };
  }
  return {
    why: client.private ? 'This client is private, and CHIP keeps nothing about it outside its own record.' : 'CHIP can’t do this for a client yet.',
    fix: 'Switch to BELLA to use this.',
  };
}

/** Mounted before every data route: a request naming a client other than BELLA ends here. The app's own page may carry
 *  the client in its address, so "/" is let through; it holds no data. */
export function clientGate({ origins }) {
  const guard = onlyChip(origins);
  return (req, res, next) => {
    const named = namedClient(req.originalUrl);
    if (named.bella || OWN.test(req.path) || req.method === 'OPTIONS') return next();
    if (reads(req) && (req.path === '/' || req.path === '/index.html')) return next();
    guard(req, res, () => {
      quiet(res);
      const client = named.id && readClient(named.id);
      if (!client) return res.status(404).json({ error: 'No such client' });
      const base = { client: { id: client.id }, measured: false, state: 'not measured', ...notMeasured(client) };
      if (reads(req)) return res.json(base);
      const said = refusal(req.path, client);
      res.status(409).json({ ...base, refused: true, ...said, error: `${said.why} ${said.fix}` });
    });
  };
}

/* ---------- BELLA's own routes never keep or send a private client ---------- */
const strings = (v, out = [], depth = 0) => {
  if (typeof v === 'string') out.push(v);
  else if (v && typeof v === 'object' && depth < 12) for (const [k, x] of Object.entries(v)) (out.push(k), strings(x, out, depth + 1));
  return out;
};
/** Why a BELLA request may not go on with what it carries (a refusal naming the cause and the fix), or null. */
export function keepOutReason(...carried) {
  const text = strings(carried).join('\n');
  if (!text) return null;
  try {
    const hit = privateMatcher()(text);
    return hit ? privateRefusal(hit) : null;
  } catch {
    return privateRefusal({ kind: 'unreadable' });
  }
}
/** Mounted after the body is read: a request for BELLA that carries a private client's name or folder, in its query or
 *  its body, goes no further; one that names a client in its body is told where the name belongs. The path itself is
 *  not read: it is CHIP's own route words, which a client's name could match. */
export function keepOut() {
  return (req, res, next) => {
    if (OWN.test(req.path)) return next();
    const body = req.body;
    if (body && typeof body === 'object' && body.client !== undefined && body.client !== BELLA_ID) {
      return quiet(res).status(400).json({ error: 'CHIP reads the client from the address (?client=), so nothing was done.' });
    }
    const why = keepOutReason([...new URLSearchParams(req.originalUrl.split('?')[1] ?? '').values()], body ?? null);
    if (!why) return next();
    quiet(res).status(409).json(why);
  };
}

/* ---------- the clients' own routes ---------- */
/** Reading refuses another website and a foreign Host (a name rebound to this Mac); changing also needs CHIP's own
 *  Origin. Mounted before the app-wide JSON reader, so the 10 KB limit here is the one that holds. Nothing is logged but
 *  an error's code: its message may hold a name or a path. */
export function clientRoutes({ origins }) {
  const r = express.Router();
  r.use('/clients', onlyChip(origins), (req, res, next) => {
    quiet(res);
    if (!reads(req) && req.method !== 'OPTIONS' && !origins.has(req.get('origin'))) return res.status(403).json({ error: 'origin not allowed' });
    next();
  });
  const route = (fn, status = 200) => (req, res) => {
    try {
      res.status(status).json(fn(req));
    } catch (e) {
      if (e instanceof Refusal) return res.status(e.status).json({ error: e.message, ...(e.refused ? { refused: e.refused } : {}) });
      console.error(`[CHIP clients] ${e.code ?? e.name}`);
      res.status(500).json({ error: 'CHIP could not read or save the client records on this Mac. Check ~/.chip can be opened, then try again.' });
    }
  };
  const id = (req) => String(req.params.id);
  r.get('/clients', route(() => {
    const { damaged } = readRegistry();
    return { clients: listClients(), ...(damaged ? { problem: `${damaged} client record${damaged > 1 ? 's' : ''} can’t be read. Remove it from the clients folder and add the client again.` } : {}) };
  }));
  r.get('/clients/folders', route((req) => {
    const dir = typeof req.query.dir === 'string' ? req.query.dir : '';
    try {
      return listFolders(dir);
    } catch (e) {
      throw folderProblem(e);
    }
  }));
  r.get('/clients/:id', route((req) => clientDetail(id(req))));
  r.post('/clients', express.json({ limit: '10kb' }), route((req) => addClient(req.body ?? {}), 201));
  r.post('/clients/:id/folder', express.json({ limit: '10kb' }), route((req) => connectClientFolder(id(req), req.body?.folder)));
  r.delete('/clients/:id', route((req) => removeClient(id(req))));
  // nothing under /clients falls through to another route
  r.use('/clients', (_req, res) => res.status(404).json({ error: 'No such route' }));
  // a body too big or not JSON: said plainly, never echoed or logged
  r.use('/clients', (err, _req, res, _next) => {
    const big = err.status === 413;
    quiet(res).status(big ? 413 : 400).json({ error: big ? 'That is too much to send for a client. Send a name and a folder only.' : 'CHIP could not read that request.' });
  });
  return r;
}
