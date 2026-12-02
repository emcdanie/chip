// One run start to end with test doubles (26 Nov 2026): a throwaway BELLA in a temporary folder, a stand-in for the
// Claude command that streams two tool uses, and a gate hook that only writes its log. No model is called, nothing is
// paid, no real BELLA is touched. Proves the live line, a run that changes nothing, and a scratch file left out.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, unlinkSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const tmp = mkdtempSync(join(tmpdir(), 'chip-live-'));
const bella = join(tmp, 'bella-parts');
const put = (rel, text) => {
  mkdirSync(join(bella, rel, '..'), { recursive: true });
  writeFileSync(join(bella, rel), text);
};
put('tokens/bella.css', ':root {}\n');
put('src/components/NavItem/NavItem.tsx', '\n');
put('src/components/ListRow/ListRow.tsx', 'statusBar\n');
put('src/components/TaskCard/TaskCard.tsx', 'onOpen\n');
put('.gitignore', 'node_modules\n');
mkdirSync(join(bella, 'node_modules'));
const g = (...a) => execFileSync('git', ['-C', bella, ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
execFileSync('git', ['init', '-q', '-b', 'chip/parts-dev', bella]);
g('config', 'user.email', 'test@example.invalid');
g('config', 'user.name', 'test');
g('add', '.');
g('commit', '-qm', 'start');
writeFileSync(join(bella, '.git/hooks/pre-commit'), '#!/bin/sh\necho "PASS browser: chromium src/components/Tag/Tag.stories.tsx" > "$(git rev-parse --absolute-git-dir)/pre-commit-gate.log"\n');
chmodSync(join(bella, '.git/hooks/pre-commit'), 0o755);

// the stand-in: signed in; on -p it reads the brief, reads a file, waits, then either changes nothing or writes files
const fake = join(tmp, 'claude');
writeFileSync(
  fake,
  `#!/usr/bin/env node
const fs = require('node:fs');
const args = process.argv.slice(2);
if (args[0] === 'auth') { console.log(JSON.stringify({ loggedIn: true, authMethod: 'test' })); process.exit(0); }
const say = (m) => console.log(JSON.stringify(m));
say({ type: 'system', subtype: 'init' });
setTimeout(() => say({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Read', input: { file_path: process.cwd() + '/tokens/bella.css' } }] } }), 200);
setTimeout(() => {
  if (/write a change/.test(args[1])) {
    fs.mkdirSync('scripts', { recursive: true });
    fs.writeFileSync('scripts/_scratch-ratios.mjs', 'x');
    fs.writeFileSync('tokens/bella.css', ':root { --a: 1px; }\\n');
    say({ type: 'result', result: 'tokens/bella.css: one token.', total_cost_usd: 0 });
  } else say({ type: 'result', result: 'I changed no files. Nothing here sets a colour.', total_cost_usd: 0 });
}, 1500);
`,
);
chmodSync(fake, 0o755);

process.env.BELLA_DIR = bella;
process.env.BELLA_PROPOSAL_BASE = 'chip/parts-dev';
process.env.CHIP_CLAUDE_BIN = fake;
process.env.CHIP_PROGRESS_DIR = tmp;
process.env.CHIP_ACTIONS_FILE = join(tmp, 'actions.jsonl');
const { startRun, getRun } = await import('../lib/runs.mjs');
const { DATA_DIR } = await import('../lib/config.mjs');
const { portBusy } = await import('../lib/review.mjs');

const made = [];
after(() => {
  rmSync(tmp, { recursive: true, force: true });
  for (const id of made) for (const ext of ['json', 'md']) if (existsSync(join(DATA_DIR, 'runs', `${id}.${ext}`))) unlinkSync(join(DATA_DIR, 'runs', `${id}.${ext}`));
});

const until = async (id, test, ms = 20_000) => {
  const seen = [];
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const r = getRun(id);
    if (r.now && seen.at(-1) !== r.now) seen.push(r.now);
    if (test(r)) return { run: r, seen };
    await new Promise((d) => setTimeout(d, 50));
  }
  throw new Error(`timed out; last status ${getRun(id).status} ${getRun(id).error ?? ''}`);
};
const ended = (r) => !['starting', 'running', 'gate'].includes(r.status);

test('a run says what it is doing while it works, and ends as nothing to change', async (t) => {
  if (await portBusy(6006)) return t.skip('port 6006 is busy, so a run cannot start here');
  const r = await startRun({ brief: 'Look for colours and change nothing.', title: 'Live test', approved: true });
  made.push(r.id);
  const { run, seen } = await until(r.id, ended);
  assert.equal(run.status, 'nochange', run.error ?? '');
  assert.deepEqual(seen.filter((w) => /Reading/.test(w)), ['Reading the brief', 'Reading bella.css']);
  assert.equal(run.now, null);
  assert.equal(g('branch', '--list', run.branch), '', 'its empty branch is gone');
});

test('a run commits its change through the hook and leaves its scratch file out', async (t) => {
  if (await portBusy(6006)) return t.skip('port 6006 is busy, so a run cannot start here');
  const r = await startRun({ brief: 'Please write a change to one token.', title: 'Scratch test', approved: true });
  made.push(r.id);
  const { run } = await until(r.id, ended);
  assert.equal(run.status, 'passed', run.error ?? '');
  assert.deepEqual(run.files, ['tokens/bella.css']);
  assert.deepEqual(run.leftOut, ['scripts/_scratch-ratios.mjs']);
  assert.equal(g('show', '--name-only', '--format=', run.branch), 'tokens/bella.css');
});
