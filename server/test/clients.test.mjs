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
app.use(express.json());
app.use(clientRoutes({ origins }));
app.use(keepOut());
app.use(newRoutes({ origins, ids: () => ['chip', 'site', 'bella'] }));
app.use((_req, res) => (reached++, res.json({ bella: 'BELLA data' })));
after(() => (server.close(), rmSync(tmp, { recursive: true, force: true })));

const go = async (method, path, body, { origin = own, host } = {}) => {
  // node:http, because fetch will not send a Host of the test's choosing
  const text = body === undefined ? null : JSON.stringify(body);
  return new Promise((done, fail) => {
    const req = request({ host: '127.0.0.1', port, path, method, headers: { ...(text ? { 'content-type': 'application/json', 'content-length': Buffer.byteLength(text) } : {}), ...(origin ? { origin } : {}), ...(host ? { host } : {}) } }, (res) => {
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
  for (const bad of [{}, { name: 'x' }, { name: '--' }, { name: 'a -' }, { name: 'a'.repeat(61) }, { name: 7 }, { name: 'BELLA' }, { name: 'chip' }, { name: 'sample CLIENT' }]) {
    assert.ok([400, 409].includes((await go('POST', '/clients', bad)).status), JSON.stringify(bad));
  }
  assert.equal((await go('POST', '/clients', { name: 'Second client', private: 'false' })).json.private, true, 'only a plain false makes a client public');
  removeClient(readRegistry().clients.find((c) => c.name === 'Second client').id);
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
  for (const text of ['made for Sample Client\n', 'path: ~/Work/sample-folder\n', `${FOLDER}\n`, 'binary\0sample client\0\n']) {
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
