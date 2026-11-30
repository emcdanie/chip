#!/usr/bin/env node
// Fails when what is staged for commit carries a private client's name or folder, from the client records outside CHIP's
// folder (server/lib/client-records.mjs). It reads the added lines and the paths of staged files, and the message file
// when one is given, and never prints what it matched. Exit 0: clean. 1: found. 2: it could not check, so do not commit.
//   node scripts/private-client-guard.mjs            from .git/hooks/pre-commit
//   node scripts/private-client-guard.mjs "$1"       from .git/hooks/commit-msg
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { privateMatcher, readRegistry } from '../server/lib/client-records.mjs';

const stop = (code, line) => {
  console.error(`private-client-guard: ${line}`);
  process.exit(code);
};
const git = (...args) => execFileSync('git', ['--literal-pathspecs', ...args], { encoding: 'utf8', maxBuffer: 256 << 20, stdio: ['ignore', 'pipe', 'ignore'] });

try {
  const { clients, damaged } = readRegistry();
  if (damaged) stop(2, `${damaged} client record(s) can’t be read, so nothing was checked. Remove the damaged record or add the client again.`);
  const secret = clients.filter((c) => c.private);
  if (!secret.length) process.exit(0);
  const matches = privateMatcher(secret);
  const found = [];
  const message = process.argv[2];
  if (message) {
    // git's own comment lines are not part of the message
    if (matches(readFileSync(message, 'utf8').split('\n').filter((l) => !l.startsWith('#')).join('\n'))) found.push('the commit message');
  } else {
    // a rename counts as a new file, so everything under a new name is read
    const files = git('diff', '--cached', '--no-renames', '--name-only', '--diff-filter=ACMT', '-z').split('\0').filter(Boolean);
    files.forEach((file, i) => {
      const named = matches(file);
      const label = named ? `staged file ${i + 1} of ${files.length} (its path)` : file;
      if (named) found.push(label);
      // the added lines only, each hunk as one text, binary files read as text
      const diff = git('diff', '--cached', '--no-renames', '--no-color', '--no-ext-diff', '--no-textconv', '--text', '-U0', '--', file);
      const added = [];
      let inHunk = false;
      for (const line of diff.split('\n')) {
        if (line.startsWith('@@')) inHunk = true;
        else if (line.startsWith('diff --git')) inHunk = false;
        else if (inHunk && line.startsWith('+')) added.push(line.slice(1));
      }
      if (matches(added.join('\n')) && !named) found.push(label);
    });
  }
  if (found.length) stop(1, `blocked. A private client’s name or folder is in:\n  ${found.join('\n  ')}\nTake it out, stage again, then commit.`);
} catch (e) {
  // the error's message may hold a path: only its code is said
  stop(2, `could not check (${e.code ?? e.status ?? e.name}), so do not commit yet.`);
}
