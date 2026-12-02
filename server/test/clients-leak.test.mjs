// The leak test (30 Nov): a real CHIP server in a throwaway home, a private client with a made-up name, folder and
// notes, then every route CHIP registers, asked for that client and, with the name in hand, for BELLA. Afterwards the
// whole checkout, everything the server wrote and all it printed are searched: the name, the folder and the notes may
// be only in the client's own record. CHIP_QUIET_START keeps the server from starting checks, models or connectors.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, lstatSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocket } from 'ws';
import { fixture } from './client-fixture.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url)).replace(/\/$/, '');
const PORT = Number(process.env.CHIP_LEAK_PORT || 3172);
const base = `http://127.0.0.1:${PORT}`;
const origin = `http://localhost:${PORT}`;
const { tmp, put, env } = fixture('chip-leak-');
// made at run time, so no file can hold them before the test
const tag = randomBytes(5).toString('hex');
const name = `Sample client ${tag}`;
const folderName = `sample-folder-${tag}`;
const sentinel = `notes-sentinel-${tag}`;
const folder = join(env.CHIP_HOME, 'Work', folderName);
put(`home/Work/${folderName}/CLAUDE.md`, `# Private notes (confidential)\n\n## What it is\nA made-up tool, ${sentinel}.\n`);

let said = '';
const server = spawn(process.execPath, [join(ROOT, 'server', 'server.js')], {
  cwd: ROOT,
  env: { PATH: process.env.PATH, HOME: env.CHIP_HOME, TMPDIR: join(tmp, 'tmp'), ...env, PORT: String(PORT), CHIP_QUIET_START: '1', FIGMA_ACCESS_TOKEN: '', NOTION_API_TOKEN: '', OLLAMA_URL: 'http://127.0.0.1:9' },
});
server.stdout.on('data', (d) => (said += d));
server.stderr.on('data', (d) => (said += d));
after(async () => {
  if (server.exitCode === null) {
    const gone = new Promise((r) => server.once('exit', r));
    server.kill('SIGKILL');
    await gone;
  }
  rmSync(tmp, { recursive: true, force: true });
});
await new Promise((ready, fail) => {
  const late = setTimeout(() => fail(new Error(`CHIP did not start on ${PORT}: ${said.slice(-800)}`)), 30_000);
  server.stdout.on('data', () => said.includes('quiet start') && (clearTimeout(late), ready()));
  server.once('exit', () => (clearTimeout(late), fail(new Error(`CHIP could not start on ${PORT}: ${said.slice(-800)}`))));
});

const go = async (method, path, body) => {
  const r = await fetch(base + path, { method, headers: { origin, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(10_000) });
  const text = await r.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {}
  return { status: r.status, text, json };
};

/* ---------- every route CHIP registers, read from its source ---------- */
function routes() {
  const files = ['server/server.js', ...readdirSync(join(ROOT, 'server/lib')).map((f) => `server/lib/${f}`)];
  const found = new Map();
  const add = (method, path) => found.set(`${method} ${path}`, [method, path]);
  for (const f of files) {
    const src = readFileSync(join(ROOT, f), 'utf8');
    for (const [, , verb, path] of src.matchAll(/\b(app|r|router|site|own)\.(get|post|put|patch|delete|use|all)\(\s*['"`](\/[^'"`]*)['"`]/g)) {
      const paths = path.includes('${verb}') ? ['stop', 'keep', 'undo', 'close'].map((v) => path.replace('${verb}', v)) : [path];
      for (const p of paths) {
        const filled = p.replace(/:\w+/g, 'x');
        if (verb === 'use') add('GET', `${filled}/x.json`);
        else add(verb === 'all' ? 'POST' : verb.toUpperCase(), filled);
      }
    }
  }
  // mounted from a list rather than written as a path (lib/review-serve.mjs), and the built app's own files
  for (const p of ['/screens/x.html', '/screens/progress/answers.json', '/audit/x.png', '/assets/x.js', '/data/bella.json', '/data/projects.json']) add('GET', p);
  add('POST', '/answers');
  return [...found.values()].filter(([, p]) => !/^\/clients(\/|$)/.test(p));
}
const ALL = routes();

/* ---------- search ---------- */
const needles = [name, tag, folderName, sentinel].map((s) => s.toLowerCase());
const holds = (text) => needles.some((n) => String(text).toLowerCase().includes(n));
/** Files under dir whose path or content holds any of them. Links are not followed; git's own store is left out. */
function search(dir, skip = [], out = []) {
  for (const e of readdirSync(dir)) {
    const p = join(dir, e);
    if (skip.includes(p) || e === '.git' || e === 'node_modules') continue;
    const s = lstatSync(p);
    if (s.isSymbolicLink()) continue;
    if (holds(relative(dir, p))) out.push(p);
    else if (s.isDirectory()) search(p, skip, out);
    else if (s.isFile() && s.size < 64 << 20 && holds(readFileSync(p, 'latin1'))) out.push(p);
  }
  return out;
}
let id;
const records = env.CHIP_CLIENTS_DIR;
const leaks = () => [...search(ROOT), ...search(tmp, [records, folder])];

test('the route list is the whole server’s', () => {
  const list = ALL.map(([m, p]) => `${m} ${p}`);
  for (const must of ['POST /ask', 'POST /runs', 'POST /runs/x/keep', 'GET /drift', 'POST /answers', 'POST /github/repo/x/push', 'GET /projects/x', 'GET /system-docs', 'GET /openrouter', 'GET /step-facts', 'POST /cmd', 'POST /host/call']) assert.ok(list.includes(must), must);
  assert.ok(list.length >= 120, `${list.length} routes found`);
});

test('a private client is added and connected through the real server', async () => {
  const made = await go('POST', '/clients', { name, folder });
  assert.equal(made.status, 201, made.text);
  id = made.json.id;
  assert.equal((await go('GET', `/clients/${id}`)).json.folder, folder);
  assert.equal((await go('POST', `/clients/${id}/folder`, { folder })).status, 200);
  assert.equal((await go('GET', '/clients')).json.clients.length, 2);
  assert.equal((await go('GET', `/clients/folders?dir=${encodeURIComponent(join(env.CHIP_HOME, 'Work'))}`)).status, 200);
});

test('every route, asked for the client, answers not measured or refuses, and for an unknown client is 404', async () => {
  const carried = { name, text: name, message: name, brief: `${sentinel} ${folder}`, approved: true, folder, fields: { name, repo: folder } };
  for (const [method, path] of ALL) {
    const body = method === 'GET' ? undefined : carried;
    const r = await go(method, `${path}?client=${id}`, body);
    if (method === 'GET') {
      assert.equal(r.status, 200, `${method} ${path}: ${r.text.slice(0, 200)}`);
      assert.deepEqual(Object.keys(r.json ?? {}).sort(), ['client', 'fix', 'measured', 'reason', 'state'], `${method} ${path} gave more than "not measured"`);
    } else {
      assert.equal(r.status, 409, `${method} ${path}: ${r.text.slice(0, 200)}`);
      assert.equal(r.json.refused, true);
    }
    assert.ok(!holds(r.text), `${method} ${path} repeated the client`);
    assert.equal((await go(method, `${path}?client=c-000000000000`, body)).status, 404, `${method} ${path}, unknown client`);
  }
  const shell = await new Promise((done) => {
    const ws = new WebSocket(`ws://127.0.0.1:${PORT}/term?repo=chip&client=${id}`, { origin });
    ws.on('unexpected-response', (_req, res) => (done(res.statusCode), ws.terminate()));
    ws.on('open', () => (done('open'), ws.terminate()));
    ws.on('error', () => {});
  });
  assert.equal(shell, 403);
});

test('every changing BELLA route refuses the client’s name or folder, and searches refuse them too', async () => {
  for (const carried of [{ message: name, text: name, component: 'Tag' }, { brief: `look in ${folder}`, approved: true }]) {
    for (const [method, path] of ALL.filter(([m]) => m !== 'GET')) {
      const r = await go(method, path, carried);
      assert.equal(r.status, 409, `${method} ${path}: ${r.status} ${r.text.slice(0, 200)}`);
      assert.ok(!holds(r.text));
    }
  }
  for (const path of ['/search', '/history', '/source', '/projects/folders']) {
    assert.equal((await go('GET', `${path}?q=${encodeURIComponent(name)}`)).status, 409, path);
  }
  // the client routes' own 10 KB limit holds on the real server
  assert.equal((await go('POST', '/clients', { name: 'Big client', filler: 'x'.repeat(11_000) })).status, 413);
  // text that is not JSON is neither kept nor printed
  const bad = await fetch(`${base}/clients`, { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: `{"name": "${name}", ${sentinel}` });
  assert.equal(bad.status, 400);
  assert.ok(!holds(await bad.text()));
  // the public New > Project path, with the folder written another way, keeps nothing either
  assert.ok((await go('POST', '/projects/read', { folder: `${env.CHIP_HOME}/Work/./${folderName}` })).status >= 400);
});

test('nothing about the client is anywhere but its own record: checkout, written files and logs', async () => {
  assert.ok(search(records).length > 0, 'the search does find the record, so an empty result means something');
  assert.deepEqual(leaks(), []);
  assert.ok(!holds(said), 'the server printed it');
  assert.ok(!existsSync(join(env.CHIP_PROGRESS_DIR, 'answers.json')));
});

test('removing it leaves no trace in the records and leaves its folder as it was', async () => {
  assert.equal((await go('DELETE', `/clients/${id}`)).status, 200);
  assert.deepEqual(search(records), []);
  assert.deepEqual(leaks(), []);
  assert.ok(!holds(said));
  assert.deepEqual(readdirSync(folder), ['CLAUDE.md']);
});
