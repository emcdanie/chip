// A run explains itself (click test 26 Nov): why it stopped and what to do, in plain words; Needs you can answer it;
// Stop works while it starts and during the gate. A throwaway BELLA and a stand-in Claude: nothing paid.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const tmp = mkdtempSync(join(tmpdir(), 'chip-errors-'));
const bella = join(tmp, 'bella-parts');
const put = (rel, text) => (mkdirSync(join(bella, rel, '..'), { recursive: true }), writeFileSync(join(bella, rel), text));
put('tokens/bella.css', ':root {}\n');
put('src/components/NavItem/NavItem.tsx', '\n');
put('src/components/ListRow/ListRow.tsx', 'statusBar\n');
put('src/components/TaskCard/TaskCard.tsx', 'onOpen\n');
put('.gitignore', 'node_modules\n');
mkdirSync(join(bella, 'node_modules/.bin'), { recursive: true });
writeFileSync(join(bella, 'node_modules/.bin/wait-on'), '#!/bin/sh\nexit 0\n');
chmodSync(join(bella, 'node_modules/.bin/wait-on'), 0o755);
const g = (...a) => execFileSync('git', ['-C', bella, ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
execFileSync('git', ['init', '-q', '-b', 'chip/parts-dev', bella]);
g('config', 'user.email', 'test@example.invalid');
g('config', 'user.name', 'test');
g('add', '.');
g('commit', '-qm', 'start');
// the gate hook: says it started, then hangs until it is stopped (a marker would show it ran to the end)
const gateStarted = join(tmp, 'gate-started');
const gateFinished = join(tmp, 'gate-finished');
writeFileSync(join(bella, '.git/hooks/pre-commit'), `#!/bin/sh\ntouch '${gateStarted}'\nsleep 30\ntouch '${gateFinished}'\n`);
chmodSync(join(bella, '.git/hooks/pre-commit'), 0o755);

const calls = join(tmp, 'claude-calls');
const fake = join(tmp, 'claude');
writeFileSync(
  fake,
  `#!/usr/bin/env node
const fs = require('node:fs');
const args = process.argv.slice(2);
if (args[0] === 'auth') { console.log(JSON.stringify({ loggedIn: true, authMethod: 'test' })); process.exit(0); }
fs.appendFileSync('${calls}', 'x');
if (/hit the limit/.test(args[1])) console.log(JSON.stringify({ type: 'result', is_error: true, result: "You've hit your limit · resets 3pm (Europe/Madrid)" }));
else { fs.writeFileSync('tokens/bella.css', ':root { --a: 1px; }\\n'); console.log(JSON.stringify({ type: 'result', result: 'One token.', total_cost_usd: 0 })); }
`,
);
chmodSync(fake, 0o755);

Object.assign(process.env, { BELLA_DIR: bella, BELLA_PROPOSAL_BASE: 'chip/parts-dev', CHIP_CLAUDE_BIN: fake, CHIP_PROGRESS_DIR: tmp, CHIP_ACTIONS_FILE: join(tmp, 'actions.jsonl') });
const { startRun, getRun, stopRun, keepRun } = await import('../lib/runs.mjs');
const { DATA_DIR } = await import('../lib/config.mjs');
const { portBusy } = await import('../lib/review.mjs');
const { plainError, runReason, said } = await import('../lib/plain-error.mjs');
const { decisionOf } = await import('../../app/src/pages/workModel.js');
const { runAnswers } = await import('../../app/src/pages/needsYouModel.js');

const made = [];
after(() => {
  rmSync(tmp, { recursive: true, force: true });
  for (const id of made) for (const ext of ['json', 'md']) rmSync(join(DATA_DIR, 'runs', `${id}.${ext}`), { force: true });
});
const until = async (id, done, ms = 20_000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (done(getRun(id))) return getRun(id);
    await new Promise((d) => setTimeout(d, 50));
  }
  throw new Error(`timed out; last status ${getRun(id).status} ${getRun(id).error ?? ''}`);
};
const ended = (r) => !['starting', 'running', 'gate'].includes(r.status);
const start = async (brief, title) => {
  const r = await startRun({ brief, title, approved: true });
  made.push(r.id);
  return r;
};

test('CHIP’s own refusals reach the page as written, never "no plain word"', () => {
  const p = plainError(said('Another run is still going. Stop it, then try again.'), { log: false });
  assert.equal(p.text, 'Another run is still going. Stop it, then try again.');
  assert.throws(() => stopRun('nope'), /already ended/);
  assert.throws(() => keepRun('nope'), (e) => e.said && /gate passed/.test(e.message));
});

test('each way a run stops has its reason and what to do', () => {
  const limit = runReason('Claude stopped: Claude AI usage limit reached|1795789200', { claude: true });
  assert.match(limit.error, /usage limit is reached; it resets at \d\d:\d\d/);
  assert.match(limit.todo, /after the limit resets/);
  assert.match(runReason('Claude Code exited 1: API Error: 529 overloaded').error, /busy/);
  assert.match(runReason('Claude Code is not signed in.').todo, /claude \/login/);
  assert.match(runReason('x', { checks: [{ name: 'Port 6006 free' }] }).todo, /Stop the Storybook/);
  const gate = runReason('refused', { gate: { out: 'pre-commit: npm run gate failed\nnetwork 401', log: 'Test Suites: 2 failed' } });
  assert.equal(gate.error, 'BELLA’s gate refused the commit: 2 story tests failed');
  assert.match(runReason('refused', { gate: { out: 'pre-commit: NDA term in staged lines (x). Commit blocked.' } }).error, /private-word scan/);
  const odd = runReason('fatal: xyzzy', { step: 'Making its copy' });
  assert.match(odd.error, /Making its copy/);
  assert.ok(!odd.error.includes('xyzzy') && odd.todo);
});

test('a usage limit is said on the run’s record', async (t) => {
  if (await portBusy(6006)) return t.skip('port 6006 is busy, so a run cannot start here');
  const r = await start('Please hit the limit now.', 'Limit test');
  const run = await until(r.id, ended);
  assert.equal(run.error, 'Claude’s usage limit is reached; it resets 3pm (Europe/Madrid)');
  assert.match(run.todo, /after the limit resets/);
  assert.ok(existsSync(calls), 'the stand-in was the Claude that ran');
});

test('Stop while the run is starting: it ends, and no agent is called', async (t) => {
  if (await portBusy(6006)) return t.skip('port 6006 is busy, so a run cannot start here');
  const before = existsSync(calls) ? readFileSync(calls, 'utf8') : '';
  const r = await start('Please write a change to one token.', 'Stop at start');
  assert.equal(getRun(r.id).status, 'starting');
  stopRun(r.id);
  const run = await until(r.id, ended);
  assert.equal(run.error, 'Stopped by a maintainer');
  assert.equal(existsSync(calls) ? readFileSync(calls, 'utf8') : '', before);
});

test('Stop during the gate: the hook is ended and nothing is kept', async (t) => {
  if (await portBusy(6006)) return t.skip('port 6006 is busy, so a run cannot start here');
  const r = await start('Please write a change to one token.', 'Stop at gate');
  await until(r.id, (x) => x.status === 'gate' && existsSync(gateStarted));
  const at = Date.now();
  stopRun(r.id);
  const run = await until(r.id, ended, 10_000);
  assert.ok(Date.now() - at < 10_000);
  assert.equal(run.status, 'failed');
  assert.equal(run.error, 'Stopped by a maintainer');
  assert.ok(!existsSync(gateFinished));
  assert.equal(g('branch', '--list', run.branch), '', 'no branch is left');
});

test('Needs you answers a failed run without Accept, and a passed one with keep or undo', () => {
  const failed = { id: 'r', kind: 'run', title: 'Fill a11y', status: 'Failed', runBrief: 'b', todo: 'Run it again', progress: { now: 'Claude’s usage limit is reached' } };
  const a = runAnswers(failed, decisionOf(failed));
  assert.deepEqual([a.no.label, a.yes.label], ['No, close it', 'Yes, run it again']);
  assert.match(a.why, /usage limit/);
  assert.equal(a.todo, 'Run it again');
  assert.doesNotMatch(`${a.yes.label} ${a.no.label} ${a.helper}`, /accept|keep it/i);
  const passed = { id: 'p', kind: 'run', title: 'Fill a11y', status: 'Your Accept' };
  const b = runAnswers(passed, decisionOf(passed));
  assert.deepEqual([b.no.call.post, b.yes.call.post], ['/runs/p/undo', '/runs/p/keep']);
  assert.equal(runAnswers({ kind: 'need' }, {}), null);
});
