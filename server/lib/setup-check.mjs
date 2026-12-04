// The setup check (4 Dec 2026): one PASS or FAIL per link of her CHIP and BELLA setup (the MCP, the brain's facts,
// the file check, the gate, the rules, the start check, the skills, the Figma lint tools, CHIP itself). The check is
// a private script in ~/.claude/hooks; it saves its result beside the 2 Dec system map, and Processes' "Your setup"
// map reads it here, so every colour on that map comes from a run, never a guess.
import { existsSync, readFileSync } from 'node:fs';
import { execFile } from 'node:child_process';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { SCREENS_DIR } from './review-fixes.mjs';

const RESULT = join(SCREENS_DIR, '2026-12-02-system-map', 'setup-check.json');
const SCRIPT = join(homedir(), '.claude', 'hooks', 'setup-check.sh');

export function readSetupCheck(file = RESULT) {
  if (!existsSync(file)) return { ran: null, rows: [], canRun: existsSync(SCRIPT) };
  try {
    const c = JSON.parse(readFileSync(file, 'utf8'));
    const rows = (c.rows ?? []).filter((r) => r && typeof r.id === 'string').map((r) => ({ id: r.id, ok: r.ok === true, test: String(r.test ?? '') }));
    return { ran: c.ran ?? null, pass: rows.filter((r) => r.ok).length, fail: rows.filter((r) => !r.ok).length, rows, canRun: existsSync(SCRIPT) };
  } catch {
    return { ran: null, rows: [], canRun: existsSync(SCRIPT) };
  }
}

// one run at a time; the script only reads (it lists MCPs, runs BELLA's brain check and tests, reads git and the
// gate log, asks npm for a version) and writes its own result file
let running = null;
export function runSetupCheck() {
  if (!existsSync(SCRIPT)) return Promise.resolve(readSetupCheck());
  running ??= new Promise((done) => {
    execFile('/bin/zsh', ['-l', SCRIPT], { timeout: 120000 }, () => {
      running = null;
      done(readSetupCheck());
    });
  });
  return running;
}
