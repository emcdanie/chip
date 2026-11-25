#!/usr/bin/env node
// Claude Code PostToolUse hook (Edit, Write, MultiEdit): checks the file just written in app/src against the on-system
// guard, and blocks (exit 2, message back to the agent) on any NEW off-system construct. Reads the hook JSON on stdin.
// Wired in .claude/settings.json. Silent when the file is outside app/src or clean.
import { spawnSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
let raw = '';
for await (const c of process.stdin) raw += c;
let file = '';
try { file = JSON.parse(raw)?.tool_input?.file_path ?? ''; } catch { process.exit(0); }
if (!file) process.exit(0);
const r = spawnSync(process.execPath, [join(ROOT, 'scripts/on-system-guard.mjs'), '--file', file], { cwd: ROOT, encoding: 'utf8' });
if (r.status !== 0) {
  process.stderr.write(`${r.stderr || r.stdout}`.trim() + '\n');
  process.exit(2);
}
