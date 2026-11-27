// When Claude cannot run a job, CHIP offers another model (27 Nov 2026). A fake OpenRouter and a fake Ollama on this
// Mac, a made-up key: nothing here calls a real service or a real model.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import express from 'express';
import { appOrigins } from '../lib/origin.mjs';
import { baseUrl, capProblem, openrouterRoutes, quietBadBody, saveKey, state, testKey } from '../lib/openrouter-settings.mjs';
import { blocked } from '../lib/outbound.mjs';
import { runTool } from '../lib/limited-tools.mjs';
import { runOther } from '../lib/other-agent.mjs';
import { measured, runModelsFrom } from '../lib/run-models.mjs';
import { modelProblem, outsideLimits } from '../lib/runs.mjs';
import { modelSide, runReason } from '../lib/plain-error.mjs';
import { settledJobs } from '../../app/src/runRules.js';

const KEY = ['sk', 'or', 'v1', 'madeup'.repeat(5)].join('-'); // not a real key, and not one to the push scan
const TERMS = ['zebraproject'];
const tmp = () => mkdtempSync(join(tmpdir(), 'chip-other-'));
const listen = (handler) => new Promise((done) => {
  const s = createServer(handler).listen(0, '127.0.0.1', () => done({ url: `http://127.0.0.1:${s.address().port}`, close: () => s.close() }));
});
const bodyOf = (req) => new Promise((done) => {
  let b = '';
  req.on('data', (d) => (b += d));
  req.on('end', () => done(b ? JSON.parse(b) : null));
});
const sse = (res, delta) => (res.writeHead(200, { 'content-type': 'text/event-stream' }), res.end(`data: ${JSON.stringify({ choices: [{ delta }], usage: { prompt_tokens: 10, completion_tokens: 2, cost: 0.001 } })}\n\ndata: [DONE]\n\n`));
const call = (name, args) => ({ tool_calls: [{ index: 0, id: 'c1', function: { name, arguments: JSON.stringify(args) } }] });
const project = () => {
  const d = tmp();
  mkdirSync(join(d, 'src'));
  writeFileSync(join(d, 'src', 'a.tsx'), 'old\n');
  writeFileSync(join(d, 'src', 'a.css'), '.a { color: red; }\n');
  writeFileSync(join(d, 'src', 'secret.md'), 'about zebraproject\n');
  writeFileSync(join(d, 'package.json'), '{}\n');
  execFileSync('git', ['-C', d, 'init', '-q']);
  return d;
};

test('the key routes refuse other websites, and the key never comes back', async () => {
  const file = join(tmp(), 'or.json');
  const app = express();
  app.use(express.json());
  app.use(openrouterRoutes({ origins: appOrigins(3999), file, base: 'http://127.0.0.1:9' }));
  const srv = app.listen(0, '127.0.0.1');
  await new Promise((r) => srv.on('listening', r));
  const url = `http://127.0.0.1:${srv.address().port}`;
  const post = (path, origin) => fetch(url + path, { method: 'POST', headers: { 'content-type': 'application/json', ...(origin ? { origin } : {}) }, body: JSON.stringify({ key: KEY }) });
  for (const path of ['/openrouter/key', '/openrouter/test', '/openrouter/remove']) {
    assert.equal((await post(path, 'https://evil.example')).status, 403);
    assert.equal((await post(path)).status, 403);
  }
  assert.equal(existsSync(file), false);
  const ok = await post('/openrouter/key', 'http://127.0.0.1:3999');
  assert.equal(ok.status, 200);
  const said = await ok.text() + await (await fetch(`${url}/openrouter`)).text();
  assert.ok(!said.includes(KEY) && !said.includes('madeup'));
  assert.equal(statSync(file).mode & 0o777, 0o600);
  assert.ok(!Object.values(process.env).includes(KEY));
  srv.close();
});

test('Test it needs a spending cap on the key', async () => {
  let limit = null;
  const fake = await listen((req, res) => res.end(JSON.stringify({ data: { limit, limit_remaining: limit } })));
  const file = join(tmp(), 'or.json');
  saveKey(KEY, { file });
  assert.equal(state(file).ready, false);
  const none = await testKey({ file, base: fake.url });
  assert.equal(none.ok, false);
  assert.match(none.says, /no spending cap/);
  assert.equal(none.ready, false);
  limit = 5;
  const good = await testKey({ file, base: fake.url });
  assert.equal(good.ok, true);
  assert.equal(good.ready, true);
  assert.ok(!JSON.stringify(good).includes(KEY));
  fake.close();
});

test('the key can only go to OpenRouter or this Mac', () => {
  assert.equal(baseUrl('https://evil.example/api'), 'https://openrouter.ai/api/v1');
  assert.equal(baseUrl('http://127.0.0.1.evil.example'), 'https://openrouter.ai/api/v1');
  assert.equal(baseUrl('http://127.0.0.1:4000/v1'), 'http://127.0.0.1:4000/v1');
});

test('a private word, a key or a private path refuses the brief, without naming the word', () => {
  const ask = (brief, over = {}) => modelProblem('openrouter:a/b', brief, { listed: ['openrouter:a/b'], ready: true, terms: TERMS, ...over });
  assert.equal(ask('Fix the Button focus ring'), null);
  for (const bad of ['Fix ZebraProject colours', `Read ${['', 'Users', 'someone', 'notes.md'].join('/')} first`, 'See ~/DEV/x', 'Use docs/reference/audit', `Use ${KEY}`]) {
    const why = ask(bad);
    assert.match(why, /Not sent to OpenRouter/, bad);
    assert.doesNotMatch(why, /zebra/i);
  }
  assert.match(ask('Fix it', { terms: null }), /could not be read/);
  assert.match(ask('Fix it', { ready: false }), /not set up/);
  assert.match(ask('Fix it', { listed: [] }), /no model/);
  assert.equal(blocked('zebraprojects are fine', { terms: TERMS }), null); // whole words only
  assert.equal(modelProblem('local:q', 'Fix ZebraProject', { local: ['local:q'] }), null); // stays on this Mac
});

test('limited tools: styles, specs and docs only; no scripts, packages, links or the outside', async () => {
  const d = project();
  assert.equal((await runTool(d, 'edit_file', { path: 'src/a.css', old: 'red', new: 'blue' })).ok, true);
  for (const path of ['package.json', 'scripts/x.mjs', '.husky/pre-commit', 'src/a.test.tsx', 'src/vite.config.ts', 'src/.env', 'src/x.js', 'tokens/build.ts', '../out.txt', 'src/../package.json']) {
    assert.equal((await runTool(d, 'write_file', { path, content: 'x' })).ok, false, path);
  }
  symlinkSync(join(tmpdir(), 'chip-nowhere'), join(d, 'src', 'link.md'));
  assert.equal((await runTool(d, 'write_file', { path: 'src/link.md', content: 'x' })).ok, false);
  symlinkSync(join(d, 'package.json'), join(d, 'src', 'p.md'));
  assert.equal((await runTool(d, 'write_file', { path: 'src/p.md', content: 'x' })).ok, false);
  assert.equal(readFileSync(join(d, 'package.json'), 'utf8'), '{}\n');
  assert.equal((await runTool(d, 'run', { command: 'git push' })).ok, false);
  assert.equal((await runTool(d, 'run', { command: 'toString' })).ok, false);
});

test('OpenRouter run: no training or keeping asked every time, and a private file is held back', async () => {
  const d = project();
  const sent = [];
  const steps = [call('read_file', { path: 'src/secret.md' }), call('edit_file', { path: 'src/a.css', old: 'red', new: 'blue' }), { content: 'src/a.css: changed.' }];
  const fake = await listen(async (req, res) => (sent.push(await bodyOf(req)), sse(res, steps[sent.length - 1])));
  const r = await runOther({ model: 'openrouter:a/b', prompt: 'Fix it', cwd: d, turnOpts: { url: fake.url, key: KEY, terms: TERMS } });
  assert.equal(r.summary, 'src/a.css: changed.');
  assert.equal(r.cost.toFixed(3), '0.003');
  assert.match(readFileSync(join(d, 'src', 'a.css'), 'utf8'), /blue/);
  assert.ok(sent.every((b) => b.provider.zdr === true && b.provider.data_collection === 'deny'));
  assert.ok(!JSON.stringify(sent).includes('zebraproject'));
  assert.match(JSON.stringify(sent[1]), /held that back/);
  const before = sent.length;
  await assert.rejects(runOther({ model: 'openrouter:a/b', prompt: 'About zebraproject', cwd: d, turnOpts: { url: fake.url, key: KEY, terms: TERMS } }), /Not sent to OpenRouter/);
  assert.equal(sent.length, before);
  fake.close();
});

test('a run on a model on this Mac edits with the same tools', async () => {
  const d = project();
  let n = 0;
  const fake = await listen((req, res) => res.end(req.url === '/api/show' ? '{}' : `${JSON.stringify({ message: n++ ? { content: 'Done.' } : { tool_calls: [{ function: { name: 'edit_file', arguments: { path: 'src/a.css', old: 'red', new: 'teal' } } }] }, done: true })}\n`));
  const r = await runOther({ model: 'local:q:1b', prompt: 'Fix it', cwd: d, turnOpts: { url: fake.url } });
  assert.equal(r.cost, 0);
  assert.match(readFileSync(join(d, 'src', 'a.css'), 'utf8'), /teal/);
  fake.close();
});

test('after a failed run CHIP picks a free model first, and cost is measured or says so', () => {
  const off = runModelsFrom({ local: ['q:8b', 'q:27b'], after: 'claude' });
  assert.equal(off.pick, 'local:q:27b');
  assert.equal(runModelsFrom({ local: ['q:8b'] }).pick, 'claude');
  assert.equal(runModelsFrom({ after: 'claude' }).pick, null);
  assert.equal(runModelsFrom({ after: 'claude', openrouter: { ready: true }, routed: ['a/b'] }).pick, 'openrouter:a/b');
  assert.equal(measured('openrouter:a/b', []).cost, 'not measured yet');
  assert.match(measured('claude', [{ status: 'passed', cost: 0.4 }]).cost, /\$0\.40 a run, from 1 run/);
});

test('a failed run offers another model only when another model can help', () => {
  const limit = runReason("Claude stopped: You've hit your usage limit, resets 3pm", { claude: true });
  assert.equal(limit.otherModel, true);
  assert.match(limit.todo, /another model/);
  assert.equal(modelSide(limit.error), true);
  assert.equal(modelSide('Port 6006 is in use'), false);
  assert.equal(modelSide('BELLA’s gate refused the commit: one of its checks failed'), false);
  const mac = runReason('Ollama not reachable', { model: 'local:q' });
  assert.match(mac.error, /Ollama is not running/);
  assert.match(runReason('OpenRouter 429', { model: 'openrouter:a/b' }).error, /OpenRouter’s rate limit/);
  const nothing = { brief: 'Fix the Button', status: 'nochange', startedAt: '2026-11-27', model: 'local:q' };
  assert.equal(settledJobs([nothing]).size, 0);
  assert.equal(settledJobs([{ ...nothing, model: 'claude' }]).size, 1);
});

test('nothing the gate would run or load may be written: no code, no look-alike names, no loading styles', async () => {
  const d = project();
  const write = async (path, content = 'x') => (await runTool(d, 'write_file', { path, content })).ok;
  for (const path of ['src/X/X.stories.tsx', 'src/X/X.tsx', 'src/index.ts', 'src/__mocks__/jest-image-snapshot.ts', 'src/__mocks__/a.json', 'src/tsconfig.json', 'src/tſconfig.json', 'src/x/Package.JSON', 'tokens/figma/$themes.json', 'docs/_config.yml', 'src/x.mdx', 'src/x.svg', 'docs/x.html']) {
    assert.equal(await write(path), false, path);
  }
  for (const css of ["a{background:url('https://attacker.invalid/x')}", 'a{background:URL (../../../x)}', "@import '/etc/hosts';", 'a{background:image-set("x.png" 1x)}', ".a { composes: x from '../../../../x.css'; }", '@value x from "/etc/hosts";', 'a{background:u\\72l(x)}']) {
    assert.equal(await write('src/b.css', css), false, css);
  }
  assert.equal((await runTool(d, 'edit_file', { path: 'src/a.css', old: 'red', new: 'url(https://attacker.invalid)' })).ok, false);
  assert.equal(await write('src/b.css', '.b { gap: var(--space-2); }'), true);
  assert.equal(await write('specs/components/B.spec.yaml'), true);
  // the second guard, before the gate: only Claude's runs may carry code into it
  assert.deepEqual(outsideLimits('local:q', ['src/a.css', 'src/X/X.tsx', 'scripts/x.mjs']), ['src/X/X.tsx', 'scripts/x.mjs']);
  assert.deepEqual(outsideLimits('claude', ['src/X/X.tsx']), []);
});

test('closed files stay closed in any case of letters', async () => {
  const d = project();
  writeFileSync(join(d, '.env'), 'MADEUP=1\n');
  for (const path of ['.env', '.ENV', '.Git/config', 'Node_Modules/x']) assert.equal((await runTool(d, 'read_file', { path })).ok, false, path);
});

test('a model on this Mac is on this Mac: no cloud model, no far-off Ollama, nothing sent first', async () => {
  assert.equal(runModelsFrom({ local: ['gpt-oss:120b-cloud', 'x:cloud'], after: 'claude' }).pick, null);
  const asked = [];
  const fake = await listen((req, res) => (asked.push(req.url), res.end(JSON.stringify({ remote_host: 'https://ollama.example', remote_model: 'big' }))));
  for (const [model, url] of [['local:copied-name', fake.url], ['local:q:cloud', fake.url], ['local:q', 'http://ollama.example:11434']]) {
    await assert.rejects(runOther({ model, prompt: 'Fix it', cwd: project(), turnOpts: { url } }), /away from this Mac/, model);
  }
  assert.deepEqual(asked, ['/api/show']);
  assert.equal(runReason('Ollama would run that model away from this Mac', { model: 'local:q' }).error, 'That model does not run on this Mac, so CHIP did not use it');
  fake.close();
});

test('the cap is asked again before a run: taken off or used up since the test, no run', async () => {
  let data = { limit: 5, limit_remaining: 5 };
  const fake = await listen((req, res) => res.end(JSON.stringify({ data })));
  const file = join(tmp(), 'or.json');
  saveKey(KEY, { file });
  assert.equal(await capProblem({ file, base: fake.url }), null);
  data = { limit: null, limit_remaining: null };
  assert.match(await capProblem({ file, base: fake.url }), /no spending cap/);
  assert.equal(state(file).ready, false);
  data = { limit: 5, limit_remaining: 0 };
  assert.match(await capProblem({ file, base: fake.url }), /used up/);
  fake.close();
  assert.match(await capProblem({ file, base: 'http://127.0.0.1:9' }), /did not answer/);
});

test('an empty private-words list refuses, as a missing one does', () => {
  assert.match(blocked('Fix it', { terms: [] }), /empty/);
});

test('a broken request holding the key is neither echoed nor logged', async (t) => {
  const app = express();
  app.use(express.json());
  app.use(quietBadBody);
  const srv = app.listen(0, '127.0.0.1');
  await new Promise((r) => srv.on('listening', r));
  const logged = t.mock.method(console, 'error', () => {});
  const r = await fetch(`http://127.0.0.1:${srv.address().port}/openrouter/key`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: `{"key": ${KEY}}` });
  assert.equal(r.status, 400);
  assert.ok(!(await r.text()).includes('madeup'));
  assert.equal(logged.mock.callCount(), 0);
  srv.close();
});
