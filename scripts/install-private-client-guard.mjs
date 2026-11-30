#!/usr/bin/env node
// npm run guard:install: has git run scripts/private-client-guard.mjs before every commit and on every commit message.
// It adds a marked block at the top of the pre-commit and commit-msg hooks, and makes a hook that is not there. What a
// hook already does stays as it is; running it again only rewrites its own block. It never edits a hook it can't safely
// add to (not a shell script, turned off, or kept among the project's own files), and says what to do instead.
import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const START = '# >>> private-client-guard (npm run guard:install)';
const END = '# <<< private-client-guard';
const stop = (line) => {
  console.error(`guard:install: ${line}`);
  process.exit(1);
};
const git = (...args) => execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const quoted = (s) => `'${s.replace(/'/g, "'\\''")}'`;

let top, common, hooks;
try {
  top = resolve(git('rev-parse', '--show-toplevel'));
  common = resolve(git('rev-parse', '--git-common-dir'));
  hooks = resolve(git('rev-parse', '--git-path', 'hooks'));
} catch {
  stop('run it inside a git checkout.');
}
const under = (p, dir) => p === dir || p.startsWith(dir + sep);
if (under(hooks, top) && !under(hooks, common)) stop('this checkout keeps its hooks among the project’s files (core.hooksPath). Add the two calls to those hooks by hand: node scripts/private-client-guard.mjs, and in commit-msg the same with "$1".');

// a branch without the script is still checked, by the copy this was installed from
const here = fileURLToPath(new URL('./private-client-guard.mjs', import.meta.url));
const block = (arg) => [
  START,
  'chip_guard="$(git rev-parse --show-toplevel)/scripts/private-client-guard.mjs"',
  `[ -f "$chip_guard" ] || chip_guard=${quoted(here)}`,
  `node "$chip_guard"${arg} || { echo "Commit stopped by the private client check. If its script is missing, run: npm run guard:install" >&2; exit 1; }`,
  END,
].join('\n');

// read both before writing either, so a refusal changes nothing
const plan = [['pre-commit', ''], ['commit-msg', ' "$1"']].map(([name, arg]) => {
  const file = join(hooks, name);
  if (!existsSync(file)) return { name, file, text: `#!/bin/sh\n${block(arg)}\n`, how: 'made' };
  const old = readFileSync(file, 'utf8');
  const [first, ...rest] = old.split('\n');
  if (!/^#!.*[\/ ](ba|da|z|k)?sh(\s|$)/.test(first)) stop(`${name} is not a shell script, so nothing was changed. Add this call to it by hand: node scripts/private-client-guard.mjs${arg}`);
  if (!(statSync(file).mode & 0o111)) stop(`${name} is there but turned off (not executable), so nothing was changed. Turn it on or remove it, then run this again.`);
  const body = rest.join('\n');
  const from = body.indexOf(START);
  const to = body.indexOf(END);
  const others = from >= 0 && to > from ? body.slice(0, from) + body.slice(to + END.length).replace(/^\n/, '') : body;
  const text = `${first}\n${block(arg)}\n${others}`;
  return { name, file, text, how: text === old ? 'already there' : from >= 0 ? 'brought up to date' : 'added to' };
});
mkdirSync(hooks, { recursive: true });
for (const p of plan) {
  if (p.how !== 'already there') {
    writeFileSync(p.file, p.text);
    chmodSync(p.file, p.how === 'made' ? 0o755 : statSync(p.file).mode);
  }
  console.log(`guard:install: ${p.name}: ${p.how}`);
}
