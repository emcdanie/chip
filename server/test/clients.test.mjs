// Private clients: records outside CHIP's folder and readable only by her, folder limits and the NDA refusal, every
// other route failing closed for a client that is not BELLA, other websites and rebound host names refused, BELLA's
// routes never keeping a private client's name, and the commit guard. All in a throwaway home (client-fixture.mjs).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer, request } from 'node:http';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocket } from 'ws';
import { fixture } from './client-fixture.mjs';

const { tmp, bella, put, env } = fixture('chip-clients-');
Object.assign(process.env, env);
const home = env.CHIP_HOME;
const root = env.CHIP_CLIENTS_DIR;
const FOLDER = join(home, 'Work', 'sample-folder');
put('home/Work/sample-folder/CLAUDE.md', '# Private notes (confidential)\n\n## What it is\nA made-up booking tool.\n');
put('home/Work/nda-folder/CLAUDE.md', '# Notes\n\nWritten for acmesecret.\n');
put('home/Work/open-folder/README.md', '# Open\n\nA public thing.\n');
put('home/Work/secret-heading/README.md', '# Client work (NDA)\n\nbody\n');
put('outside/CLAUDE.md', '# Outside\n');
symlinkSync(join(tmp, 'outside'), join(home, 'Work', 'way-out'));
symlinkSync(FOLDER, join(home, 'Work', 'way-in'));
mkdirSync(join(home, 'Work', 'linked-notes'));
symlinkSync(join(tmp, 'outside', 'CLAUDE.md'), join(home, 'Work', 'linked-notes', 'CLAUDE.md'));

const { clientGate, clientRoutes, keepOut, keepOutReason } = await import('../lib/client-routes.mjs');
const { addClient, removeClient } = await import('../lib/clients.mjs');
const { namedClient, readRegistry } = await import('../lib/client-records.mjs');
const { newRoutes } = await import('../lib/new-routes.mjs');
const { reviewRoutes } = await import('../lib/review-serve.mjs');
const { appOrigins, onlyChip } = await import('../lib/origin.mjs');
const { ROOT } = await import('../lib/config.mjs');

// mounted in server.js's order, with one stand-in for every BELLA route
const app = express();
const server = app.listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const port = server.address().port;
const origins = appOrigins(port);
const own = `http://localhost:${port}`;
let reached = 0;
const review = reviewRoutes({ origins, port, progress: env.CHIP_PROGRESS_DIR, refuse: keepOutReason });
app.use(review.site);
app.use(onlyChip(origins));
app.use(clientGate({ origins }));
app.use(review.own);
app.use(clientRoutes({ origins }));
app.use(express.json());
app.use(keepOut());
app.use(newRoutes({ origins, ids: () => ['chip', 'site', 'bella'] }));
app.use((_req, res) => (reached++, res.json({ bella: 'BELLA data' })));
after(() => (server.close(), rmSync(tmp, { recursive: true, force: true })));

const go = async (method, path, body, { origin = own, host } = {}) => {
  // node:http, because fetch will not send a Host of the test's choosing; agent: false, so a kept-alive socket the server closed while a long synchronous step ran is never reused (ECONNRESET)
  const text = body === undefined ? null : JSON.stringify(body);
  return new Promise((done, fail) => {
    const req = request({ host: '127.0.0.1', port, path, method, agent: false, headers: { ...(text ? { 'content-type': 'application/json', 'content-length': Buffer.byteLength(text) } : {}), ...(origin ? { origin } : {}), ...(host ? { host } : {}) } }, (res) => {
      let out = '';
      res.on('data', (c) => (out += c));
      res.on('end', () => {
        let json = null;
        try {
          json = JSON.parse(out);
        } catch {}
        done({ status: res.statusCode, text: out, json, headers: res.headers });
      });
    });
    req.on('error', fail);
    req.end(text ?? undefined);
  });
};
const mode = (p) => statSync(p).mode & 0o777;
let id;

test('BELLA is the first client, built in, and needs no record', async () => {
  const r = await go('GET', '/clients');
  assert.equal(r.status, 200);
  assert.deepEqual(r.json.clients.map((c) => c.id), ['bella']);
  assert.equal(r.json.clients[0].builtIn, true);
  assert.equal(r.json.clients[0].measured, true);
  assert.equal(existsSync(root), false, 'reading writes nothing');
  assert.equal((await go('GET', '/clients/bella')).json.name, 'BELLA');
  assert.equal((await go('DELETE', '/clients/bella')).status, 400);
  assert.equal((await go('POST', '/clients/bella/folder', { folder: FOLDER })).status, 400);
});

test('a client is private unless told otherwise, and its record is readable by her alone, outside CHIP', async () => {
  const r = await go('POST', '/clients', { name: '  Sample   client ' });
  assert.equal(r.status, 201);
  id = r.json.id;
  assert.match(id, /^c-[0-9a-f]{12}$/);
  assert.doesNotMatch(id, /sample/i, 'the id says nothing about the client');
  assert.equal(r.json.name, 'Sample client');
  assert.equal(r.json.private, true);
  assert.equal(r.json.measured, false);
  assert.match(r.json.reason, /Nothing is measured.*Connect its folder/);
  assert.equal(r.json.fix.action, 'connect-folder');
  assert.equal(mode(root), 0o700);
  assert.equal(mode(join(root, id)), 0o700);
  assert.equal(mode(join(root, id, 'client.json')), 0o600);
  assert.deepEqual(readdirSync(join(root, id)), ['client.json'], 'no half-written file is left');
  assert.ok(!root.startsWith(ROOT));
  for (const bad of [{}, { name: 'x' }, { name: '--' }, { name: 'UI' }, { name: 'a1b2' }, { name: 'a'.repeat(61) }, { name: 7 }, { name: 'BELLA' }, { name: 'chip' }, { name: 'sample CLIENT' }]) {
    assert.ok([400, 409].includes((await go('POST', '/clients', bad)).status), JSON.stringify(bad));
  }
  assert.equal((await go('POST', '/clients', { name: 'Second client', private: 'false' })).json.private, true, 'only a plain false makes a client public');
  removeClient(readRegistry().clients.find((c) => c.name === 'Second client').id);
});

test('a name that would lock BELLA out is refused, saying why and what to do', async () => {
  const { usedByChip } = await import('../lib/clients.mjs');
  for (const name of ['UI', 'AI', '3M', 'b2b']) assert.match((await go('POST', '/clients', { name })).json.error, /at least three letters.*full name/, name);
  for (const name of ['Work', 'health', 'Runs', 'Ask', 'brief', 'Message', 'Session ID', 'Next', 'Sources', 'Question', 'Button', 'Buttons', 'StatusDot', 'status dot', 'Tag', 'data']) {
    const r = await go('POST', '/clients', { name });
    assert.equal(r.status, 409, `${name}: ${r.text}`);
    assert.match(r.json.error, /already uses that word.*longer, more exact name/, name);
  }
  // every route word and request key in the server's own source is one of them, so a new one can't be missed
  const files = ['server.js', ...readdirSync(join(ROOT, 'server/lib')).map((f) => `lib/${f}`)];
  const words = new Set();
  for (const f of files) {
    const src = readFileSync(join(ROOT, 'server', f), 'utf8');
    for (const [, , , path] of src.matchAll(/\b(app|r|router|site|own)\.(get|post|put|patch|delete|use|all)\(\s*['"`](\/[^'"`]*)['"`]/g)) for (const w of path.split('/')) if (w && !/[:$.]/.test(w)) words.add(w);
    for (const [, w] of src.matchAll(/req\.body\??\.(\w+)/g)) words.add(w);
    for (const [, list] of src.matchAll(/const \{([^}]*)\} = req\.body/g)) for (const w of list.split(',')) words.add(w.split(/[:=]/)[0].trim());
  }
  assert.ok(words.size > 60, `${words.size} words found`);
  // shorter ones are refused by the three-letter rule; toString is a method, not a key
  assert.deepEqual([...words].filter((w) => w.length >= 3 && w !== 'toString' && !usedByChip(w)), []);
  for (const name of ['Sample client', 'Harbour Ferries', 'Acme Works']) assert.equal(usedByChip(name), false, name);
  assert.equal(readRegistry().clients.length, 1, 'nothing was added');
});

test('the 10 KB limit on a client holds, and a body that is not JSON is neither echoed nor logged', async () => {
  const big = await go('POST', '/clients', { name: 'Big client', filler: 'x'.repeat(11_000) });
  assert.equal(big.status, 413);
  assert.match(big.json.error, /too much to send/);
  assert.equal((await go('POST', `/clients/${id}/folder`, { folder: 'x'.repeat(11_000) })).status, 413);
  assert.equal(readRegistry().clients.length, 1);
  const server = readFileSync(join(ROOT, 'server/server.js'), 'utf8');
  assert.ok(server.indexOf('app.use(clientRoutes(') > 0 && server.indexOf('app.use(clientRoutes(') < server.indexOf('app.use(express.json())'), 'the real server reads a client’s body with that limit, before the app-wide reader');
});

test('a notes file is read only as the file it was checked as: no link out, and a pipe never holds the server', async () => {
  const { readNote } = await import('../lib/clients.mjs');
  const dir = join(home, 'Work', 'notes-kinds');
  mkdirSync(join(dir, 'docs'), { recursive: true });
  writeFileSync(join(dir, 'docs', 'inside.md'), 'inside the folder');
  symlinkSync(join(dir, 'docs', 'inside.md'), join(dir, 'README.md'));
  symlinkSync(join(tmp, 'outside', 'CLAUDE.md'), join(dir, 'AGENTS.md'));
  execFileSync('mkfifo', [join(dir, 'CLAUDE.md')]);
  assert.equal(readNote(dir, 'README.md'), 'inside the folder');
  assert.equal(readNote(dir, 'AGENTS.md'), null);
  assert.equal(readNote(dir, 'CLAUDE.md'), null);
  assert.equal(readNote(dir, 'MISSING.md'), null);
  writeFileSync(join(dir, 'long.md'), 'a'.repeat(300_000));
  assert.equal(readNote(dir, 'long.md').length, 200_000);
});

test('connecting a folder reads its notes, private heading included, and changes nothing in it', async () => {
  chmodSync(root, 0o755); // a loosened folder is closed again on the next write
  const before = readFileSync(join(FOLDER, 'CLAUDE.md'), 'utf8');
  const r = await go('POST', `/clients/${id}/folder`, { folder: '~/Work/sample-folder' });
  assert.equal(r.status, 200);
  assert.equal(r.json.folder, FOLDER);
  assert.deepEqual(r.json.notes.found, ['CLAUDE.md']);
  assert.match(r.json.notes.purpose, /made-up booking tool/);
  assert.equal(r.json.measured, false);
  assert.equal(r.json.fix, null);
  assert.match(r.json.reason, /folder is connected/);
  assert.equal(mode(root), 0o700);
  assert.equal(readFileSync(join(FOLDER, 'CLAUDE.md'), 'utf8'), before);
  assert.deepEqual(readdirSync(FOLDER), ['CLAUDE.md']);
});

test('folders keep New > Project’s limits and stay clear of CHIP, BELLA, the records and each other', async () => {
  const other = (await go('POST', '/clients', { name: 'Other client' })).json.id;
  const bad = ['/etc', tmp, home, '~', join(home, '..'), join(home, 'Work', 'way-out'), join(home, 'Work', 'nope'), join(home, 'Work', 'sample-folder', 'CLAUDE.md'), ROOT, bella, root, join(home, '.chip'), FOLDER, join(home, 'Work'), join(home, 'Work', 'way-in'), 'relative/path', '/etc\0x', '', 4];
  for (const folder of bad) {
    const r = await go('POST', `/clients/${other}/folder`, { folder });
    assert.ok([400, 409].includes(r.status), `${folder} is refused (${r.status})`);
    assert.ok(r.json.error);
  }
  assert.equal((await go('GET', `/clients/${other}`)).json.folder, null);
  const linked = await go('POST', `/clients/${other}/folder`, { folder: join(home, 'Work', 'linked-notes') });
  assert.equal(linked.status, 200);
  assert.deepEqual(linked.json.notes.found, [], 'notes that link out of the folder are not read');
  const list = await go('GET', '/clients/folders?dir=~/Work');
  assert.equal(list.status, 200);
  assert.ok(list.json.folders.includes('open-folder'));
  const away = await go('GET', '/clients/folders?dir=/etc');
  assert.equal(away.status, 400);
  assert.match(away.json.error, /home folder/);
  // a folder CHIP already reads for a project or a setting is not a client's, nor is one that holds it
  assert.equal((await go('POST', '/projects', { fields: { name: 'Open project', repo: join(home, 'Work', 'open-folder') } })).status, 201);
  process.env.CHIP_PLAY_SITE_DIR = join(home, 'Work', 'site-folder', 'inner');
  mkdirSync(process.env.CHIP_PLAY_SITE_DIR, { recursive: true });
  for (const folder of ['open-folder', 'site-folder', 'site-folder/inner']) {
    const r = await go('POST', `/clients/${other}/folder`, { folder: join(home, 'Work', folder) });
    assert.match(r.json.error, /CHIP already reads that folder/, folder);
  }
  delete process.env.CHIP_PLAY_SITE_DIR;
  assert.equal((await go('DELETE', '/projects/open-project')).status, 200);
  rmSync(join(env.CHIP_PROJECTS_DIR, 'projects.json'));
  assert.equal((await go('DELETE', `/clients/${other}`)).status, 200);
});

test('a word on the NDA list is refused, never named, and nothing is written', async () => {
  const had = readdirSync(root).length;
  for (const body of [{ name: 'Acmesecret' }, { name: 'Third client', folder: join(home, 'Work', 'nda-folder') }]) {
    const r = await go('POST', '/clients', body);
    assert.equal(r.status, 400);
    assert.equal(r.json.refused, 'private');
    assert.doesNotMatch(r.json.error, /acmesecret/i);
  }
  const open = await go('POST', '/clients', { name: 'Third client', private: false, folder: join(home, 'Work', 'secret-heading') });
  assert.equal(open.json.refused, 'private', 'a client that is not private keeps New > Project’s refusal');
  assert.equal(readdirSync(root).length, had);
});

test('records are never kept inside CHIP’s or BELLA’s folder', () => {
  const was = process.env.CHIP_CLIENTS_DIR;
  for (const dir of [join(ROOT, 'data', 'clients'), join(bella, 'clients')]) {
    process.env.CHIP_CLIENTS_DIR = dir;
    assert.throws(() => addClient({ name: 'Sample client' }), /own folder/);
    assert.equal(existsSync(dir), false);
  }
  process.env.CHIP_CLIENTS_DIR = was;
});

test('every client route refuses another website, and every change needs CHIP’s own Origin', async () => {
  const routes = [['GET', '/clients'], ['GET', `/clients/${id}`], ['GET', '/clients/folders'], ['POST', '/clients', { name: 'Evil client' }], ['POST', `/clients/${id}/folder`, { folder: join(home, 'Work', 'open-folder') }], ['DELETE', `/clients/${id}`]];
  const had = JSON.stringify(readRegistry());
  for (const [m, p, b] of routes) {
    for (const origin of ['https://evil.example', 'null', `http://review.localhost:${port}`]) assert.equal((await go(m, p, b, { origin })).status, 403, `${m} ${p} from ${origin}`);
    if (m !== 'GET') assert.equal((await go(m, p, b, { origin: null })).status, 403, `${m} ${p} with no Origin`);
  }
  assert.equal(JSON.stringify(readRegistry()), had);
});

test('a name rebound to this Mac (a foreign Host) gets no client data and changes nothing', async () => {
  // the router and the gate each on their own, so neither leans on the guard server.js mounts first
  const bare = express();
  const s = bare.listen(0, '127.0.0.1');
  await new Promise((r) => s.once('listening', r));
  const p = s.address().port;
  bare.use(clientGate({ origins: appOrigins(p) }));
  bare.use(clientRoutes({ origins: appOrigins(p) }));
  const status = (method, path) => new Promise((done, fail) => {
    const req = request({ host: '127.0.0.1', port: p, path, method, headers: { host: 'evil.example', origin: `http://localhost:${p}` } }, (r) => (r.resume(), done(r.statusCode)));
    req.on('error', fail);
    req.end();
  });
  for (const [m, path] of [['GET', '/clients'], ['GET', `/clients/${id}`], ['GET', '/clients/folders'], ['POST', '/clients'], ['POST', `/clients/${id}/folder`], ['DELETE', `/clients/${id}`], ['GET', `/drift?client=${id}`], ['GET', `/data/bella.json?client=${id}`], ['POST', `/ask?client=${id}`], ['GET', '/drift?client=c-000000000000']]) {
    assert.equal(await status(m, path), 403, `${m} ${path}`);
  }
  s.close();
  assert.equal(readRegistry().clients.length, 1);
});

test('a client other than BELLA never reaches BELLA’s routes: not measured, with the reason', async () => {
  reached = 0;
  for (const path of ['/drift', '/data/bella.json', '/needs', '/history?q=x', '/work/board', '/runs', '/usage', '/screens/progress/answers.json', '/anything/new']) {
    const r = await go('GET', `${path}${path.includes('?') ? '&' : '?'}client=${id}`);
    assert.equal(r.status, 200, path);
    assert.deepEqual(Object.keys(r.json).sort(), ['client', 'fix', 'measured', 'reason', 'state'], path);
    assert.deepEqual(r.json.client, { id });
    assert.equal(r.json.measured, false);
    assert.equal(r.json.state, 'not measured');
    assert.ok(r.json.reason.length > 20);
    assert.equal(r.headers['cache-control'], 'no-store');
  }
  for (const [m, path] of [['POST', '/notes'], ['PUT', '/visibility'], ['DELETE', '/projects/x'], ['POST', '/answers'], ['PATCH', '/anything']]) {
    const r = await go(m, `${path}?client=${id}`, { text: 'x' });
    assert.equal(r.status, 409, `${m} ${path}`);
    assert.equal(r.json.refused, true);
    assert.ok(r.json.why && r.json.fix && r.json.error);
  }
  // the review address serves BELLA's pages only: asked for a client, it is refused like any other website
  const away = await go('GET', `/screens/progress/answers.json?client=${id}`, undefined, { host: `review.localhost:${port}`, origin: null });
  assert.equal(away.status, 403);
  assert.equal(reached, 0);
});

test('runs and Ask refuse for a private client, saying why and what to do', async () => {
  reached = 0;
  for (const path of ['/ask', '/runs', '/runs/abc/keep', '/runs/gate-ready', '/cmd', '/ASK']) {
    const r = await go('POST', `${path}?client=${id}`, { message: 'hello', approved: true });
    assert.equal(r.status, 409, path);
    assert.match(r.json.why, /private.*nothing about it to any model/);
    assert.match(r.json.fix, /Switch to BELLA/);
  }
  const open = (await go('POST', '/clients', { name: 'Open client', private: false })).json.id;
  assert.match((await go('POST', `/ask?client=${open}`, {})).json.why, /can’t ask or start runs for a client yet/);
  await go('DELETE', `/clients/${open}`);
  assert.equal(reached, 0, 'no model route was reached');
});

test('an unknown client is 404, and nothing written as a client is ever taken to mean BELLA', async () => {
  reached = 0;
  for (const q of ['client=c-000000000000', 'client=nope', 'client=', 'client=BELLA', 'Client=' + id, 'client[]=' + id, 'client[id]=bella', 'client=bella&client=' + id, `client=${id}&client=bella`, 'client=../..', '%63lient=nope', `a=1&client=%2E%2E`]) {
    for (const m of ['GET', 'POST']) assert.equal((await go(m, `/drift?${q}`)).status, 404, `${m} ?${q}`);
  }
  assert.equal(reached, 0);
  assert.equal((await go('GET', `/clients/c-000000000000`)).status, 404);
  assert.equal((await go('DELETE', `/clients/..%2F..`)).status, 404);
  assert.equal((await go('GET', `/clients/${id}/anything`)).status, 404, 'nothing under /clients falls through');
  assert.equal(reached, 0);
  assert.deepEqual(namedClient('/drift'), { bella: true });
  assert.deepEqual(namedClient('/drift?client=bella&fresh=1'), { bella: true });
});

test('BELLA is served as before: no client, or client=bella, and the app’s own page whatever it names', async () => {
  reached = 0;
  assert.equal((await go('GET', '/drift')).json.bella, 'BELLA data');
  assert.equal((await go('GET', '/drift?client=bella')).json.bella, 'BELLA data');
  assert.equal((await go('POST', '/notes?client=bella', { component: 'Tag', text: 'a note', client: 'bella' })).status, 200);
  assert.equal((await go('GET', `/?client=${id}`)).status, 200);
  assert.equal(reached, 4);
});

test('BELLA’s routes never keep or send a private client’s name or folder, however it is written', async () => {
  reached = 0;
  for (const text of ['Notes on Sample client', 'branch chip/sample-client-fix', 'SampleClient', 'SAMPLE  CLIENT!', `see ${FOLDER}/src`, 'see ~/Work/sample-folder', 'Work/sample-folder']) {
    const r = await go('POST', '/ask', { message: text });
    assert.equal(r.status, 409, text);
    assert.doesNotMatch(r.json.error, /sample/i, 'the refusal does not repeat it');
  }
  assert.equal((await go('POST', '/runs', { brief: { deep: [{ in: 'Sample client' }] } })).status, 409);
  assert.equal((await go('POST', '/work/ideas', { 'Sample client': 1 })).status, 409);
  assert.equal((await go('GET', '/search?q=sample%20client')).status, 409);
  assert.equal((await go('POST', '/ask', { message: 'hi', client: id })).status, 400, 'a client named in the body is refused, not taken for BELLA');
  const answers = await go('POST', '/answers', { card: { title: 'A card', answers: [{ note: 'for Sample client' }] } });
  assert.equal(answers.status, 409);
  assert.equal(existsSync(join(env.CHIP_PROGRESS_DIR, 'answers.json')), false);
  assert.equal(reached, 0);
  assert.equal((await go('POST', '/ask', { message: 'a sample of clients' })).status, 200, 'ordinary words pass');
  assert.equal((await go('POST', '/ask', { message: 'How is the UI doing?' })).status, 200);
});

// the same name, written the ways a search for the exact words would miss
const DISGUISED = [
  'the Sample clients are happy', 'Sample client’s plan', 'sample.client', 'sample/client', 'Sample... client', 'sample — client', 'Sample%20client', 'sample%2520client', 'S%61mple%20cli%65nt',
  'Sam\u200Bple cli\u00ADent', 'Sample\u2060 client\uFEFF', 'Ｓａｍｐｌｅ　ｃｌｉｅｎｔ', 'Sámple cliént', 'SAMPLE_CLIENTS', 'Sample\\ client',
];
const DISGUISED_FOLDER = [() => encodeURIComponent(FOLDER), () => '~%2FWork%2Fsample-folder', () => 'Work／sample-folder', () => '~/Work/sam\u200Bple-folder'];
const ORDINARY = ['a sample of clients', 'resample client', 'sample clientele', 'samples for the client', 'a client sample'];

test('plurals, dots, slashes, percent-encoding, unseen and full-width characters are still the name', async () => {
  const { privateMatcher } = await import('../lib/client-records.mjs');
  const match = privateMatcher();
  for (const text of DISGUISED) assert.equal(match(text)?.kind, 'name', JSON.stringify(text));
  for (const path of DISGUISED_FOLDER) assert.equal(match(path())?.kind, 'folder', path());
  for (const text of ORDINARY) assert.equal(match(text), null, text);
  const company = privateMatcher([{ id: 'c-000000000001', name: 'Harbour Company', private: true }]);
  for (const text of ['the Harbour Companies', 'harbour-company', 'HarbourCompanys']) assert.ok(company(text), text);
  reached = 0;
  for (const message of DISGUISED) assert.equal((await go('POST', '/ask', { message })).status, 409, JSON.stringify(message));
  assert.equal((await go('GET', '/search?q=sample%2520client')).status, 409);
  assert.equal(reached, 0);
});

test('a BELLA refusal caused by a client says so, and how to fix it, without repeating it', async () => {
  const named = (await go('POST', '/ask', { message: 'about Sample client' })).json;
  assert.equal(named.cause, 'private-client-name');
  assert.deepEqual(named.client, { id });
  assert.match(named.error, /private client’s name.*Take the name out.*add it again under a longer, more exact name/);
  const path = (await go('POST', '/runs', { brief: `look in ${FOLDER}` })).json;
  assert.equal(path.cause, 'private-client-folder');
  assert.match(path.error, /private client’s folder path.*Take the path out/);
  const answers = (await go('POST', '/answers', { card: { title: 'x', answers: [{ a: 'Sample client' }] } })).json;
  assert.equal(answers.cause, 'private-client-name');
  for (const r of [named, path, answers]) assert.doesNotMatch(JSON.stringify(r), /sample/i);
});

test('New > Project and the folder settings never take a private client’s folder, by any path', async () => {
  for (const path of [FOLDER, join(home, 'Work', 'way-in')]) {
    for (const [p, b] of [['/projects/read', { folder: path }], ['/projects', { fields: { name: 'Elsewhere', repo: path } }], ['/setup/folders', { id: 'theme', path }]]) {
      const r = await go('POST', p, b);
      assert.ok([400, 409].includes(r.status), `${p} ${path}: ${r.status}`);
    }
  }
  // through the link the words differ, so it is the folder check that refuses
  const viaLink = await go('POST', '/projects', { fields: { name: 'Elsewhere', repo: join(home, 'Work', 'way-in') } });
  assert.match(viaLink.json.error, /private client/);
  assert.equal(existsSync(join(env.CHIP_PROJECTS_DIR, 'projects.json')), false);
  assert.equal(existsSync(env.CHIP_CONFIG_FILE), false);
  assert.equal((await go('POST', '/projects/read', { folder: join(home, 'Work', 'secret-heading') })).json.refused, 'private', 'New > Project keeps its own refusal');
});

test('no shell and no Playground page opens for another client', async () => {
  process.env.CHIP_PLAY_PORT = '0';
  const { attachTerminal } = await import('../lib/term.mjs');
  const s = createServer();
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  const p = s.address().port;
  attachTerminal(s, { port: p, origins: appOrigins(p) });
  const upgrade = (q) => new Promise((done) => {
    const ws = new WebSocket(`ws://127.0.0.1:${p}/term?repo=chip&${q}`, { origin: `http://127.0.0.1:${p}` });
    ws.on('unexpected-response', (_req, res) => (done(res.statusCode), ws.terminate()));
    ws.on('open', () => (done('open'), ws.terminate()));
    ws.on('error', () => {});
  });
  assert.equal(await upgrade(`client=${id}`), 403);
  assert.equal(await upgrade('client=c-000000000000'), 404);
  s.close();
  const { startPlayProxy } = await import('../lib/play.mjs');
  const proxy = startPlayProxy([...origins]);
  await new Promise((r) => proxy.once('listening', r));
  const r = await fetch(`http://127.0.0.1:${proxy.address().port}/?client=${id}`);
  assert.equal(r.status, 404);
  proxy.close();
});

test('the commit guard stops a private client’s name or folder, and never prints it', () => {
  const repo = join(tmp, 'repo');
  mkdirSync(repo);
  const clean = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));
  const git = (...a) => execFileSync('git', ['-C', repo, ...a], { stdio: 'ignore', env: clean });
  git('init', '-q');
  git('config', 'user.email', 'test@example.invalid');
  git('config', 'user.name', 'test');
  const script = fileURLToPath(new URL('../../scripts/private-client-guard.mjs', import.meta.url));
  const guard = (args = [], more = {}) => {
    const r = spawnSync(process.execPath, [script, ...args], { cwd: repo, encoding: 'utf8', env: { ...clean, ...more } });
    return { code: r.status, said: r.stdout + r.stderr };
  };
  const staged = (file, text) => {
    mkdirSync(join(repo, file, '..'), { recursive: true });
    writeFileSync(join(repo, file), text);
    git('add', '-A');
  };
  const quiet = (r) => assert.doesNotMatch(r.said, /sample[\s_-]*client|sample-folder/i);
  staged('notes.md', 'nothing to see\n');
  assert.equal(guard().code, 0);
  for (const text of ['made for Sample Client\n', 'path: ~/Work/sample-folder\n', `${FOLDER}\n`, 'binary\0sample client\0\n', ...DISGUISED.map((t) => `${t}\n`), ...DISGUISED_FOLDER.map((f) => `${f()}\n`)]) {
    staged('notes.md', text);
    const r = guard();
    assert.equal(r.code, 1, JSON.stringify(text));
    assert.match(r.said, /notes\.md/);
    quiet(r);
  }
  git('reset', '-q');
  rmSync(join(repo, 'notes.md'));
  staged('sample-client/plan.md', 'plain\n');
  const path = guard();
  assert.equal(path.code, 1);
  assert.match(path.said, /its path/);
  quiet(path);
  git('rm', '-qrf', '--cached', '.');
  rmSync(join(repo, 'sample-client'), { recursive: true });
  // a line that takes the name out is not blocked
  writeFileSync(join(repo, 'old.md'), 'Sample client\nkept\n');
  git('add', '-A');
  git('commit', '-qm', 'start', '--no-verify');
  staged('old.md', 'kept\n');
  assert.equal(guard().code, 0);
  const message = put('message', 'Fix for Sample client\n# Sample client in a comment\n');
  const said = guard([message]);
  assert.equal(said.code, 1);
  quiet(said);
  assert.equal(guard([put('message', 'A plain message\n# Sample client in a comment\n')]).code, 0);
  // the installer: added to the hooks already there, nothing of theirs lost, and the same when run again
  const hooked = join(tmp, 'hooked');
  mkdirSync(hooked);
  const at = (...a) => spawnSync('git', ['-C', hooked, ...a], { encoding: 'utf8', env: clean });
  at('init', '-q');
  at('config', 'user.email', 'test@example.invalid');
  at('config', 'user.name', 'test');
  const installer = fileURLToPath(new URL('../../scripts/install-private-client-guard.mjs', import.meta.url));
  const install = () => spawnSync(process.execPath, [installer], { cwd: hooked, encoding: 'utf8', env: clean });
  const hook = (n) => join(hooked, '.git', 'hooks', n);
  const theirs = '#!/bin/sh\nset -e\necho ran >> ran.log\nexit 0\n';
  writeFileSync(hook('pre-commit'), theirs, { mode: 0o755 });
  const first = install();
  assert.equal(first.status, 0, first.stderr);
  assert.match(first.stdout, /pre-commit: added to[\s\S]*commit-msg: made/);
  const once = [readFileSync(hook('pre-commit'), 'utf8'), readFileSync(hook('commit-msg'), 'utf8')];
  assert.match(install().stdout, /pre-commit: already there[\s\S]*commit-msg: already there/);
  assert.deepEqual([readFileSync(hook('pre-commit'), 'utf8'), readFileSync(hook('commit-msg'), 'utf8')], once);
  assert.ok(once[0].startsWith('#!/bin/sh\n# >>> private-client-guard'), 'it runs before a hook’s own exit');
  assert.ok(once[0].endsWith(theirs.slice('#!/bin/sh\n'.length)), 'their lines are untouched');
  assert.ok(statSync(hook('commit-msg')).mode & 0o111);
  const commit = (file, text, message) => {
    writeFileSync(join(hooked, file), text);
    at('add', file);
    return at('commit', '-qm', message);
  };
  assert.equal(commit('a.md', 'plain\n', 'A plain message').status, 0);
  assert.equal(readFileSync(join(hooked, 'ran.log'), 'utf8'), 'ran\n', 'their hook still ran');
  const inFile = commit('b.md', 'for Sample client\n', 'A plain message');
  assert.notEqual(inFile.status, 0);
  assert.match(inFile.stderr, /private-client-guard: blocked/);
  quiet({ said: inFile.stderr });
  at('rm', '-qf', 'b.md');
  const inMessage = commit('c.md', 'plain\n', 'Fix for Sample clients');
  assert.notEqual(inMessage.status, 0);
  assert.match(inMessage.stderr, /the commit message/);
  assert.equal(at('log', '--oneline').stdout.trim().split('\n').length, 1);
  // a hook it can't safely add to: nothing is changed
  for (const [text, mode, why] of [['#!/usr/bin/env node\n', 0o755, /not a shell script/], ['#!/bin/sh\necho off\n', 0o644, /turned off/]]) {
    rmSync(hook('commit-msg'));
    rmSync(hook('pre-commit'));
    writeFileSync(hook('commit-msg'), text, { mode });
    const r = install();
    assert.equal(r.status, 1);
    assert.match(r.stderr, why);
    assert.equal(readFileSync(hook('commit-msg'), 'utf8'), text);
    assert.equal(existsSync(hook('pre-commit')), false);
    writeFileSync(hook('pre-commit'), '#!/bin/sh\n', { mode: 0o755 });
  }
  assert.match(JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).scripts['guard:install'], /install-private-client-guard/);
  assert.match(readFileSync(join(ROOT, 'server/SETUP.md'), 'utf8'), /npm run guard:install/);

  // no records: clean. A damaged record: it will not say clean.
  assert.equal(guard([], { CHIP_CLIENTS_DIR: join(tmp, 'none') }).code, 0);
  put('damaged/c-0123456789ab/client.json', '{ not json');
  assert.equal(guard([], { CHIP_CLIENTS_DIR: join(tmp, 'damaged') }).code, 2);
});

test('removing a client removes CHIP’s record only, never its folder', async () => {
  const r = await go('DELETE', `/clients/${id}`);
  assert.deepEqual(r.json, { removed: id });
  assert.equal(existsSync(join(root, id)), false);
  assert.ok(existsSync(join(FOLDER, 'CLAUDE.md')));
  assert.equal((await go('GET', `/drift?client=${id}`)).status, 404);
  assert.equal((await go('DELETE', `/clients/${id}`)).status, 404);
  assert.equal((await go('POST', '/ask', { message: 'Sample client' })).status, 200, 'once removed, CHIP no longer knows the name');
});
