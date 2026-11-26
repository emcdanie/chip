// New › Project: what CHIP reads from a dropped file, that private text is refused without naming the term,
// that folders are read only under home and by file name, that the project record is made and removed, and that
// every route refuses other websites.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, existsSync, symlinkSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const tmp = realpathSync(mkdtempSync(join(tmpdir(), 'chip-new-')));
const home = join(tmp, 'home');
mkdirSync(join(home, 'Harbour'), { recursive: true });
mkdirSync(join(home, '.secret'), { recursive: true });
writeFileSync(join(tmp, 'nda.txt'), '# one term per line\nAcmeSecret\n');
writeFileSync(join(home, 'Harbour', 'CLAUDE.md'), '# Harbour\n\n## What it is\nA ferry timetable for commuters.\n\nWho it is for: the Harbour team.\nFigma: https://www.figma.com/design/AbC123/Harbour\nBranch chip/ferries.\nSee AGENTS.md.\n');
writeFileSync(join(tmp, 'outside.md'), '# Outside\nsecret\n');
symlinkSync(tmp, join(home, 'link'));
process.env.CHIP_HOME = home;
process.env.CHIP_NDA_TERMS = join(tmp, 'nda.txt');
process.env.CHIP_PROJECTS_DIR = join(tmp, 'data');
process.env.CHIP_CONFIG_FILE = join(tmp, 'chip.config.local.json');
const { newRoutes } = await import('../lib/new-routes.mjs');
const { readDropped, readStore } = await import('../lib/project-read.mjs');
const { appOrigins } = await import('../lib/origin.mjs');

const app = express();
const server = app.listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const port = server.address().port;
const origins = appOrigins(port);
app.use(newRoutes({ origins, ids: () => ['chip', 'site', 'bella'] }));
after(() => (server.close(), rmSync(tmp, { recursive: true, force: true })));
const go = (method, path, body, origin = `http://localhost:${port}`) =>
  fetch(`http://127.0.0.1:${port}${path}`, { method, headers: { 'Content-Type': 'application/json', ...(origin ? { Origin: origin } : {}) }, body: body ? JSON.stringify(body) : undefined });

const MD = '# Harbour\n\n## What it is\nA ferry timetable for commuters.\n\nWho it is for: the Harbour team.\nFigma: https://www.figma.com/design/AbC123/Harbour\nBranch chip/ferries.\nSee CLAUDE.md and AGENTS.md.\n';

test('dropped text becomes name, purpose, figma, branch, rules and who, each with where it came from', () => {
  const r = readDropped(MD, 'harbour.md');
  assert.equal(r.ok, true);
  assert.equal(r.fields.name.value, 'Harbour');
  assert.match(r.fields.purpose.value, /ferry timetable/);
  assert.match(r.fields.figma.value, /figma\.com\/design\/AbC123/);
  assert.equal(r.fields.branches.value, 'chip/ferries');
  assert.match(r.fields.rules.value, /CLAUDE\.md/);
  assert.match(r.fields.forWhom.value, /Harbour team/);
  assert.equal(r.fields.name.sure, true);
  assert.equal(r.fields.repo, null, 'nothing said about a folder is not guessed');
});

test('text with a forbidden term or a private heading is refused, and the reply never names the term', () => {
  for (const t of ['# X\nWorks for acmesecret.', '# Client work (NDA)\nbody']) {
    const r = readDropped(t);
    assert.equal(r.ok, false);
    assert.equal(r.refused, 'private');
    assert.doesNotMatch(JSON.stringify(r), /acmesecret/i);
  }
  assert.equal(readDropped('').refused, 'empty');
  assert.equal(readDropped('x'.repeat(200_001)).refused, 'size');
});

test('every route refuses another website and a call with no Origin', async () => {
  for (const [m, p, b] of [['POST', '/projects/read', { text: MD }], ['POST', '/projects/plan', { fields: { name: 'X' } }], ['POST', '/projects', { fields: { name: 'X' } }], ['DELETE', '/projects/x', null]]) {
    assert.equal((await go(m, p, b, 'http://evil.example')).status, 403, `${m} ${p} from another site`);
    assert.equal((await go(m, p, b, null)).status, 403, `${m} ${p} with no Origin`);
  }
  assert.equal((await go('GET', '/projects/folders', null, 'http://evil.example')).status, 403);
  assert.equal(readStore().length, 0, 'nothing was written');
});

test('folders are listed and read only under home, by file name', async () => {
  const list = await (await go('GET', '/projects/folders')).json();
  assert.deepEqual(list.folders.filter((f) => f === 'Harbour' || f === '.secret'), ['Harbour'], 'hidden folders are not listed');
  const read = await (await go('POST', '/projects/read', { folder: join(home, 'Harbour') })).json();
  assert.equal(read.ok, true);
  assert.equal(read.fields.name.value, 'Harbour');
  assert.equal(read.fields.repo.value, join(home, 'Harbour'));
  for (const bad of [tmp, '/etc', join(home, '..'), join(home, 'link'), join(home, 'Harbour', '..', '..'), '/etc\0/x']) {
    const r = await go('POST', '/projects/read', { folder: bad });
    assert.equal(r.status, 400, `${bad} is refused`);
  }
  assert.equal((await go('GET', `/projects/folders?dir=${encodeURIComponent('/etc')}`)).status, 400);
});

test('Set up lists what it will make; Approve writes it; Undo removes everything it made', async () => {
  const fields = { name: 'Harbour', purpose: 'A ferry timetable', repo: join(home, 'Harbour'), figma: 'https://www.figma.com/design/AbC123/Harbour', branches: 'chip/ferries' };
  const plan = await (await go('POST', '/projects/plan', { fields })).json();
  assert.equal(plan.id, 'harbour');
  assert.equal(plan.creates.length, 3);
  assert.doesNotMatch(plan.creates.join(' '), /side menu/i, 'the plan promises only what the app shows today');
  assert.match(plan.reads, /Harbour/, 'a project with a folder reads its own');
  assert.equal(readStore().length, 0, 'the plan wrote nothing');
  const made = await go('POST', '/projects', { fields });
  assert.equal(made.status, 201);
  assert.equal(readStore()[0].id, 'harbour');
  assert.ok(existsSync(join(tmp, 'data', 'projects', 'harbour', 'handoff.md')));
  assert.ok(existsSync(join(tmp, 'data', 'projects', 'harbour', 'notes')));
  assert.equal((await go('POST', '/projects', { fields })).status, 400, 'no duplicate');
  assert.equal((await go('POST', '/projects', { fields: { name: 'Site' } })).status, 400, 'no clash with CHIP, Site or BELLA');
  assert.equal((await go('POST', '/projects', { fields: { name: 'Elsewhere', repo: '/etc' } })).status, 400, 'a folder outside home is not kept');
  assert.equal((await go('DELETE', '/projects/chip')).status, 400, 'Undo removes only what CHIP made');
  assert.equal((await go('DELETE', '/projects/..%2F..')).status, 400);
  assert.equal((await go('DELETE', '/projects/harbour')).status, 200);
  assert.equal(readStore().length, 0);
  assert.equal(existsSync(join(tmp, 'data', 'projects', 'harbour')), false);
});

test('a typed line gets a guessed name, never a blank one, and a heading that is only a file name is not a name', () => {
  for (const [line, want] of [['Test project: a checkout flow for a shop', 'Test project'], ['A booking app for dog groomers', 'Booking app'], ['Something called Test project, for the pilot', 'Test project'], ['a tool to sort photos', 'Tool to sort photos']]) {
    const r = readDropped(line);
    assert.equal(r.fields.name.value, want, line);
    assert.equal(r.fields.name.sure, false, 'a guess stays a guess');
  }
  assert.equal(readDropped('# CLAUDE.md\n\nTest project: notes', 'CLAUDE.md').fields.name.value, 'Test project');
});

test('a project with no folder never reads CHIP’s pull requests, and Undo takes it out of every list', async () => {
  const { projectList, workRepos } = await import('../lib/projects.mjs');
  const fields = { name: 'Test project', purpose: 'A test' };
  const plan = await (await go('POST', '/projects/plan', { fields })).json();
  assert.match(plan.reads, /No branches or pull requests until you connect its folder/);
  assert.equal((await go('POST', '/projects', { fields })).status, 201);
  assert.ok(projectList().some((p) => p.id === 'test-project'), 'it is a project');
  assert.equal(workRepos().some((p) => p.id === 'test-project'), false, 'its notes folder sits in CHIP’s checkout, so git and gh are never asked there');
  assert.equal((await go('DELETE', '/projects/test-project')).status, 200);
  assert.equal(projectList().some((p) => p.id === 'test-project'), false);
});

test('the tools check says what is missing and how to get it, from the maker’s own page, and never installs', async () => {
  const { toolsCheck } = await import('../lib/tools.mjs');
  const ran = [];
  const run = async (cmd, args) => {
    ran.push([cmd, ...args].join(' '));
    if (cmd === 'gh' && args[0] === 'auth') return { ok: false, text: 'You are not logged into any GitHub hosts' };
    if (cmd === 'ollama') return { ok: false, missing: true, text: '' };
    return { ok: true, text: `${cmd} version 2.4.1` };
  };
  const list = await toolsCheck({ run, fetchUrl: async () => ({ ok: false }) });
  const by = Object.fromEntries(list.map((t) => [t.id, t]));
  assert.deepEqual(list.map((t) => t.id), ['node', 'git', 'gh', 'ollama', 'claude']);
  assert.equal(by.git.state, 'ready');
  assert.equal(by.gh.state, 'signed-out');
  assert.match(by.gh.get, /gh auth login/);
  assert.equal(by.ollama.state, 'missing');
  assert.match(by.ollama.url, /^https:\/\/ollama\.com\//);
  for (const t of list) assert.match(t.url, /^https:\/\//, `${t.name} links its maker's page`);
  assert.equal(ran.some((c) => /install|brew|curl|npm i/.test(c)), false, 'only versions are asked for');
  const r = await go('GET', '/setup/tools', null, 'http://evil.example');
  assert.equal(r.status, 403, 'another website cannot read it');
});

test('folders are settings: a missing one says Not connected and why, Connect keeps only a real folder under home', async () => {
  const was = Object.fromEntries(['CHIP_LOOK_IN', 'BELLA_THEME_DIR'].map((k) => [k, process.env[k]]));
  process.env.CHIP_LOOK_IN = home;
  delete process.env.BELLA_THEME_DIR;
  try {
    mkdirSync(join(home, 'Test project docs'), { recursive: true });
    const before = (await (await go('GET', '/setup/folders')).json()).folders.find((f) => f.id === 'theme');
    assert.equal(before.state, 'missing');
    assert.equal(before.from, 'usual');
    assert.match(before.problem, /found nothing there/);
    for (const [body, why] of [[{ id: 'theme', path: '/etc' }, /home folder/], [{ id: 'theme', path: join(home, 'nope') }, /not there/], [{ id: 'nothing', path: home }, /no folder setting/], [{ id: 'bella', path: join(home, 'Test project docs') }, /not a BELLA checkout/]]) {
      const r = await go('POST', '/setup/folders', body);
      assert.equal(r.status, 400);
      assert.match((await r.json()).error, why, 'every refusal says what is wrong and what to do');
    }
    assert.equal((await go('POST', '/setup/folders', { id: 'theme', path: join(home, 'Test project docs') }, 'http://evil.example')).status, 403);
    assert.equal((await go('POST', '/setup/folders', { id: 'theme', path: join(home, 'Test project docs') }, null)).status, 403);
    assert.equal((await go('GET', '/setup/folders', null, 'http://evil.example')).status, 403);
    assert.equal((await go('POST', '/setup/folders', { id: 'theme', path: join(home, 'Test project docs') })).status, 200);
    const after = (await (await go('GET', '/setup/folders')).json()).folders.find((f) => f.id === 'theme');
    assert.equal(after.state, 'connected');
    assert.equal(after.from, 'settings');
    const { folderPath } = await import('../lib/folders.mjs');
    assert.equal(folderPath('theme'), join(home, 'Test project docs'), 'the readers use what Connect saved');
  } finally {
    for (const [k, v] of Object.entries(was)) v == null ? delete process.env[k] : (process.env[k] = v);
  }
});
