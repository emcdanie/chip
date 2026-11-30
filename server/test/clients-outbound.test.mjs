// What leaves for a model (30 Nov): the index, Ask's sources and earlier turns, the context pack, runs, the other
// models' tools, the second review and the session titles BELLA shows. A stand-in Ollama and a stand-in Claude record
// everything sent to them; a private client's made-up name and folder must never be in it.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fixture } from './client-fixture.mjs';

const { tmp, bella, put, env } = fixture('chip-outbound-');
const NAME = 'Sample client';
const holds = (t) => /sample[\s_-]*client|sample-folder/i.test(String(t));

// the stand-in Ollama: every request kept; "ferry" texts sit together, so a ferry question finds them
const sent = [];
let toolTurns = [];
const ollama = createServer((req, res) => {
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    const b = body ? JSON.parse(body) : {};
    sent.push({ path: req.url, body });
    res.setHeader('content-type', 'application/json');
    if (req.url === '/api/embed') return res.end(JSON.stringify({ embeddings: b.input.map((t) => (/ferry/i.test(t) ? [1, 0] : [0, 1])) }));
    if (req.url === '/api/tags') return res.end(JSON.stringify({ models: [{ name: 'stand-in' }] }));
    if (req.url === '/api/show') return res.end('{}');
    const turn = toolTurns.shift() ?? { message: { content: 'Done [1].' } };
    res.end(`${JSON.stringify({ ...turn, done: true })}\n`);
  });
});
await new Promise((r) => ollama.listen(0, '127.0.0.1', r));
const claudeSaw = join(tmp, 'claude-saw.txt');
const claudeBin = put('bin/claude', `#!/usr/bin/env node
const fs = require('node:fs');
if (process.argv.includes('--version')) { console.log('test'); process.exit(0); }
let input = '';
process.stdin.on('data', (d) => (input += d));
process.stdin.on('end', () => {
  fs.appendFileSync(${JSON.stringify(claudeSaw)}, process.argv.slice(2).join(' ') + '\\n' + input + '\\n');
  console.log(JSON.stringify({ type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: 'The ferry runs [1].' } } }));
  console.log(JSON.stringify({ type: 'result', usage: {} }));
});
`);
chmodSync(claudeBin, 0o755);
Object.assign(process.env, env, {
  OLLAMA_URL: `http://127.0.0.1:${ollama.address().port}`,
  CHIP_CLAUDE_BIN: claudeBin,
  CHIP_MODEL: 'stand-in',
  CHIP_INDEX_FILE: join(tmp, 'index', 'chunks.json'),
  CHIP_CONTEXT_PACK: put('pack.md', `Ferries leave on the hour.\n\nThe ferry work is for ${NAME}.\n`),
  CHIP_NO_WARM: '1',
});
const FOLDER = join(env.CHIP_HOME, 'Work', 'sample-folder');
mkdirSync(FOLDER, { recursive: true });
put('lookin/obi-notes/clean.md', '# Ferry times\n\nThe ferry leaves the harbour every hour on weekdays.\n');
put('lookin/obi-notes/named.md', `# Ferry notes\n\nThe ferry timetable was drawn for ${NAME} last week.\n`);
put('lookin/obi-notes/path.md', '# Ferry files\n\nThe ferry drawings are in ~/Work/sample-folder on this machine.\n');
after(() => (ollama.close(), rmSync(tmp, { recursive: true, force: true })));

const records = await import('../lib/client-records.mjs');
const { addClient } = await import('../lib/clients.mjs');
const { buildIndex, loadIndex, searchDocs } = await import('../lib/index.mjs');
const { askStream, contextPack } = await import('../lib/ask.mjs');
const llm = await import('../lib/llm.js');
const { claude } = await import('../providers/claude.js');
const drain = async (gen) => {
  const out = [];
  for await (const e of gen) out.push(e);
  return out;
};
const ask = (message, sessionId, provider = 'claude') => drain(askStream(message, sessionId, undefined, { provider, includePrivate: true }));
const saw = () => (existsSync(claudeSaw) ? readFileSync(claudeSaw, 'utf8') : '');

test('before a client is added, the notes and the earlier turn do reach the model (so the check below means something)', async () => {
  await buildIndex();
  await ask(`When does the ferry for ${NAME} leave?`, 'turns');
  assert.ok(holds(saw()), 'the stand-in Claude was sent the name');
});

test('once added, Ask’s own context carries nothing about the client: sources, earlier turns, the pack', async () => {
  addClient({ name: NAME, folder: FOLDER });
  rmSync(claudeSaw);
  sent.length = 0;
  // an index built before the client was added still holds the notes: search leaves them out
  assert.ok(holds(JSON.stringify(loadIndex().chunks.map((c) => c.text))));
  assert.ok(!holds(JSON.stringify(await searchDocs('ferry', 20))));
  const events = await ask('When does the ferry leave?', 'turns');
  assert.ok(saw().includes('ferry'), 'the question was still asked');
  assert.ok(!holds(saw()), saw());
  assert.ok(!holds(JSON.stringify(events)));
  await ask('When does the ferry leave?', 'local-turns', 'local:stand-in');
  assert.ok(sent.some((s) => s.path === '/api/chat' && s.body.includes('ferry')));
  assert.ok(!holds(JSON.stringify(sent)), 'nothing sent to the model on this Mac either, which may run models elsewhere');
  assert.match(contextPack(), /on the hour/);
  assert.ok(!holds(contextPack()));
});

test('a new index leaves the client’s notes out, in its file and in what is embedded', async () => {
  sent.length = 0;
  rmSync(process.env.CHIP_INDEX_FILE);
  await buildIndex();
  const file = readFileSync(process.env.CHIP_INDEX_FILE, 'utf8');
  assert.ok(file.includes('every hour on weekdays'));
  assert.ok(!holds(file));
  assert.ok(!holds(JSON.stringify(sent)));
});

test('the last check at each model’s door refuses, saying why, and nothing is sent', async () => {
  sent.length = 0;
  rmSync(claudeSaw, { force: true });
  const said = (e) => e.said === true && /private client’s (name|folder path).*Take/.test(e.message) && !holds(e.message);
  await assert.rejects(llm.chat([{ role: 'user', content: `about ${NAME}` }]), said);
  await assert.rejects(drain(llm.chatStream([{ role: 'user', content: `see ${FOLDER}` }], 'gpt-oss:120b-cloud')), said);
  await assert.rejects(llm.embed(['fine', 'Sample%20clients'], 'query'), said);
  await assert.rejects(drain(claude.ask({ system: 's', messages: [{ role: 'user', content: 'ok' }, { role: 'assistant', content: `for ${NAME}` }] })), said);
  assert.deepEqual(sent, []);
  assert.equal(saw(), '');
  // fail closed: a record that can't be read means nothing goes out
  const broken = join(env.CHIP_CLIENTS_DIR, 'c-0123456789ab');
  mkdirSync(broken);
  writeFileSync(join(broken, 'client.json'), '{ not json');
  await assert.rejects(llm.chat([{ role: 'user', content: 'hello' }]), (e) => /can’t read a client record/.test(e.message));
  rmSync(broken, { recursive: true });
  assert.deepEqual(sent, []);
});

test('another model’s run: a brief naming the client never starts, and a file naming it is held back', async () => {
  const { runOther } = await import('../lib/other-agent.mjs');
  const url = process.env.OLLAMA_URL;
  sent.length = 0;
  await assert.rejects(runOther({ model: 'local:stand-in', prompt: `Tidy the ${NAME} page`, cwd: tmp, turnOpts: { url } }), (e) => e.said === true);
  assert.deepEqual(sent, []);
  const work = join(tmp, 'work');
  put('work/notes.md', `Built for ${NAME}.\n`);
  toolTurns = [{ message: { content: '', tool_calls: [{ function: { name: 'read_file', arguments: { path: 'notes.md' } } }, { function: { name: 'search', arguments: { pattern: NAME } } }] } }, { message: { content: 'Done.' } }];
  const calls = [];
  const r = await runOther({ model: 'local:stand-in', prompt: 'Tidy the notes', cwd: work, turnOpts: { url }, onTool: (c) => calls.push(c) });
  assert.equal(r.summary, 'Done.');
  assert.equal(calls.length, 2);
  assert.ok(!holds(JSON.stringify(sent)), JSON.stringify(sent));
  assert.ok(!holds(JSON.stringify(calls)), 'nor into the run’s record');
  assert.ok(sent.at(-1).body.includes('CHIP held that back'));
  const { blocked } = await import('../lib/outbound.mjs');
  assert.match(blocked(`for ${NAME}`, { terms: ['zorblax'] }), /private client/);
});

test('a Claude run: the brief, BELLA’s files, its permissions and its record', async () => {
  const runs = await import('../lib/runs.mjs');
  const before = runs.listRuns().length;
  await assert.rejects(runs.startRun({ approved: true, brief: `Change the page for ${NAME} please.` }), (e) => e.refusal === true && /private client’s name/.test(e.message));
  await assert.rejects(runs.startRun({ approved: true, brief: 'Change one token, please.', title: 'Sample-clients' }), (e) => e.refusal === true);
  assert.equal(runs.listRuns().length, before, 'nothing was kept');
  assert.equal(runs.privateFilesProblem(bella), null);
  put('bella-parts/docs/note.md', `Made for ${NAME}.\n`);
  execFileSync('git', ['-C', bella, 'add', 'docs/note.md'], { env: Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_'))) });
  const why = runs.privateFilesProblem(bella);
  assert.match(why.error, /docs\/note\.md holds a private client’s name, so no model was called/);
  assert.ok(!holds(JSON.stringify(why)));
  const source = readFileSync(new URL('../lib/runs.mjs', import.meta.url), 'utf8');
  const go = source.slice(source.indexOf('async function go(run)'));
  assert.ok(go.indexOf('privateFilesProblem(dir)') > 0 && go.indexOf('privateFilesProblem(dir)') < go.indexOf('await gateReady('), 'read before the gate and any model');
  assert.ok(runs.denied().includes(`Read(/${env.CHIP_CLIENTS_DIR}/**)`));
  assert.ok(runs.denied().includes('Read(~/.chip/**)'));
  const run = { steps: [] };
  runs.readEvent(run, { type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Read', input: { file_path: `${FOLDER}/CLAUDE.md` } }] } });
  assert.equal(run.steps.length, 1);
  assert.ok(!holds(JSON.stringify(run)));
});

test('the second review refuses to send it, and the other model is never started', () => {
  const marker = join(tmp, 'copilot-ran');
  chmodSync(put('bin/copilot', `#!/bin/sh\ntouch '${marker}'\necho ok\n`), 0o755);
  put('home/.claude/nda-terms.txt', 'zorblax\n');
  const plan = put('plan.md', `# Plan\n\nShip the page for ${NAME}.\n`);
  const script = fileURLToPath(new URL('../../scripts/second-review.mjs', import.meta.url));
  const r = spawnSync(process.execPath, [script, plan], { encoding: 'utf8', env: { ...process.env, HOME: env.CHIP_HOME, PATH: `${join(tmp, 'bin')}:${process.env.PATH}`, GH_TOKEN: 'none' } });
  assert.equal(r.status, 2, r.stderr);
  assert.match(r.stderr, /refused, nothing sent/);
  assert.ok(!holds(r.stderr));
  assert.equal(existsSync(marker), false);
});

test('a session naming the client is not shown in BELLA: its title, steps, report and parent', async () => {
  const { sessionTasks } = await import('../lib/lanes.mjs');
  const now = Date.parse('2026-11-30T12:00:00Z');
  const repo = join(tmp, 'repo');
  mkdirSync(repo);
  const use = (items) => JSON.stringify({ message: { content: [{ type: 'tool_use', name: 'mcp__ccd_turn__update_plan', input: { items } }] } });
  const rec = (id, o) => {
    put(`sessions/a/b/local_${id}.json`, JSON.stringify({ sessionId: `local_${id}`, cliSessionId: id, cwd: repo, title: `Task ${id}`, lastActivityAt: now - 36e5, createdAt: now - 72e5, isArchived: false, ...o }));
    put(`transcripts/p/${id}.jsonl`, use([{ content: id === 'shown' ? `Read the ${NAME} notes` : 'Step', status: 'in_progress' }]));
  };
  rec('shown', { spawnedFrom: { sessionId: 'local_x', name: `${NAME} lead` }, turnWrapUp: { description: `Drew the ${NAME} pages.` }, postTurnSummary: { status_category: 'blocked', status_detail: 'Waiting', needs_action: `Ask ${NAME}` } });
  rec('named', { title: 'sample.client pages' });
  const got = sessionTasks([{ repo, short: 'CHIP' }], now, { dir: join(tmp, 'sessions'), transcripts: join(tmp, 'transcripts'), terms: ['zorblax'] });
  assert.deepEqual(got.map((s) => s.title), ['Task shown']);
  assert.ok(!holds(JSON.stringify(got)), JSON.stringify(got));
  assert.equal(got[0].steps[0].text, 'A step CHIP keeps private');
});

test('nothing is private once no client is private', () => {
  rmSync(env.CHIP_CLIENTS_DIR, { recursive: true });
  assert.equal(records.privateTest()(`about ${NAME}`), null);
});
