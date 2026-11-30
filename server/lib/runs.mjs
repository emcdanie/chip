// Runs (4 Nov): "Fix in a session" without a conversation. CHIP starts Claude
// Code headless (claude -p) with the brief already in it, in a temporary
// worktree of BELLA on a local chip/fix-run-* branch from the base, follows
// what it does, then commits the change through BELLA's own hook (NDA scan +
// the full gate). She reads an outcome: what Claude did, the diff, the gate's
// verdict, then Accept (keep the branch to merge) or Undo (delete it). Claude
// may edit and run the build in that worktree only; it never commits, pushes
// or merges, and her BELLA checkout is never touched.
import { modelSide, plainError, runReason, said } from './plain-error.mjs';
import { execFile, execFileSync, spawn } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { createServer } from 'node:net';
import { basename, join, resolve } from 'node:path';
import { CHIP_CLAUDE_BIN, CHIP_CLAUDE_MODEL, DATA_DIR, plainEnv } from './config.mjs';
import { BELLA } from './bella-work.mjs';
import { landFix } from './fixes.mjs';
import { BASE, prepare } from './checks.mjs';
import { PROGRESS_DIR } from './lanes.mjs';
import { logAction, portBusy, sh, strip, visualBlockers } from './review.mjs';
import { folderPath } from './folders.mjs';
import { gateLine, plainStep } from '../../app/src/runWords.js';
import { DRIFT_REFUSED, DRIFT_TODAY, QUESTION_REFUSED, changedNothing, isScratch, jobKey, questionBrief, settledJobs, settledSays, staleDriftBrief } from '../../app/src/runRules.js';
import { withFollowUp } from './run-questions.mjs';
import { runOther } from './other-agent.mjs';
import { blocked } from './outbound.mjs';
import { capProblem, state as openrouterState } from './openrouter-settings.mjs';
import { mayWrite } from './limited-tools.mjs';
import { labelOf, placeOf, runModels } from './run-models.mjs';
import { clientsRoot, privateInFiles, privateRefusal, privateTest } from './client-records.mjs';

const RUNS_DIR = join(DATA_DIR, 'runs');
const RUN_MS = 20 * 60 * 1000;
const git = (args, cwd = BELLA) => execFileSync('git', ['-C', cwd, '--no-optional-locks', ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const hasBranch = (b) => !!git(['branch', '--list', b]).trim();
const runs = new Map(); // id -> run

const ACTIVE = ['starting', 'running', 'gate'];

/* Feedback and sense of time (23 Nov): a run records when it started, when it ended, how long it took and how many
   steps it made, so the page can say "2 of 4, 2:41 so far, usually 4 to 7 min" and a finished run says how it ended.
   Stamped the first time a run is saved outside the active states; never changed after. */
export function stamp(run, now = new Date()) {
  if (ACTIVE.includes(run.status) || run.endedAt) return run;
  run.endedAt = now.toISOString();
  run.durationMs = run.startedAt ? Math.max(0, now - Date.parse(run.startedAt)) : null;
  run.stepCount = (run.steps ?? []).length;
  return run;
}

/* How long runs of one kind usually take, from the passed ones (their saved durations). A range from three runs,
   a countdown only from five (feedback plan 23 Nov: three finished runs are too few for a promise). */
export function usualRange(list) {
  const ms = list.filter((r) => r.status === 'passed' || r.status === 'kept').map((r) => r.durationMs).filter((n) => Number.isFinite(n) && n > 0).sort((a, b) => a - b);
  if (ms.length < 3) return { n: ms.length, minMs: null, maxMs: null, countdown: false };
  return { n: ms.length, minMs: ms[0], maxMs: ms[ms.length - 1], countdown: ms.length >= 5 };
}

// kept in data/runs/<id>.json, so Accept and Undo outlive a restart
const save = (run) => {
  stamp(run);
  try {
    mkdirSync(RUNS_DIR, { recursive: true });
    writeFileSync(join(RUNS_DIR, `${run.id}.json`), JSON.stringify(public_(run), null, 2));
  } catch {}
};
if (existsSync(RUNS_DIR)) {
  for (const f of readdirSync(RUNS_DIR).filter((x) => x.endsWith('.json')).sort()) {
    try {
      const r = JSON.parse(readFileSync(join(RUNS_DIR, f), 'utf8'));
      if (ACTIVE.includes(r.status)) Object.assign(r, { status: 'failed', step: null, error: 'CHIP restarted while this run was going', todo: 'Run it again' });
      // runs saved before the end time was recorded: the last finished step is the best honest end
      if (!ACTIVE.includes(r.status) && !r.endedAt) {
        const last = r.steps?.at(-1)?.endedAt;
        if (last) stamp(r, new Date(last));
      }
      runs.set(r.id, r);
    } catch {}
  }
}

// the tools Claude may use in the worktree: read, edit, build, BELLA's scripts
const ALLOW = ['Read', 'Edit', 'Write', 'Glob', 'Grep', 'Bash(npm run build)', 'Bash(npm run build:*)', 'Bash(node scripts/*)', 'Bash(npx tsc:*)', 'Bash(npm run typecheck:*)', 'Bash(npm run lint:*)', 'Bash(git diff:*)', 'Bash(git status:*)', 'Bash(ls:*)'];
const DENY = ['Bash(git commit:*)', 'Bash(git push:*)', 'Bash(git merge:*)', 'Bash(git checkout:*)', 'Bash(git reset:*)', 'Bash(rm:*)', 'WebFetch', 'WebSearch'];

// and never CHIP's client records, wherever they are kept
export const denied = () => [...DENY, `Read(/${clientsRoot()}/**)`, 'Read(~/.chip/**)'];
// what a run keeps of the agent's words, when they name a private client
const HELD = 'CHIP held this back: it names a private client';

/** Why a run may not start on this checkout (its agent could open a file naming a private client), or null. */
export function privateFilesProblem(dir) {
  const found = privateInFiles(dir);
  if (!found) return null;
  const { why, fix } = privateRefusal(found.hit);
  return found.hit.kind === 'unreadable' ? { error: why, todo: fix, otherModel: false }
    : { error: `${found.file ?? 'A file path in BELLA'} holds a private client’s ${found.hit.kind === 'folder' ? 'folder path' : 'name'}, so no model was called`, todo: 'Take it out of BELLA, or if it is an everyday word, remove that client and add it under a more exact name, then run again', otherModel: false };
}

/** Is Claude Code installed and signed in? { ok, why?, fix? } */
export function claudeReady() {
  try {
    const s = JSON.parse(execFileSync(CHIP_CLAUDE_BIN, ['auth', 'status'], { encoding: 'utf8', timeout: 15000, stdio: ['ignore', 'pipe', 'pipe'] }));
    return s.loggedIn ? { ok: true, how: s.authMethod } : { ok: false, why: 'Claude Code is not signed in.', fix: 'claude /login' };
  } catch (e) {
    if (e.code === 'ENOENT') return { ok: false, why: `The ${CHIP_CLAUDE_BIN} command is not installed.`, fix: 'npm install -g @anthropic-ai/claude-code' };
    return { ok: false, why: 'Claude Code did not answer when CHIP asked if it is signed in.', fix: 'claude /login' };
  }
}

/* A run works on the one BELLA (coordinator, 22 Nov: a run on the old bella-chip-theme checkout failed at its
   gate): bella-parts on chip/parts-dev, never bella-chip-theme or ~/DEV/bella. Returns why not, or null. */
export const RUN_BELLA = { dir: 'bella-parts', branch: 'chip/parts-dev' };
export function runBellaProblem({ dir, base }) {
  const name = basename(String(dir ?? ''));
  if (name !== RUN_BELLA.dir) return `Runs work on ${RUN_BELLA.dir}, not ${name || 'no checkout'} (${dir})`;
  if (base !== RUN_BELLA.branch) return `Runs branch from ${RUN_BELLA.branch}, not ${base}`;
  return null;
}
const realBella = () => {
  try {
    return realpathSync(BELLA);
  } catch {
    return BELLA;
  }
};

/* A run's gate uses bella-parts' own installed packages. The one allowed exception, documented here: since 19 Nov
   bella-parts/node_modules is a symlink to bella-chip-theme/node_modules (one install for both checkouts), so a run's
   packages may resolve there and nowhere else. Anything else (a different checkout, another folder) stops the run
   before the model is called. Returns why not, or null. `bella` is a parameter for the test. */
export const PACKAGES_EXCEPTION = join(folderPath('theme'), 'node_modules');
export function packagesProblem(bella = BELLA, exception = PACKAGES_EXCEPTION) {
  try {
    const real = realpathSync(join(bella, 'node_modules'));
    const own = realpathSync(bella);
    if (real.startsWith(`${own}/`) || real === realpathSync(exception)) return null;
    return `A run's packages come from ${real}, not bella-parts (the only allowed link is ${exception})`;
  } catch (e) {
    return `bella-parts has no readable node_modules (${e.code ?? e.message}): run npm ci there`;
  }
}

/* "Gate ready": the gate's harness checked without the model, so a paid run cannot fail for a harness reason (22 Nov:
   every run died in the Storybook step because CHIP's FORCE_COLOR=1 coloured the commit hook's port number). Quick: BELLA
   and packages, Claude signed in, the visual audit's port free, the hook's port capture giving a bare number in CHIP's
   own environment, and wait-on reaching a listener on that port. deep: also an empty commit through the full gate in
   a throwaway worktree (minutes). Nothing is pushed, and the branch and worktree are removed. */
export async function gateReady({ deep = false, claude: needsClaude = true } = {}) {
  const checks = [];
  const add = (name, ok, detail) => checks.push({ name, ok: !!ok, detail });
  const wrong = runBellaProblem({ dir: realBella(), base: BASE });
  add('BELLA checkout', !wrong, wrong ?? `${basename(realBella())} on ${BASE}`);
  const pk = packagesProblem();
  add('Packages', !pk, pk ?? 'bella-parts’ own (through the one allowed link)');
  if (needsClaude) {
    const ready = claudeReady();
    add('Claude Code signed in', ready.ok, ready.ok ? ready.how : ready.why);
  }
  const busy = await portBusy(6006);
  add('Port 6006 free', !busy, busy ? 'a Storybook is running there' : 'free');
  // the hook's own port capture, in CHIP's own environment
  let raw = null;
  try {
    // a main checkout answers ".git", a worktree an absolute path: both are read from BELLA
    const hook = readFileSync(resolve(BELLA, git(['rev-parse', '--git-common-dir']).trim(), 'hooks', 'pre-commit'), 'utf8');
    const line = hook.match(/^BELLA_SB_PORT=\$\(.*\)$/m)?.[0];
    if (!line) add('Gate port', true, 'the hook does not capture a port');
    else {
      const r = await sh('sh', ['-c', `${line}; printf %s "$BELLA_SB_PORT"`], BELLA);
      raw = r.out.trim();
      add('Gate port', /^\d+$/.test(raw), /^\d+$/.test(raw) ? `a bare number (${raw})` : `not a number: ${JSON.stringify(raw)}`);
    }
  } catch (e) {
    add('Gate port', false, `the commit hook could not be read: ${e.message}`);
  }
  // wait-on, as the gate calls it, against a listener on that port
  if (/^\d+$/.test(raw ?? '')) {
    const srv = createServer();
    await new Promise((done) => srv.listen(Number(raw), '127.0.0.1', done).on('error', done));
    const w = await sh('sh', ['-c', 'node_modules/.bin/wait-on tcp:127.0.0.1:${BELLA_SB_PORT:-6006} -t 8000'], BELLA, { BELLA_SB_PORT: raw });
    srv.close();
    add('wait-on', w.code === 0, w.code === 0 ? 'reaches the port' : strip(w.out).trim().split('\n').at(-1));
  }
  if (deep && checks.every((c) => c.ok)) {
    const branch = `chip/gate-ready-${Date.now().toString(36)}`;
    const dir = join(tmpdir(), 'chip-runs', branch.replace(/\//g, '__'));
    mkdirSync(join(tmpdir(), 'chip-runs'), { recursive: true });
    try {
      prepare(dir, { branch, withStaged: false });
      const cm = await sh('git', ['-C', dir, 'commit', '-q', '--allow-empty', '-m', 'gate ready: no change'], dir);
      add('Full gate on an empty commit', cm.code === 0, cm.code === 0 ? 'green' : strip(cm.out).trim().split('\n').slice(-3).join(' | '));
    } catch (e) {
      add('Full gate on an empty commit', false, e.message);
    } finally {
      try {
        if (lstatSync(join(dir, 'node_modules')).isSymbolicLink()) unlinkSync(join(dir, 'node_modules'));
      } catch {}
      try {
        git(['worktree', 'remove', '--force', dir]);
      } catch {}
      try {
        git(['branch', '-D', branch]);
      } catch {}
    }
  }
  return { ok: checks.every((c) => c.ok), deep, checks };
}

const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'brief';
const public_ = ({ child, abort, ...r }) => r;

/* Open or closed (23 Nov 2026: Activity still listed runs "waiting for your Accept" that were long done, and failed
   runs a newer run had already replaced). A run asks her only while it is the newest of its kind and, if it passed,
   while its branch can still be kept. Anything else is closed, once, with the reason in plain words, so every list
   reads one answer. `probe(run)` reads BELLA: { branch, ahead, same, moved }, each null when git did not answer; a
   fact that was not measured never closes a run. */
const TERMINAL_FAIL = ['failed', 'login'];
/** Did she already answer this run's keep question? An entry of answers.json (the board's shape, { <card title>: { answers: [{ q, a }] } })
 *  whose question is about keeping, accepting, undoing or merging, answered after the run ended, on a card that names the
 *  same part or job (a word of four letters or more beyond the generic ones). Returns the day, or null. */
const GENERIC = new Set(['accept', 'undo', 'keep', 'merge', 'fix', 'run', 'the', 'and', 'with', 'from', 'that', 'this', 'start', 'make', 'check', 'drift', 'again', 'missing']);
const words = (t) => new Set(String(t ?? '').toLowerCase().match(/[a-z][a-z0-9]{3,}/g)?.filter((w) => !GENERIC.has(w)) ?? []);
export function answeredOn(run, answers) {
  const mine = words(run.title);
  const ended = Date.parse(run.endedAt ?? run.startedAt);
  for (const e of Array.isArray(answers) ? answers : []) {
    const sent = Date.parse(e?.sent);
    if (!(sent > ended) || !e.answers || typeof e.answers !== 'object' || e.answers.cards || e.answers.type) continue;
    for (const [key, v] of Object.entries(e.answers)) {
      const theirs = words(v?.title ?? key);
      if (![...mine].some((w) => theirs.has(w))) continue;
      if ((v?.answers ?? []).some((r) => r?.a && /\b(keep|accept|undo|merge)\b/i.test(r.q ?? ''))) return new Date(sent).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
    }
  }
  return null;
}
const STALE_FAIL_MS = 2 * 86400000;
export function closedWhy(run, all, probe, answers = null, now = Date.now()) {
  const newer = all.find((o) => o.id !== run.id && o.title === run.title && Date.parse(o.startedAt) > Date.parse(run.startedAt));
  if (TERMINAL_FAIL.includes(run.status)) {
    if (newer) return 'a newer run of the same job replaced it';
    // a stop nobody ran again within two days is history, not a request (24 Nov: a 21 Nov stop still sat in Now)
    const age = now - Date.parse(run.startedAt);
    return age > STALE_FAIL_MS ? `it stopped on ${new Date(run.startedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} and was not run again` : null;
  }
  if (run.status !== 'passed') return null;
  const said = answeredOn(run, answers);
  if (said) return `you answered it on ${said}`;
  // a passed run is replaced only by another try that also got somewhere; a newer failure leaves it open to Accept
  if (newer && !['failed', 'login', 'nochange', 'undone'].includes(newer.status)) return 'a newer run of the same job replaced it';
  const f = probe(run) ?? {};
  if (f.branch === false) return 'its branch is gone';
  if (f.ahead === 0) return 'BELLA already has its change';
  if (f.same === true) return 'BELLA already has its change';
  if (f.moved) return `BELLA changed ${f.moved} after this run began`;
  return null;
}
/** Closes every run that no longer asks anything of her (saved, so a restart reads the same). Returns how many it closed. */
export function settle(list, probe, answers = null, now = Date.now()) {
  let n = 0;
  for (const r of [...list].sort((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt)).reverse()) {
    const why = closedWhy(r, list, probe, answers, now);
    if (!why) continue;
    Object.assign(r, { status: 'closed', closedFrom: r.status, closedWhy: why, step: null });
    n++;
  }
  return n;
}
// what git says about a passed run's branch in BELLA; each answer null when BELLA did not answer
export const bellaProbe = (run, { base = BASE, dir = BELLA } = {}) => {
  const g = (args) => {
    try {
      return execFileSync('git', ['-C', dir, '--no-optional-locks', ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
    } catch {
      return null;
    }
  };
  if (!existsSync(dir) || g(['rev-parse', '--verify', '-q', base]) === null) return { branch: null, ahead: null, same: null, moved: null };
  if (g(['rev-parse', '--verify', '-q', `refs/heads/${run.branch}`]) === null) return { branch: false, ahead: null, same: null, moved: null };
  const ahead = g(['rev-list', '--count', `${base}..${run.branch}`]);
  const fork = g(['merge-base', base, run.branch]);
  const files = fork ? (g(['diff', '--name-only', fork, run.branch]) ?? '').split('\n').filter(Boolean) : [];
  const differs = files.length ? g(['diff', '--name-only', base, run.branch, '--', ...files]) : null;
  const movedFiles = fork && files.length ? (g(['diff', '--name-only', fork, base, '--', ...files]) ?? '').split('\n').filter(Boolean) : [];
  return {
    branch: true,
    ahead: ahead === null ? null : Number(ahead),
    same: differs === null ? null : differs === '',
    moved: movedFiles.length ? `${movedFiles[0].split('/').at(-1)}${movedFiles.length > 1 ? ` and ${movedFiles.length - 1} more` : ''}` : null,
  };
};
/* bellaProbe without holding the server (24 Nov: listRuns ran git synchronously inside every board read): the same facts,
   each git call its own process, the calls of one run side by side. */
const gitAsync = (dir, args) => new Promise((done) => execFile('git', ['-C', dir, '--no-optional-locks', ...args], { encoding: 'utf8', timeout: 8000 }, (e, out) => done(e ? null : out.trim())));
export async function bellaProbeAsync(run, { base = BASE, dir = BELLA } = {}) {
  if (!existsSync(dir) || (await gitAsync(dir, ['rev-parse', '--verify', '-q', base])) === null) return { branch: null, ahead: null, same: null, moved: null };
  if ((await gitAsync(dir, ['rev-parse', '--verify', '-q', `refs/heads/${run.branch}`])) === null) return { branch: false, ahead: null, same: null, moved: null };
  const [ahead, fork] = await Promise.all([gitAsync(dir, ['rev-list', '--count', `${base}..${run.branch}`]), gitAsync(dir, ['merge-base', base, run.branch])]);
  const files = fork ? ((await gitAsync(dir, ['diff', '--name-only', fork, run.branch])) ?? '').split('\n').filter(Boolean) : [];
  const [differs, moved] = files.length ? await Promise.all([gitAsync(dir, ['diff', '--name-only', base, run.branch, '--', ...files]), gitAsync(dir, ['diff', '--name-only', fork, base, '--', ...files])]) : [null, ''];
  const movedFiles = (moved ?? '').split('\n').filter(Boolean);
  return {
    branch: true,
    ahead: ahead === null ? null : Number(ahead),
    same: differs === null ? null : differs === '',
    moved: movedFiles.length ? `${movedFiles[0].split('/').at(-1)}${movedFiles.length > 1 ? ` and ${movedFiles.length - 1} more` : ''}` : null,
  };
}
const answersNow = () => {
  try {
    return JSON.parse(readFileSync(join(PROGRESS_DIR, 'answers.json'), 'utf8'));
  } catch {
    return null;
  }
};
const settleWith = (facts) => {
  const all = [...runs.values()];
  const before = new Map(all.map((r) => [r.id, r.status]));
  settle(all, (r) => facts.get(r.id) ?? null, answersNow());
  for (const r of all) if (r.status !== before.get(r.id)) save(r);
};
let settledAt = 0;
let settling = null;
// a list read never waits for BELLA: it answers from the runs as they stand and starts a settle in the background (at most
// every 10 s); what that settle closes shows on the next read. A closed run is saved, so it is never read again.
const settleNow = () => {
  if (settling || Date.now() - settledAt < 10_000) return;
  settledAt = Date.now();
  const passed = [...runs.values()].filter((r) => r.status === 'passed');
  const kept = [...runs.values()].filter((r) => r.status === 'kept');
  settling = Promise.all(passed.map(async (r) => [r.id, await bellaProbeAsync(r)]))
    .then((pairs) => settleWith(new Map(pairs)))
    .then(() => Promise.all(kept.map(async (r) => landed.set(r.id, await landedAsync(r)))))
    .catch(() => {})
    .finally(() => (settling = null));
};
// Accept settles first and waits for it (one run, on her click): it must never keep a run that has closed
const settleSync = () => {
  settledAt = Date.now();
  const facts = new Map([...runs.values()].filter((r) => r.status === 'passed').map((r) => [r.id, bellaProbe(r)]));
  settleWith(facts);
};
/* Is a kept run's change in BELLA yet (the checkout the counts read)? true, false, or undefined when git cannot say. */
const landed = new Map(); // id -> true | false | undefined
export async function landedAsync(run, { base = BASE, dir = BELLA } = {}) {
  const f = await bellaProbeAsync(run, { base, dir });
  if (f.ahead === 0 || f.same === true) return true;
  if (f.branch === true) return f.ahead === null ? undefined : false;
  // the branch is gone: only the commit itself being in the base says it landed
  return run.sha && (await gitAsync(dir, ['merge-base', '--is-ancestor', run.sha, base])) !== null ? true : undefined;
}
/* what a page reads: each record with its questions, whether a merge was asked for, and whether it landed */
const seen = () => {
  const all = [...runs.values()].map((r) => ({ ...public_(r), ...(r.status === 'kept' && landed.get(r.id) !== undefined ? { landed: landed.get(r.id) } : {}), ...(['failed', 'login'].includes(r.status) ? { otherModel: r.otherModel ?? modelSide(r.error) } : {}) }));
  return withFollowUp(all, answersNow());
};
export const getRun = (id) => {
  settleNow();
  return runs.has(id) ? seen().find((r) => r.id === id) : null;
};
export const listRuns = () => {
  settleNow();
  return seen().reverse();
};
/** What the header indicator reads: the runs going now, and how long runs usually take. */
export const runClock = () => ({ now: Date.now(), usual: usualRange([...runs.values()]), active: [...runs.values()].filter((r) => ACTIVE.includes(r.status) || r.after?.startedAt && !r.after.endedAt && !r.afterError && r.status === 'kept').map(public_) });

// one line per thing Claude does, in words
function stepOf(tool, most = 80) {
  const i = tool.input ?? {};
  const f = (p) => String(p ?? '').replace(/^.*?chip-runs\/[^/]+\//, '');
  if (tool.name === 'Edit' || tool.name === 'MultiEdit') return `Edited ${f(i.file_path)}`;
  if (tool.name === 'Write') return `Wrote ${f(i.file_path)}`;
  if (tool.name === 'Read') return `Read ${f(i.file_path)}`;
  if (tool.name === 'Bash') return `Ran ${String(i.command ?? '').slice(0, most)}`;
  if (tool.name === 'Grep' || tool.name === 'Glob') return `Searched for ${String(i.pattern ?? '').slice(0, 60)}`;
  return `Used ${tool.name}`;
}

/** POST /runs { brief, title?, approved } -> the run. One at a time: the gate needs port 6006.
 *  A run costs plan usage, so it starts only from its approved plan (click test 22 Nov: one
 *  click on Health started a paid run). The page's plan drawer (templates/RunPlan.jsx) is the
 *  one place that sends approved: true; anything else is refused before Claude is touched. */
/** Why this brief may not start, in words, or null: a question, a drift plan from before the drift fix, or a job whose
 *  last run changed nothing (unless `again` names such a run of the same job: Start again on its record). */
export function refusal(brief, list, again = null) {
  if (questionBrief(brief)) return { why: QUESTION_REFUSED };
  if (staleDriftBrief(brief)) return { why: DRIFT_REFUSED, open: DRIFT_TODAY };
  const done = settledJobs(list).get(jobKey(brief));
  const asked = again ? list.find((r) => r.id === again) : null;
  if (done && !(asked && changedNothing(asked) && jobKey(asked.brief) === jobKey(brief))) return { why: settledSays(done), settled: done.id };
  return null;
}
/** Why this brief may not go to this model, in words, or null. `local` and `ready`: what is installed and set up. */
export function modelProblem(model, brief, { local = [], ready = openrouterState().ready, listed = [], terms } = {}) {
  if (model === 'claude') return null;
  const place = placeOf(model);
  if (place === 'local') return local.includes(model) ? null : 'That model is not installed on this Mac, or Ollama is not running. Start Ollama, or pick another model.';
  if (place !== 'openrouter' || !listed.includes(model)) return 'CHIP has no model by that name. Pick one from the plan’s list.';
  if (!ready) return 'OpenRouter is not set up. Set it up in Connectors, with a spending cap, then approve the plan again.';
  const why = blocked(brief, { brief: true, ...(terms === undefined ? {} : { terms }) });
  return why ? `Not sent to OpenRouter: ${why}. Take it out of the brief, or run it on a model on this Mac.` : null;
}
export async function startRun({ brief, title, from, approved, dryRun = false, again = null, model = 'claude' }) {
  if (approved !== true) throw said('A run starts only from its approved plan. Open the plan, then Approve plan.');
  if (typeof brief !== 'string' || brief.trim().length < 10) throw said('There is no brief to run. Write what should change in the plan, then approve it.');
  // the brief is kept with the run and sent to a model: neither may carry a private client
  const priv = privateTest()([title, from, brief].filter(Boolean).join('\n'));
  if (priv) throw said(privateRefusal(priv).error, { refusal: true });
  const no = refusal(brief, [...runs.values()], again);
  if (no) throw Object.assign(new Error(no.why), { refusal: true, settled: no.settled, open: no.open });
  if (model !== 'claude') {
    const { models } = await runModels();
    const ids = (place) => models.filter((m) => m.place === place).map((m) => m.id);
    // the title goes out with the brief (the commit message stays here), so it is read too
    const cannot = modelProblem(model, `${title ?? ''}\n${brief}`, { local: ids('local'), listed: ids('openrouter') });
    if (cannot) throw said(cannot, { refusal: true });
    const noCap = placeOf(model) === 'openrouter' ? await capProblem() : null;
    if (noCap) throw said(noCap, { refusal: true });
  }
  const wrong = runBellaProblem({ dir: realBella(), base: BASE }) ?? packagesProblem();
  if (wrong) throw said(`The run did not start. ${wrong}. Fix that, then approve the plan again.`);
  const busy = [...runs.values()].find((r) => ACTIVE.includes(r.status));
  // said as a refusal, so the plan offers "See that run" (with its Stop)
  if (busy) throw said(`Another run is still going: “${busy.title}”. Only one runs at a time, because the gate needs port 6006. Wait for it or Stop it, then approve this plan again.`, { refusal: true, settled: busy.id });
  const at = new Date();
  const id = `${at.toISOString().slice(0, 10).replace(/-/g, '')}-${at.getTime().toString(36).slice(-5)}`;
  const name = title || brief.split('\n')[0].slice(0, 90);
  const branch = `chip/fix-run-${slug(name)}-${id.slice(-5)}`;
  const run = { id, title: name, from: from || 'a page', brief, branch, base: BASE, status: 'starting', step: 'Checking Claude Code is signed in', steps: [], startedAt: at.toISOString(), summary: null, diff: null, files: [], gate: null, error: null, cost: null, dryRun: !!dryRun, ...(again ? { again } : {}) };
  runs.set(id, run);
  mkdirSync(RUNS_DIR, { recursive: true });
  run.briefFile = join(RUNS_DIR, `${id}.md`);
  writeFileSync(run.briefFile, brief);
  // the interactive fallback: the same brief, typed into claude in BELLA
  run.terminal = `claude "$(cat '${run.briefFile}')"`;
  run.model = model;
  const ready = model === 'claude' ? claudeReady() : { ok: true };
  if (!ready.ok) {
    Object.assign(run, { status: 'login', step: null, error: ready.why.replace(/\.$/, ''), todo: `Run it on another model, or type ${ready.fix} in the terminal and run it again`, fix: ready.fix, otherModel: true });
    save(run);
    return public_(run);
  }
  if (await portBusy(6006)) {
    Object.assign(run, { status: 'failed', step: null, error: 'Port 6006 is in use (a Storybook is running), and the gate needs it', todo: 'Stop that Storybook, then run it again' });
    save(run);
    return public_(run);
  }
  go(run).catch((e) => (failed(run, e), save(run)));
  return public_(run);
}

/* How a run that stopped reads: her own Stop, or why it stopped and what to do. The raw words go to the server log. */
function failed(run, e, at = run.step) {
  plainError(e, { where: 'run' });
  const why = run.stopped ? { error: 'Stopped by a maintainer', todo: 'Run it again when you want it', otherModel: false } : e.why ?? runReason(e.message, { step: at, model: run.model, ...e.run });
  Object.assign(run, { status: 'failed', step: null, ...why });
}
/* Stop works at every step (click test 26 Nov): between two steps the run reads that she stopped it and goes no further. */
const unlessStopped = (run) => {
  if (run.stopped) throw new Error('Stopped by a maintainer');
};
const stopped = (message, run) => Object.assign(new Error(message), { run });

const step = (run, s) => {
  if (run.step) run.steps.push({ step: run.step, endedAt: new Date().toISOString() });
  run.step = s;
  run.now = null;
  run.lastStepAt = new Date().toISOString();
  save(run);
};
/* the live line: what the agent or the gate is doing now, in plain words (runWords.js) */
const doing = (run, words, at = new Date().toISOString()) => {
  run.now = words;
  run.lastStepAt = at;
};
/** One event of Claude's stream, onto the run: each tool use is a step, and the live line follows what it does. */
export function readEvent(run, m, at = new Date().toISOString()) {
  if (m?.type === 'system' && m.subtype === 'init') return doing(run, 'Reading the brief', at);
  if (m?.type !== 'assistant') return undefined;
  for (const c of m.message?.content ?? []) {
    if (c.type === 'tool_use' && privateTest()(JSON.stringify(c.input ?? {}))) {
      run.steps.push({ step: HELD, words: HELD, endedAt: at, claude: true });
      doing(run, HELD, at);
    } else if (c.type === 'tool_use') {
      // the words come from the whole event; the saved step stays the short record
      const words = plainStep(stepOf(c, Infinity));
      run.steps.push({ step: stepOf(c), words, endedAt: at, claude: true });
      doing(run, words, at);
    } else if (c.type === 'text' && String(c.text ?? '').trim()) doing(run, 'Writing up what it found', at);
    else if (c.type === 'thinking') doing(run, 'Thinking about what it read', at);
  }
  return undefined;
}

/** What a run changed in its worktree: { changed, left }. A new throwaway file (scratch script, backup, log) is deleted
 *  from the run's own temporary worktree and listed in `left`, so it is never committed. */
export function changedFiles(dir) {
  const lines = git(['status', '--porcelain', '--untracked-files=all'], dir).split('\n').filter(Boolean);
  const changed = [];
  const left = [];
  for (const l of lines) {
    const f = l.slice(3);
    if (f === 'node_modules' || f.startsWith('node_modules/') || f.startsWith('storybook-static')) continue;
    if (/^(\?\?|A )/.test(l) && isScratch(f)) {
      // staged by the agent or not, it is new here: out of the index and off the disk
      try {
        git(['rm', '--cached', '-q', '--ignore-unmatch', '--', f], dir);
      } catch {}
      rmSync(join(dir, f), { force: true });
      left.push(f);
    } else changed.push(f);
  }
  return { changed, left };
}

/** Files in a run's change that its model may not write. Claude's runs are not narrowed. */
export const outsideLimits = (model, changed) => ((model ?? 'claude') === 'claude' ? [] : changed.filter((f) => !mayWrite(f)));

async function go(run) {
  const dir = join(tmpdir(), 'chip-runs', run.branch.replace(/\//g, '__'));
  mkdirSync(join(tmpdir(), 'chip-runs'), { recursive: true });
  let ok = false;
  try {
    step(run, `Making ${run.branch} from ${BASE}`);
    prepare(dir, { branch: run.branch, withStaged: false });
    unlessStopped(run);
    const priv = privateFilesProblem(dir);
    if (priv) throw Object.assign(new Error(priv.error), { why: priv });
    // the gate's harness is checked before any model call: a run must not spend plan usage to find a broken harness
    step(run, 'Checking the gate is ready');
    const ready = await gateReady({ claude: (run.model ?? 'claude') === 'claude' });
    unlessStopped(run);
    const bad = ready.checks.filter((c) => !c.ok);
    if (!ready.ok) throw stopped(`The gate is not ready: ${bad.map((c) => `${c.name}: ${c.detail}`).join('; ')}`, { checks: bad });
    // a dry run (tests, the demo check) goes this far and stops before the paid model call
    if (run.dryRun) {
      step(run, null);
      run.status = 'dry';
      run.summary = `Dry run: the worktree ${run.branch} was made from ${BASE} in ${realBella()}; stopped before the model call.`;
      return;
    }
    step(run, 'The agent is working on the brief');
    run.status = 'running';
    const prompt = `${run.brief}\n\n---\nYou are running headless for CHIP. Nobody will answer questions while you work: decide, using AGENTS.md, unless the brief says a point is hers. You are in a fresh worktree of BELLA on the local branch ${run.branch}, made from ${BASE}. Make the change here. Run npm run build if you change tokens, contracts or anything generated. Name any throwaway script scripts/_scratch-<what>.mjs: CHIP deletes those before it commits. Do not commit, push, merge or switch branches: CHIP commits your change through BELLA's gate afterwards. If nothing needs changing, change nothing and say why in your first sentence. End with a short summary for Elleta: one line per file changed and why, then anything you could not do. If something is hers to decide, end with a section headed "Questions", one line each: "- PartName (Check): the question. Recommended: your answer (the reference that settles it)."`;
    const r = (run.model ?? 'claude') === 'claude' ? await claude(run, prompt, dir) : await other(run, dir);
    run.summary = r.summary && privateTest()(r.summary) ? `${HELD}.` : r.summary;
    run.cost = r.cost;
    unlessStopped(run);
    if (r.error) throw stopped(privateTest()(r.error) ? HELD : r.error, { claude: !!r.said });
    const { changed, left } = changedFiles(dir);
    if (left.length) run.leftOut = left;
    if (!changed.length) {
      step(run, null);
      run.status = 'nochange';
      return;
    }
    // the gate runs only after another model changed what it may write: nothing the gate would execute
    const odd = outsideLimits(run.model, changed);
    if (odd.length) throw stopped(`The change holds files this model may not write (${odd.join(', ')}), so the gate was not run`, {});
    git(['add', '--', ...changed], dir);
    run.files = changed;
    run.diff = git(['diff', '--cached'], dir).slice(0, 40000);
    step(run, 'Committing: BELLA’s hook runs the NDA scan and the full gate');
    run.status = 'gate';
    // the live line follows the gate's own log while BELLA's hook runs
    const logFile = join(git(['rev-parse', '--absolute-git-dir'], dir).trim(), 'pre-commit-gate.log');
    const watch = setInterval(() => {
      try {
        const w = gateLine(readFileSync(logFile, 'utf8').slice(-4000));
        if (w && w !== run.now) doing(run, w);
      } catch {}
    }, 2000);
    const cm = await sh('git', ['-C', dir, 'commit', '-q', '-m', `fix: ${run.title}\n\nMade by ${run.model && run.model !== 'claude' ? `the model ${labelOf(run.model)}` : 'Claude Code'} from a CHIP brief (headless), committed through BELLA's gate.`], dir, {}, { onStart: (gate) => (run.child = gate) }).finally(() => (clearInterval(watch), (run.child = null)));
    // a Stop that arrives after the commit landed is too late: the run passed, and Undo takes it back
    if (cm.code !== 0) {
      unlessStopped(run);
      // the hook writes its log in the worktree's own git dir (BELLA pre-commit, 19 Nov), not /tmp
      let log = cm.out;
      try {
        log = readFileSync(join(git(['rev-parse', '--absolute-git-dir'], dir).trim(), 'pre-commit-gate.log'), 'utf8');
      } catch {}
      const blockers = visualBlockers(dir, log, run.branch);
      run.gate = { passed: false, log: strip(cm.out).slice(-3000), blockers };
      throw stopped(blockers ? `The gate refused the commit: ${blockers.suites.join(', ')} no longer match their baselines` : 'BELLA’s gate refused the commit', { gate: { out: cm.out, log, suites: blockers?.suites } });
    }
    run.sha = git(['rev-parse', '--short', 'HEAD'], dir).trim();
    run.gate = { passed: true };
    step(run, null);
    run.status = 'passed';
    ok = true;
    logAction({ kind: 'run', title: run.title, branch: run.branch, sha: run.sha, base: BASE, files: changed, sentence: run.summary?.split('\n')[0] ?? '' });
  } catch (e) {
    const at = run.step;
    step(run, null);
    failed(run, e, at);
    logAction({ kind: 'run-failed', title: run.title, branch: run.branch, error: e.message });
  } finally {
    // the end state goes to disk too, or a restart reads a finished run as cut off
    // ("CHIP restarted while this run was going") and a passed one can't be accepted
    save(run);
    try {
      if (lstatSync(join(dir, 'node_modules')).isSymbolicLink()) unlinkSync(join(dir, 'node_modules'));
    } catch {}
    try {
      git(['worktree', 'remove', '--force', dir]);
    } catch {}
    if (!ok) {
      try {
        if (hasBranch(run.branch) && git(['rev-parse', run.branch]).trim() === git(['rev-parse', BASE]).trim()) git(['branch', '-D', run.branch]);
      } catch {}
    }
  }
}

// a model on this Mac or on OpenRouter, with CHIP's limited tools; each tool call becomes a step. Its prompt names
// nobody and no folder: it may leave this Mac.
async function other(run, cwd) {
  run.abort = new AbortController();
  const timer = setTimeout(() => run.abort.abort(), RUN_MS);
  const prompt = `${run.brief}\n\n---\nYou are in a fresh copy of the project. Make the change here. If nothing needs changing, change nothing and say why in your first sentence. End with a short summary: one line per file changed and why, then anything you could not do. If something is for a maintainer to decide, end with a section headed "Questions", one line each: "- PartName (Check): the question. Recommended: your answer (the reference that settles it)."`;
  const names = { read_file: 'Read', edit_file: 'Edit', write_file: 'Write', search: 'Grep', list_files: 'Glob', run: 'Bash' };
  try {
    if (run.stopped) return { error: 'Stopped' };
    const r = await runOther({
      model: run.model,
      prompt,
      cwd,
      signal: run.abort.signal,
      onTool: ({ name, args }) => readEvent(run, { type: 'assistant', message: { content: [{ type: 'tool_use', name: names[name] ?? name, input: { file_path: args.path, command: args.command, pattern: args.pattern ?? args.path } }] } }),
    });
    return { summary: r.summary, cost: r.cost };
  } catch (e) {
    return { error: run.abort.signal.aborted && !run.stopped ? 'It took longer than 20 minutes and was stopped' : e.message };
  } finally {
    clearTimeout(timer);
    run.abort = null;
  }
}

// claude -p, streaming JSON: each tool use becomes a step she can read
function claude(run, prompt, cwd) {
  return new Promise((resolve) => {
    const args = ['-p', prompt, '--model', CHIP_CLAUDE_MODEL, '--output-format', 'stream-json', '--verbose', '--permission-mode', 'acceptEdits', '--allowedTools', ...ALLOW, '--disallowedTools', ...denied()];
    const child = spawn(CHIP_CLAUDE_BIN, args, { cwd, env: plainEnv(), stdio: ['ignore', 'pipe', 'pipe'] });
    run.child = child;
    let buf = '';
    let err = '';
    let result = null;
    const timer = setTimeout(() => child.kill('SIGTERM'), RUN_MS);
    child.stdout.on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i);
        buf = buf.slice(i + 1);
        let m;
        try {
          m = JSON.parse(line);
        } catch {
          continue;
        }
        readEvent(run, m);
        if (m.type === 'result') result = m;
      }
    });
    child.stderr.on('data', (d) => (err += d));
    child.on('error', (e) => (clearTimeout(timer), resolve({ error: `Claude Code could not start: ${e.message}` })));
    child.on('close', (code) => {
      clearTimeout(timer);
      run.child = null;
      const login = /log ?in|auth|credential/i.test(err) && !result;
      if (login) {
        run.fix = 'claude /login';
        return resolve({ error: 'Claude Code is not signed in.' });
      }
      // `said` marks words Claude Code wrote for a person, which the run may quote
      if (!result) return resolve({ error: code === null ? 'Claude took longer than 20 minutes and was stopped.' : `Claude Code exited ${code}: ${strip(err).trim().slice(-300)}` });
      resolve({ summary: result.result ?? null, cost: result.total_cost_usd ?? null, said: !!result.is_error && !!result.result, error: result.is_error ? `Claude stopped: ${String(result.result || result.subtype).slice(0, 300)}` : null });
    });
  });
}

/** POST /runs/:id/stop */
export function stopRun(id) {
  const run = runs.get(id);
  if (!run || !ACTIVE.includes(run.status)) throw said('Nothing is running: this run has already ended. Open it to see how it ended.');
  run.stopped = true; // so the end reads as a maintainer's stop, not the process's exit code
  // the agent or the gate, when one is going; between two steps the run reads `stopped` before its next one
  run.child?.kill('SIGTERM');
  run.abort?.abort();
  doing(run, 'Stopping');
  return public_(run);
}

/** POST /runs/:id/keep: Accept. The branch waits for her to merge. */
export function keepRun(id) {
  settleSync();
  const run = runs.get(id);
  if (run?.status === 'closed') throw said(`This run is closed: ${run.closedWhy}. Nothing here waits on you.`);
  if (run?.status !== 'passed') throw said('Only a run whose gate passed can be accepted. Open the run to see where it stands.');
  run.status = 'kept';
  save(run);
  logAction({ kind: 'keep', title: run.title, branch: run.branch, sha: run.sha, base: BASE, files: run.files ?? [], sentence: run.summary?.split('\n')[0] ?? '' });
  // a fix she planned on Not again lands now: its commit is the run's
  try {
    landFix({ runTitle: run.title, commit: run.sha, changed: run.summary?.split('\n')[0] ?? '' }, { cwd: BELLA });
  } catch {
    /* not a planned fix, or no commit to point at: nothing to log */
  }
  afterKeep(run).catch((e) => Object.assign(run, { step: null, afterError: e.message }));
  return public_(run);
}

/** GET /runs/plan: what a run does, in order, as startRun, go and afterKeep do it, so every plan a page shows
 *  (Talk, the plan sheet) lists the run's own actions, not the answer it came from. Keep it in step with them. */
export function runPlan() {
  return {
    steps: [
      { id: 'signin', title: 'Check Claude Code', detail: 'Claude Code must be signed in on this Mac' },
      { id: 'branch', title: 'Make a branch', detail: `A new branch from ${RUN_BELLA.branch} in ${RUN_BELLA.dir}; main is untouched` },
      { id: 'change', title: 'Make the change', detail: 'The agent works on the brief in that branch' },
      { id: 'gate', title: 'Commit through the gate', detail: 'BELLA’s hook runs the NDA scan and the full gate; if it fails, nothing is kept' },
      { id: 'accept', title: 'Your Accept', detail: 'You see before and after, then Accept or Undo' },
      { id: 'after', title: 'Specs, docs, Storybook', detail: 'After your Accept: the touched parts’ specs rebuilt, docs regenerated and committed, Storybook built, Figma listed for the parts session' },
    ],
  };
}

/** The parts a run's files touch: src/components/<Name>/… */
export const partsTouched = (files = []) => [...new Set(files.map((f) => f.match(/^src\/components\/([A-Z]\w+)\//)?.[1]).filter(Boolean))].sort();

/* After her Accept (coordinator, 22 Nov: "making a change" end to end), on the run's own branch in a fresh
   worktree: the touched parts' specs rebuilt from their code, the docs regenerated (BELLA's build), both committed
   through BELLA's gate, Storybook built from the branch into the run's own folder to look at, then where Figma and
   CHIP's data stand. Each is a step in the run's list as it happens (run.step, run.steps), so the run drawer and
   the Work card show it live. `only` picks steps (tests); nothing here pushes or merges. */
export const AFTER_STEPS = ['spec', 'docs', 'commit', 'storybook', 'figma', 'sync'];
export async function afterKeep(run, { only = AFTER_STEPS } = {}) {
  const dir = join(tmpdir(), 'chip-runs', `${run.branch.replace(/\//g, '__')}-after`);
  const parts = partsTouched(run.files);
  // a finished step replaces the running one in the list (step() would also log the running label)
  const done = (label) => ((run.step = null), run.steps.push({ step: label, endedAt: new Date().toISOString(), after: true }), save(run));
  const on = (id) => only.includes(id);
  run.after = { startedAt: new Date().toISOString(), parts };
  try {
    if (on('spec') || on('docs') || on('commit') || on('storybook')) {
      step(run, `Opening ${run.branch} to update its specs and docs`);
      git(['worktree', 'add', '-q', dir, run.branch]);
      try {
        lstatSync(join(dir, 'node_modules'));
      } catch {
        symlinkSync(join(BELLA, 'node_modules'), join(dir, 'node_modules'));
      }
    }
    if (on('spec')) {
      if (!parts.length) done('Specs: no part was touched');
      for (const name of parts) {
        step(run, `Rebuilding ${name}'s spec from its code`);
        save(run);
        const r = await sh(process.execPath, ['scripts/spec-build.mjs', name], dir);
        if (r.code !== 0) throw new Error(`${name}'s spec did not build: ${strip(r.out).trim().split('\n').at(-1)}`);
        done(`Spec rebuilt: ${name}`);
      }
    }
    if (on('docs')) {
      step(run, 'Regenerating the docs (BELLA build: tokens, machine-readable spec, docs)');
      save(run);
      const r = await sh('npm', ['run', 'build'], dir);
      if (r.code !== 0) throw new Error(`BELLA's build failed: ${strip(r.out).trim().split('\n').at(-1)}`);
      done('Docs regenerated');
    }
    if (on('commit')) {
      const { changed } = changedFiles(dir);
      if (!changed.length) done('Specs and docs already matched the change');
      else {
        step(run, `Committing ${changed.length} spec and doc ${changed.length === 1 ? 'file' : 'files'} through BELLA's gate`);
        save(run);
        git(['add', '--', ...changed], dir);
        const cm = await sh('git', ['-C', dir, 'commit', '-q', '-m', `docs: specs and docs for "${run.title}"\n\nRebuilt by CHIP after the run was accepted.`], dir);
        if (cm.code !== 0) throw new Error("BELLA's gate refused the spec and doc commit");
        run.afterSha = git(['rev-parse', '--short', 'HEAD'], dir).trim();
        done(`Specs and docs committed (${run.afterSha})`);
      }
    }
    if (on('storybook')) {
      step(run, 'Building Storybook from the branch');
      save(run);
      const out = join(RUNS_DIR, run.id, 'storybook');
      const r = await sh('npx', ['storybook', 'build', '--quiet', '-o', out], dir);
      if (r.code !== 0) throw new Error('Storybook did not build from the branch');
      run.storybook = out;
      done('Storybook built from the branch');
    }
    // Figma: a headless run can't write Figma safely yet (no Figma write path without the Desktop Bridge,
    // which takes the file from the session writing in it), so its part of the change is listed for the parts session
    if (on('figma')) done(parts.length ? `Figma: listed for the parts session (${parts.join(', ')})` : 'Figma: nothing to list');
    // CHIP reads BELLA's chip/parts-dev; its data re-syncs by itself when the branch is merged there (bella-work keepBellaFresh)
    if (on('sync')) done("CHIP's BELLA data: re-syncs when the branch is merged");
    run.after.endedAt = new Date().toISOString();
  } finally {
    step(run, null);
    save(run);
    try {
      if (lstatSync(join(dir, 'node_modules')).isSymbolicLink()) unlinkSync(join(dir, 'node_modules'));
    } catch {}
    try {
      git(['worktree', 'remove', '--force', dir]);
    } catch {}
  }
}

/** POST /runs/:id/close: her No on a run that stopped (24 Nov, Needs you decisions: "Yes, Yes, Yes down the list"). Nothing
 *  is deleted: the run leaves Needs you and Now, saying she closed it and when. A passed run is Undone instead. */
export function closeRun(id, now = new Date(), { keep = true } = {}) {
  const run = runs.get(id);
  if (!run) throw said('CHIP has no record of that run. Reload the page to read the runs again.');
  if (!['failed', 'login', 'nochange'].includes(run.status)) throw said(run.status === 'passed' ? 'A run whose gate passed is kept or undone, not closed. Use Accept or Undo.' : 'Only a run that stopped can be closed. Open the run to see where it stands.');
  Object.assign(run, { status: 'closed', closedFrom: run.status, closedWhy: `you closed it on ${now.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`, step: null });
  if (!keep) return public_(run); // tests: nothing written to data/runs or the action log
  save(run);
  logAction({ kind: 'close', title: run.title, branch: run.branch, base: BASE });
  return public_(run);
}
/** For tests: put a run in the map as if it had been read from disk. */
export const _putRun = (r) => runs.set(r.id, r);

/** POST /runs/:id/undo: deletes the branch, only when it holds the run's one commit. */
export function undoRun(id) {
  const run = runs.get(id);
  if (!run || !['passed', 'kept'].includes(run.status)) throw said('Nothing to undo: this run kept no change. Open it to see how it ended.');
  if (!hasBranch(run.branch)) throw said(`Nothing to undo: the branch ${run.branch} is already gone.`);
  const ahead = Number(git(['rev-list', '--count', `${BASE}..${run.branch}`]).trim());
  if (ahead !== 1) throw said(`CHIP left ${run.branch}: it holds ${ahead} commits, not just this run’s one. Delete it in git if you mean to.`);
  git(['branch', '-D', run.branch]);
  run.status = 'undone';
  save(run);
  logAction({ kind: 'undo', title: run.title, branch: run.branch, sha: run.sha, base: BASE });
  return public_(run);
}
