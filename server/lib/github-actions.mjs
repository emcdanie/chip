// Push, Accept, Update, Close and their Undo, from a GitHub card in CHIP (26 Nov: the button says what it does, and no
// shell opens). Every write behind these cards:
//   - runs only from its own button (a POST from CHIP's own page; other websites and tools with no Origin are refused);
//   - Push, Accept and Undo scan first (private words, secrets, personal paths, .env files, email addresses) and refuse
//     on any hit;
//   - Push touches only the named branch: never main or master, never --force, and sends exactly the version scanned;
//     Accept merges one pull request, only the version scanned, only when its checks passed; Update only adds;
//   - nothing here merges into main (26 Nov): a pull request into main can be read and closed, and is merged on GitHub;
//     the target is read from GitHub at the click, and again right before the merge;
//   - says what landed (from..to, how many) and keeps a record so Undo can take it back.
// View says the same thing in plain words first (what changes for the people using it, why, what it touches, the risk,
// how to undo it, what cannot happen), with the branch, commits, files and diff behind "For developers".
import express from 'express';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { ROOT } from './config.mjs';
import { ciOf, firstPicture } from './lanes.mjs';
import { MAIN, MAIN_LINE, intoMain } from '../../app/src/pages/githubActions.js';

const SAFE_BRANCH = /^[\w][\w./-]{0,120}$/;
const LOG = () => process.env.CHIP_GITHUB_LOG || join(ROOT, 'data', 'github-actions.json');

const git = (dir, args, { timeout = 15000, quiet = true } = {}) =>
  execFileSync('git', ['-C', dir, '--no-optional-locks', ...args], { encoding: 'utf8', timeout, maxBuffer: 64 << 20, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' }, stdio: ['ignore', 'pipe', quiet ? 'pipe' : 'inherit'] }).trim();
const tryGit = (dir, args, opts) => {
  try {
    return git(dir, args, opts);
  } catch {
    return null;
  }
};
const isAncestor = (dir, a, b) => {
  try {
    git(dir, ['merge-base', '--is-ancestor', a, b]);
    return true;
  } catch {
    return false;
  }
};
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** A refusal she can act on: what is wrong, why, and the fix (CLAUDE.md: every error helps her fix it). */
export class Refused extends Error {
  constructor(why, fix, extra = {}) {
    super(why);
    this.refused = true;
    this.fix = fix;
    Object.assign(this, extra);
  }
}

/* ---------- the scan ---------- */
export function ndaTerms(file = process.env.CHIP_NDA_TERMS || join(homedir(), '.claude', 'nda-terms.txt')) {
  try {
    return readFileSync(file, 'utf8').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
  } catch {
    return null; // no list: the scan says so and refuses, rather than pass unchecked
  }
}
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const SECRETS = [
  ['a GitHub token', /\b(gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,})\b/],
  ['an Anthropic or OpenAI key', /\bsk-(ant-)?[A-Za-z0-9_-]{24,}\b/],
  ['an AWS key', /\bAKIA[0-9A-Z]{16}\b/],
  ['a Slack token', /\bxox[abprs]-[A-Za-z0-9-]{10,}\b/],
  ['a Figma token', /\bfigd_[A-Za-z0-9_-]{20,}\b/],
  ['a Notion token', /\b(secret_|ntn_)[A-Za-z0-9]{30,}\b/],
  ['a private key', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
];
// a home folder with a person's name in it: "/Users/<name>" or "/home/<name>"
const PERSONAL = new RegExp(['', 'Users', '[A-Za-z][\\w.-]+'].join('\\/') + '|' + ['', 'home', '[a-z][\\w.-]+', ''].join('\\/'));
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+/g;
const OK_EMAIL = /(^|[.@])(noreply|no-reply)[.@]|@users\.noreply\.github\.com$|@example\.(com|org|net|invalid)$|\.(invalid|test|example)$/i;

/** The range's commits as text to scan: messages, authors, file names and added lines. A merge is read for what its own
 *  resolution added (remerge diff), so nothing slips in between two parents. */
function rangeText(dir, range) {
  const log = git(dir, ['-c', 'core.quotepath=false', 'log', '--no-color', '--no-ext-diff', '--no-textconv', '--diff-merges=remerge', '--format=%x00C %H%n%an%n%ae%n%ce%n%B%x00E', '--patch', '--unified=0', ...range], { timeout: 30000 });
  const parts = []; // { text, where, sha, file?, name?, who? }
  let binary = 0;
  for (const block of log.split('\0C ').slice(1)) {
    const [head, patch = ''] = block.split('\0E');
    const [sha, an, ae, ce, ...msg] = head.split('\n');
    const short = sha.slice(0, 7);
    parts.push({ where: `the message of change ${short}`, text: msg.join('\n'), sha: short });
    parts.push({ where: `who made change ${short}`, text: [an, ae, ce].join('\n'), sha: short, who: true });
    let file = null;
    let hunk = false; // only after "@@" is a leading "+" a line of the file (a line that starts "++" included)
    for (const line of patch.split('\n')) {
      const m = line.match(/^diff --git "?a\/.+?"? "?b\/(.+?)"?$/);
      if (m) {
        file = m[1];
        hunk = false;
        parts.push({ where: file, text: file, file, sha: short, name: true });
      } else if (line.startsWith('@@')) hunk = true;
      else if (line.startsWith('Binary files ')) binary++;
      else if (file && hunk && line.startsWith('+')) parts.push({ where: file, text: line.slice(1), file, sha: short });
    }
  }
  return { parts, binary };
}

/** Where a hit sits, in plain words: the part or page, never the file path (that is under For developers). */
function placeOf(file) {
  const t = touchesOf([file]);
  if (t.parts.length) return `the ${t.parts[0]} part`;
  if (t.pages.length) return /^(Every|The)/.test(t.pages[0]) ? t.pages[0].replace(/^\w/, (c) => c.toLowerCase()) : `the ${t.pages[0]} page`;
  return { Tests: 'a test', Docs: 'a doc', Packages: 'the package list' }[t.other[0]] ?? 'a project file';
}

/** What tripped, in words that never repeat the private thing itself: "term 2 tripped in the Needs you page".
 *  also: further text that goes to GitHub with the changes (a branch name, a pull request's title). */
export function scanRange(dir, range, { terms = ndaTerms(), also = [] } = {}) {
  const stop = (what, fix) => ({ ok: false, hits: [{ kind: 'scan', where: 'the scan itself', place: 'the scan itself', what, fix }], checked: 0, binary: 0 });
  if (terms === null) return stop('the private-words list could not be read', 'Check that ~/.claude/nda-terms.txt is there, then try again.');
  let read;
  try {
    read = rangeText(dir, range);
  } catch {
    return stop('the changes could not all be read (they may be very large)', 'Ask a developer to send them in smaller pieces.');
  }
  const res = terms.map((t, i) => [i + 1, new RegExp(`\\b${esc(t)}\\b`, 'i')]);
  const private_ = (s) => res.some(([, re]) => re.test(s));
  const hits = [];
  const seen = new Set();
  const hit = (kind, p, what, fix) => {
    // a file whose own name holds a private word is never named back
    const hidden = p.file && private_(p.file);
    const where = hidden ? 'a file whose name holds a private word' : p.where;
    const place = p.place ?? (hidden ? where : p.file ? placeOf(p.file) : p.who ? 'who made a change' : 'the note written with a change');
    const k = `${kind}|${where}|${what}`;
    if (!seen.has(k)) (seen.add(k), hits.push({ kind, where, place, what, fix }));
  };
  for (const p of [...read.parts, ...also]) {
    if (p.name && /(^|\/)\.env(\.(?!example$|sample$)[\w.-]+)?$/.test(p.file)) hit('env', p, 'a .env file (it holds keys)', 'Take the .env file out of the change and add it to .gitignore.');
    if (!p.text) continue;
    for (const [n, re] of res) if (re.test(p.text)) hit('nda', p, `term ${n} tripped`, 'Take the private word out (or rewrite the commit message), then try again.');
    for (const [name, re] of SECRETS) if (re.test(p.text)) hit('secret', p, `what looks like ${name}`, 'Take the key out and rotate it; keep keys in the Mac’s keychain or a local file that is not saved to git.');
    if (p.name) continue; // a folder called Users or a name with an @ is not a person's path or address
    if (PERSONAL.test(p.text)) hit('path', p, 'a folder path with a person’s name in it', 'Write the path as ~/… or relative to the project.');
    for (const m of p.text.match(EMAIL) ?? []) if (!OK_EMAIL.test(m)) hit('email', p, 'an email address', p.who ? 'Set git’s email to the GitHub no-reply address and make the change again.' : 'Take the email address out, or use a no-reply address.');
  }
  return { ok: hits.length === 0, hits, checked: new Set(read.parts.map((p) => p.sha)).size, binary: read.binary, terms: terms.length };
}

/* ---------- plain words from the commits and paths ---------- */
const firstSentence = (s) => String(s ?? '').split('\n')[0].split(/(?<=[.!?])\s/)[0].trim();
/** "X now does Y, so Z" -> "Z"; "because Z" -> "Z"; null when the sentence gives no reason. */
export function whyOf(sentence) {
  const m = String(sentence).match(/(?:,\s*so(?: that)?|\bso that|\bbecause)\s+(.+?)\.?$/i);
  return m ? m[1].split(/;\s/)[0].replace(/^\w/, (c) => c.toUpperCase()).replace(/\.?$/, '.') : null;
}
/** What changed, short: the sentence up to its detail (a colon or semicolon) and without its reason (Why says that). */
export const whatOf = (sentence) => {
  const t = String(sentence).split(/(?::|;)\s/)[0].replace(/(?:,\s*so(?: that)?|\s+so that|\s+because)\s+.+$/i, '').replace(/[.,]?$/, '.');
  return t.length > 160 ? `${t.slice(0, t.lastIndexOf(' ', 157))}\u2026` : t;
};
const PAGE_NAMES = { NeedsYou: 'Needs you', SystemMap: 'Processes', NotAgain: 'Not again', AuditReports: 'Audit reports', AuditReading: 'Audit reports', AllFixes: 'All fixes', WorkDrawer: 'Work board (its drawers)', DocReader: 'Docs', StepPanel: 'Processes', A11yViews: 'Components', QualityPanel: 'Components' };
const pageWord = (n) => PAGE_NAMES[n] ?? n.replace(/([a-z])([A-Z])/g, '$1 $2');
/** Changed paths -> { parts, pages, other }: BELLA part names and CHIP pages, never a file path. */
export function touchesOf(files) {
  const parts = new Set();
  const pages = new Set();
  const other = new Set();
  for (const f of files) {
    let m;
    if ((m = f.match(/^src\/components\/([A-Z]\w+)\//)) || (m = f.match(/^specs\/components\/([A-Z]\w+)\./))) parts.add(m[1]);
    else if (/^tokens\//.test(f)) parts.add('Tokens (colours, spacing, type)');
    else if ((m = f.match(/^app\/src\/pages\/([A-Z]\w+?)(Content|View|List|Model|Fixture)?\.(jsx?|css)$/))) pages.add(pageWord(m[1]));
    else if ((m = f.match(/^app\/src\/pages\/([a-z]\w+?)(Model|Fixture)\.js$/))) pages.add(pageWord(m[1].replace(/^\w/, (c) => c.toUpperCase())));
    else if (/^app\/src\/templates\//.test(f)) pages.add('Every page (shared page parts)');
    else if (/^app\/src\//.test(f)) pages.add('The app frame');
    else if (/(^|\/)test\/|\.(test|spec)\.[jt]sx?$/.test(f)) other.add('Tests');
    else if (/^server\//.test(f)) other.add('CHIP’s server (no screen of its own)');
    else if (/^scripts\//.test(f)) other.add('Checks and scripts');
    else if (/^docs\//.test(f) || /\.md$/.test(f)) other.add('Docs');
    else if (/^\.storybook\//.test(f)) other.add('Storybook');
    else if (/^\.github\//.test(f)) other.add('GitHub’s checks');
    else if (/^package(-lock)?\.json$/.test(f)) other.add('Packages');
    else other.add('Project files');
  }
  return { parts: [...parts].sort(), pages: [...pages].sort(), other: [...other].sort() };
}
/** One word and what could go wrong, from what the change touches. */
export function riskOf(t, files) {
  const outward = t.parts.length && files.some((f) => /^(src\/components|tokens)\//.test(f));
  if (outward || t.other.includes('Packages') || t.other.includes('GitHub’s checks'))
    return { word: 'High', wrong: outward ? 'BELLA parts are used by other products too: a mistake shows wherever they are used.' : 'Packages or GitHub’s checks change how everything builds: a mistake can stop the next build.' };
  if (t.pages.length || t.other.some((o) => /server|frame/.test(o))) return { word: 'Medium', wrong: 'A page could look or work differently than expected until it is fixed or undone.' };
  return { word: 'Low', wrong: 'Only docs, tests or checks change; nothing anyone sees on screen.' };
}
const repoSlug = (url) => String(url ?? '').match(/github\.com[:/]([^/]+\/[^/.]+?)(\.git)?$/)?.[1] ?? null;

/* ---------- the repos ---------- */
function repoOf(repos, id) {
  const r = repos.find((x) => x.id === id);
  if (!r) throw new Refused(`There is no repo called ${id}.`, 'Close this and use Check again.');
  const branch = r.branch ?? tryGit(r.dir, ['rev-parse', '--abbrev-ref', 'HEAD']);
  const up = branch && tryGit(r.dir, ['rev-parse', '--abbrev-ref', `${branch}@{upstream}`]);
  if (!up) throw new Refused(`${r.name} has no copy on GitHub to send to.`, 'A developer sets where it goes once (git push -u); after that this button works.');
  const [remote, ...rest] = up.split('/');
  // where a push really goes (a push address may differ from the one it reads from)
  return { ...r, branch, up, remote, remoteBranch: rest.join('/'), url: tryGit(r.dir, ['remote', 'get-url', '--push', remote]) };
}
/** What GitHub holds now: a sha, '' when the branch is not there yet, null when it did not answer. */
function remoteTip(r) {
  const out = tryGit(r.dir, ['ls-remote', '--heads', r.remote, `refs/heads/${r.remoteBranch}`], { timeout: 8000 });
  return out === null ? null : out.split(/\s/)[0] ?? '';
}
const known = (dir, sha) => !!sha && tryGit(dir, ['cat-file', '-e', `${sha}^{commit}`]) !== null;
/** The folder that has this branch checked out (any worktree of the repo), or null. */
function checkoutOf(dir, branch) {
  const blocks = (tryGit(dir, ['worktree', 'list', '--porcelain']) ?? '').split('\n\n');
  const b = blocks.find((x) => x.split('\n').includes(`branch refs/heads/${branch}`));
  return b?.match(/^worktree (.+)$/m)?.[1] ?? null;
}
/** Moves this Mac's branch forward to `to`, only by adding: where it is checked out (so that folder's files follow and
 *  unsaved work is never overwritten), else the branch alone. False when it cannot. */
function bringForward(dir, branch, to) {
  const from = tryGit(dir, ['rev-parse', `refs/heads/${branch}`]);
  if (!from || !isAncestor(dir, from, to)) return false;
  const at = checkoutOf(dir, branch);
  if (at) return tryGit(at, ['merge', '--ff-only', '--no-autostash', '-q', to], { timeout: 60000 }) !== null;
  return tryGit(dir, ['update-ref', `refs/heads/${branch}`, to, from]) !== null;
}
// exactly one branch, nothing that rides along: no tags, no submodules, no force
const sendOne = (dir, remote, sha, remoteBranch) => git(dir, ['push', '--no-follow-tags', '--recurse-submodules=no', remote, `${sha}:refs/heads/${remoteBranch}`], { timeout: 90000 });

function commitsIn(dir, range) {
  // merges say nothing to the people using it: the changes are the commits that change something
  return (tryGit(dir, ['log', '--no-merges', '--format=%h%x09%cI%x09%s', ...range]) ?? '').split('\n').filter(Boolean).map((l) => {
    const [sha, date, subject] = l.split('\t');
    return { sha, date, subject, plain: firstSentence(subject), what: whatOf(firstSentence(subject)) };
  });
}
function filesIn(dir, range) {
  // the files the commits touch (a range or a --not list): every name once
  return [...new Set((tryGit(dir, ['log', '--format=', '--name-only', ...range]) ?? '').split('\n').filter(Boolean))];
}

/** The plain view of a range of commits: sections 1 to 6, and the developer fold. */
function describe(r, range, { scan, act, extra = {} }) {
  const commits = commitsIn(r.dir, range);
  const files = filesIn(r.dir, range);
  const t = touchesOf(files);
  const changes = [...new Set(commits.map((c) => c.what))];
  const whys = [...new Set(commits.map((c) => whyOf(c.plain)).filter(Boolean))];
  const two = range[0].includes('..');
  const span = two ? range[0].replace('..', '...') : null; // what the range adds, from where it left the other side
  const stat = two ? tryGit(r.dir, ['diff', '--stat=100', span]) ?? '' : '';
  const patch = two ? (tryGit(r.dir, ['diff', '--no-color', '--no-ext-diff', span]) ?? '').split('\n') : [];
  return {
    repo: r.id,
    name: r.name,
    act,
    count: Number(tryGit(r.dir, ['rev-list', '--count', ...range]) ?? commits.length), // as the card counts them
    changes,
    why: whys.length ? whys : null,
    touches: t,
    risk: riskOf(t, files),
    pictures: null, // no before/after picture travels with a commit: the drawer says "Not measured"
    scan,
    github: repoSlug(r.url),
    dev: { branch: r.branch, to: `${r.remote}/${r.remoteBranch}`, github: repoSlug(r.url), commits, files, stat, patch: patch.slice(0, 400).join('\n'), patchCut: patch.length > 400 },
    ...extra,
  };
}

/* ---------- the record Undo reads ---------- */
function readLog(file = LOG()) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return { pushes: {}, closed: {} };
  }
}
function writeLog(log, file = LOG()) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(log, null, 2)}\n`);
}

/* ---------- push ---------- */
/** What a push of `head` would add to GitHub right now. */
function pushRange(r, head) {
  const tip = remoteTip(r);
  if (tip === null) throw new Refused('GitHub did not answer.', 'Check the Mac is online, then try again.');
  if (tip && !known(r.dir, tip)) throw new Refused(`GitHub has changes to ${r.name} this Mac has not got.`, 'Use Update on the "Get latest" card first, then Push.');
  if (tip && !isAncestor(r.dir, tip, head)) throw new Refused(`GitHub and this Mac have both changed ${r.name}.`, 'Ask a developer to combine them; CHIP never overwrites GitHub (no force).');
  if (tip) return { tip, range: [`${tip}..${head}`] };
  // the branch is not on GitHub: leave out only what GitHub holds right now, never what this Mac remembers it holding
  const there = (tryGit(r.dir, ['ls-remote', '--heads', r.remote], { timeout: 8000 }) ?? '').split('\n').map((l) => l.split(/\s/)[0]).filter((sha) => known(r.dir, sha));
  return { tip, range: there.length ? [head, '--not', ...there] : [head] };
}
const headOf = (r) => git(r.dir, ['rev-parse', `refs/heads/${r.branch}`]);
const branchAlso = (r) => [{ where: 'the branch name', place: 'the branch name', text: r.remoteBranch }];
export function pushView(id, { repos, terms } = {}) {
  const r = repoOf(repos, id);
  const head = headOf(r);
  const { range } = pushRange(r, head);
  const scan = scanRange(r.dir, range, { terms, also: branchAlso(r) });
  const v = describe(r, range, { scan, act: 'push', extra: { main: MAIN.test(r.branch) || MAIN.test(r.remoteBranch) } });
  return { ...v, dev: { ...v.dev, head } };
}
/** head: the version View showed; a push from the drawer refuses when newer changes arrived since. */
export function push(id, { branch, head: seen } = {}, { repos, terms, log } = {}) {
  const r = repoOf(repos, id);
  if (!branch || branch !== r.branch) throw new Refused('That button was for another branch.', 'Close this, use Check again, and press Push on the new card.');
  if (!SAFE_BRANCH.test(branch)) throw new Refused('That branch name is not one CHIP will send.', 'Ask a developer to rename the branch.');
  if (MAIN.test(branch) || MAIN.test(r.remoteBranch)) throw new Refused('CHIP never pushes to main from this card.', 'Saving to main needs its own card and a developer’s review.');
  const head = headOf(r); // pinned here: what is scanned is what is sent
  if (seen && seen !== head) throw new Refused('New changes arrived since you looked.', 'Close this, open View again, then press Push.');
  const { tip, range } = pushRange(r, head);
  const count = Number(git(r.dir, ['rev-list', '--count', ...range]));
  if (!count) throw new Refused('There is nothing new to save.', 'GitHub already has every change; use Check again to clear the card.');
  const scan = scanRange(r.dir, range, { terms, also: branchAlso(r) });
  if (!scan.ok) throw new Refused(`The scan found ${plural(scan.hits.length, 'thing')} that must not go to GitHub.`, 'Fix each one (View lists them), then press Push again.', { hits: scan.hits });
  sendOne(r.dir, r.remote, head, r.remoteBranch);
  const rec = { repo: id, branch: r.branch, remote: r.remote, remoteBranch: r.remoteBranch, from: tip || null, to: head, count, at: new Date().toISOString() };
  const l = readLog(log);
  l.pushes[id] = rec;
  writeLog(l, log);
  return { ok: true, act: 'push', name: r.name, from: tip ? tip.slice(0, 7) : null, to: head.slice(0, 7), count, said: `${plural(count, 'change')} saved to GitHub${tip ? ` (${tip.slice(0, 7)}..${head.slice(0, 7)})` : ` (up to ${head.slice(0, 7)})`}.` };
}

/* ---------- undo a push: one commit that puts the branch back as it was, pushed the same way ---------- */
function lastPush(id, log) {
  const rec = readLog(log).pushes[id];
  if (!rec) throw new Refused('CHIP has no save of this repo to take back.', 'Only a save made from CHIP can be undone here.');
  if (!rec.from) throw new Refused('That was this branch’s first save to GitHub; taking it back would empty the branch.', 'Ask a developer to remove the branch on GitHub instead.');
  return rec;
}
export function undoView(id, { repos, terms, log } = {}) {
  const r = repoOf(repos, id);
  const rec = lastPush(id, log);
  const range = [`${rec.from}..${rec.to}`];
  const there = { ...r, branch: rec.branch, remote: rec.remote, remoteBranch: rec.remoteBranch, up: `${rec.remote}/${rec.remoteBranch}` };
  // nothing to scan before it exists: the undo is scanned as it is made, before it is sent
  const v = describe(there, range, { scan: null, act: 'undo', extra: { at: rec.at } });
  return { ...v, changes: v.changes.map((c) => `Taken back: ${c.replace(/^\w/, (x) => x.toLowerCase())}`) };
}
export function undoPush(id, { repos, terms, log } = {}) {
  const r = repoOf(repos, id);
  const rec = lastPush(id, log);
  if (MAIN.test(rec.branch) || MAIN.test(rec.remoteBranch)) throw new Refused('CHIP never pushes to main from this card.', 'Ask a developer.');
  const tip = remoteTip({ ...r, remote: rec.remote, remoteBranch: rec.remoteBranch });
  if (tip === null) throw new Refused('GitHub did not answer.', 'Check the Mac is online, then try again.');
  if (tip !== rec.to) throw new Refused('GitHub has moved on since that save.', 'Undo would take back more than your save; ask a developer.');
  // one new change whose files are exactly the ones before the save (merges included); no folder on this Mac is touched
  const made = git(r.dir, ['commit-tree', `${rec.from}^{tree}`, '-p', rec.to, '-m', `${r.name} is back as it was before the last save to GitHub, because that save was undone from CHIP.\n\nTakes back ${rec.from.slice(0, 7)}..${rec.to.slice(0, 7)} (${plural(rec.count, 'change')}).`]);
  const scan = scanRange(r.dir, [`${rec.to}..${made}`], { terms });
  if (!scan.ok) throw new Refused('The scan found something in the undo that must not go to GitHub.', 'Ask a developer.', { hits: scan.hits });
  sendOne(r.dir, rec.remote, made, rec.remoteBranch);
  // this Mac's branch follows when it can without touching unsaved or newer work
  const here = bringForward(r.dir, rec.branch, made);
  const l = readLog(log);
  delete l.pushes[id];
  writeLog(l, log);
  return { ok: true, act: 'undo', name: r.name, from: rec.to.slice(0, 7), to: made.slice(0, 7), count: 1, said: `Your last save is taken back on GitHub (${plural(rec.count, 'change')} undone in one new change).${here ? '' : ' This Mac has newer work, so a developer brings the undo here.'}` };
}

/* ---------- update: only ever adds ---------- */
export function updateView(id, { repos } = {}) {
  const r = repoOf(repos, id);
  tryGit(r.dir, ['fetch', '-q', r.remote, r.remoteBranch], { timeout: 30000 });
  const range = [`${r.branch}..${r.up}`];
  const ff = isAncestor(r.dir, r.branch, r.up);
  return describe(r, range, { scan: null, act: 'update', extra: { ff } });
}
export function update(id, { repos } = {}) {
  const r = repoOf(repos, id);
  if (tryGit(r.dir, ['fetch', '-q', r.remote, r.remoteBranch], { timeout: 30000 }) === null) throw new Refused('GitHub did not answer.', 'Check the Mac is online, then try again.');
  const from = headOf(r);
  const to = git(r.dir, ['rev-parse', r.up]);
  if (from === to || isAncestor(r.dir, to, from)) return { ok: true, act: 'update', name: r.name, count: 0, said: `${r.name} already has everything GitHub has.` };
  if (!isAncestor(r.dir, from, to)) throw new Refused(`GitHub and this Mac have both changed ${r.name}.`, 'CHIP only updates when it can simply add GitHub’s changes; ask a developer to combine them.');
  const count = Number(git(r.dir, ['rev-list', '--count', `${from}..${to}`]));
  if (!bringForward(r.dir, r.branch, to)) throw new Refused(`Files changed on this Mac would be overwritten by GitHub’s version of ${r.name}.`, 'Save or set aside those changes first, then press Update again.');
  return { ok: true, act: 'update', name: r.name, from: from.slice(0, 7), to: to.slice(0, 7), count, said: `${plural(count, 'change')} from GitHub added (${from.slice(0, 7)}..${to.slice(0, 7)}).` };
}

/* ---------- Accept: one pull request, merged on GitHub; Undo opens the pull request that takes it back ---------- */
const PR_FIELDS = 'number,title,body,state,isDraft,headRefName,headRefOid,baseRefName,url,statusCheckRollup,mergeable,mergeCommit';
function prNow(dir, number, gh) {
  const n = Number(number);
  if (!Number.isInteger(n) || n <= 0) throw new Refused('No pull request was named.', 'Close this and use Check again.');
  return JSON.parse(gh(dir, ['pr', 'view', String(n), '--json', PR_FIELDS]));
}
/** Why this pull request cannot be accepted yet, in plain words; null when it can. */
export function notReady(p) {
  if (p.state !== 'OPEN') return { why: p.state === 'MERGED' ? 'This pull request is already accepted.' : 'This pull request is closed.', fix: 'Use Check again to clear the card.' };
  if (intoMain(p.baseRefName)) return { why: `CHIP never merges into ${p.baseRefName || 'main'}.`, fix: `${MAIN_LINE}: open this pull request there and merge it.` };
  if (p.isDraft) return { why: 'This pull request is still a draft.', fix: 'Whoever is writing it marks it ready first.' };
  if (ciOf(p.statusCheckRollup ?? []) !== 'passed') return { why: 'Its checks have not all passed.', fix: 'Wait for the checks to pass, then press Accept.' };
  if (p.mergeable === 'CONFLICTING') return { why: 'It no longer fits what is on GitHub (a conflict).', fix: 'A developer combines them first.' };
  return null;
}
function projectDir(project, dirOf) {
  const dir = dirOf(project);
  if (!dir) throw new Refused(`CHIP doesn’t know the ${project} project’s folder.`, 'Check the project in Settings, then try again.');
  return dir;
}
/** The pull request's changes, fetched (read only on GitHub's side) and scanned. */
function prRange(dir, p, terms) {
  tryGit(dir, ['fetch', '-q', '--no-tags', 'origin', `refs/heads/${p.baseRefName}`, `refs/pull/${p.number}/head`], { timeout: 30000 });
  const base = (tryGit(dir, ['ls-remote', '--heads', 'origin', `refs/heads/${p.baseRefName}`], { timeout: 8000 }) ?? '').split(/\s/)[0];
  if (!known(dir, base) || !known(dir, p.headRefOid)) throw new Refused('CHIP could not read this pull request’s changes from GitHub.', 'Check the Mac is online, then try again.');
  const range = [`${base}..${p.headRefOid}`];
  const words = [{ where: 'the pull request’s title and description', place: 'the pull request’s title and description', text: `${p.title}\n${p.body ?? ''}` }];
  return { range, scan: scanRange(dir, range, { terms, also: words }) };
}
export function acceptView(project, number, { dirOf, nameOf = (x) => x, gh = ghRun, terms } = {}) {
  const dir = projectDir(project, dirOf);
  const p = prNow(dir, number, gh);
  const { range, scan } = prRange(dir, p, terms);
  const url = tryGit(dir, ['remote', 'get-url', '--push', 'origin']);
  const v = describe({ id: project, name: nameOf(project), dir, branch: p.headRefName, remote: 'origin', remoteBranch: p.baseRefName, url }, range, { scan, act: 'accept' });
  const picture = firstPicture(p.body ?? '');
  return { ...v, repo: undefined, project, number: p.number, title: p.title, base: p.baseRefName, intoMain: intoMain(p.baseRefName), open: p.state === 'OPEN', blocked: notReady(p), pictures: picture ? [picture] : null, dev: { ...v.dev, to: p.baseRefName, head: p.headRefOid } };
}
export function acceptPr(project, numbers, { head: seen, listedOpen, dirOf, gh = ghRun, terms, log } = {}) {
  const dir = projectDir(project, dirOf);
  const nums = [...new Set((numbers ?? []).map(Number))];
  if (nums.length !== 1) throw new Refused('Accept takes one pull request at a time.', 'Press Accept on its own card.');
  const p = prNow(dir, nums[0], gh);
  const stop = notReady(p);
  if (stop) throw new Refused(stop.why, stop.fix);
  if (seen && seen !== p.headRefOid) throw new Refused('New changes arrived since you looked.', 'Close this, open View again, then press Accept.');
  const { range, scan } = prRange(dir, p, terms);
  if (!scan.ok) throw new Refused(`The scan found ${plural(scan.hits.length, 'thing')} that must not go to ${p.baseRefName}.`, 'Fix each one (View lists them), then press Accept again.', { hits: scan.hits });
  const count = Number(git(dir, ['rev-list', '--count', ...range]));
  // GitHub is asked once more right before the merge: the target may have been changed (to main) while the scan ran
  const last = prNow(dir, p.number, gh);
  const late = notReady(last) ?? (last.baseRefName !== p.baseRefName ? { why: 'Where it merges changed since you looked.', fix: 'Close this, open View again, then press Accept.' } : null);
  if (late) throw new Refused(late.why, late.fix);
  // only the version that was scanned: GitHub refuses if the pull request moved; never --admin, its branch stays
  gh(dir, ['pr', 'merge', String(p.number), '--merge', '--match-head-commit', p.headRefOid]);
  let merged = null;
  try {
    merged = prNow(dir, p.number, gh).mergeCommit?.oid ?? null;
  } catch {}
  const l = readLog(log);
  (l.accepted ??= {})[project] = { number: p.number, title: p.title, base: p.baseRefName, merge: merged, count, at: new Date().toISOString() };
  writeLog(l, log);
  return { ok: true, act: 'accept', count, said: `Pull request #${p.number} is in ${p.baseRefName}${merged ? ` (${merged.slice(0, 7)})` : ''}: ${plural(count, 'change')}.` };
}
function lastAccept(project, log) {
  const rec = readLog(log).accepted?.[project];
  if (!rec) throw new Refused('CHIP has no accepted pull request to take back here.', 'Only a pull request accepted from CHIP can be undone here.');
  return rec;
}
export function revertView(project, { log } = {}) {
  const rec = lastAccept(project, log);
  const toMain = intoMain(rec.base);
  const base = rec.base || 'main';
  return {
    project,
    act: 'revert',
    number: rec.number,
    count: rec.count,
    intoMain: toMain,
    changes: [`A new pull request opens that takes “${rec.title}” back out of ${base}.`, toMain ? `${base} does not change until you merge that new one on GitHub.` : `${base} does not change until you Accept that new one.`],
    why: ['It undoes the pull request you accepted from CHIP.'],
    touches: { parts: [], pages: [], other: ['A new pull request on GitHub'] },
    risk: { word: 'Low', wrong: 'Opening it changes nothing in the app.' },
    pictures: null,
    scan: null,
    dev: { prs: [{ number: rec.number, title: rec.title, branch: null, by: rec.base }] },
  };
}
export function revertPr(project, { dirOf, gh = ghRun, log } = {}) {
  const rec = lastAccept(project, log);
  const dir = projectDir(project, dirOf);
  const out = String(gh(dir, ['pr', 'revert', String(rec.number), '--title', `Takes back “${rec.title}”, because it was undone from CHIP.`, '--body', `Takes back pull request #${rec.number}.`]) ?? '');
  const made = out.match(/\/pull\/(\d+)/)?.[1];
  const l = readLog(log);
  delete l.accepted[project];
  writeLog(l, log);
  // Undo only ever opens a pull request; into main it is hers to merge on GitHub
  const next = intoMain(rec.base) ? `${MAIN_LINE}: merge it there once its checks pass.` : 'Accept it once its checks pass.';
  return { ok: true, act: 'revert', count: 1, said: `A pull request that takes #${rec.number} back is open${made ? ` (#${made})` : ''}. ${next}` };
}

/* ---------- close (old pull requests, or one into main), and reopen as their Undo ---------- */
const ghRun = (dir, args) => execFileSync('gh', args, { cwd: dir, encoding: 'utf8', timeout: 20000, stdio: ['ignore', 'pipe', 'pipe'] });
function checkListed(numbers, listed) {
  const nums = [...new Set((numbers ?? []).map(Number))];
  if (!nums.length || nums.some((n) => !Number.isInteger(n) || n <= 0)) throw new Refused('No pull requests were named.', 'Close this and use Check again.');
  const by = new Map(listed.map((p) => [Number(p.number), p]));
  const stray = nums.filter((n) => !by.has(n));
  if (stray.length) throw new Refused(`${plural(stray.length, 'pull request')} on that card ${stray.length === 1 ? 'is' : 'are'} no longer replaced by a newer one.`, 'Use Check again; CHIP closes only what the card lists now.');
  return nums.map((n) => by.get(n));
}
/** What Close may close: the pull requests the card lists as replaced, or one open pull request into main (its card has
 *  no Accept). Both are read now, from GitHub's own data, never taken from the browser. */
async function closable(project, numbers, { listed, dirOf, gh }) {
  const replaced = await listed(project);
  const nums = [...new Set((numbers ?? []).map(Number))];
  if (nums.length === 1 && Number.isInteger(nums[0]) && nums[0] > 0 && !replaced.some((p) => Number(p.number) === nums[0])) {
    const p = prNow(projectDir(project, dirOf), nums[0], gh);
    if (p.state === 'OPEN' && intoMain(p.baseRefName)) return [{ number: nums[0], title: p.title, branch: p.headRefName, replacedBy: null }];
  }
  return checkListed(numbers, replaced);
}
/** Of the pull requests CHIP closed here, the ones named (all of them when none is named). */
const closedHere = (project, numbers, log) => {
  const all = readLog(log).closed[project]?.prs ?? [];
  const named = new Set((numbers ?? []).map(Number).filter(Boolean));
  return named.size ? all.filter((p) => named.has(Number(p.number))) : all;
};
export async function prsView(project, numbers, { listed, dirOf, gh = ghRun, closedLog = false, log } = {}) {
  const list = closedLog ? closedHere(project, numbers, log) : await closable(project, numbers, { listed, dirOf, gh });
  const unmerged = list.length > 0 && list.every((p) => p.replacedBy == null); // into main, closed without merging
  const landed = list.some((p) => typeof p.replacedBy !== 'number');
  return {
    project,
    act: closedLog ? 'reopen' : 'close',
    count: list.length,
    changes: [
      closedLog
        ? `The ${plural(list.length, unmerged ? 'pull request' : 'old pull request')} ${list.length === 1 ? 'opens' : 'open'} again on GitHub, as before.`
        : unmerged
          ? 'Nothing in the app changes: the pull request closes **without being merged**; its branch and work stay.'
          : `Nothing in the app changes: ${list.length === 1 ? 'this pull request only holds' : 'these pull requests only hold'} work that is already ${landed ? 'on GitHub' : 'in the newer one'}.`,
    ],
    why: [unmerged ? `${MAIN_LINE}, so CHIP can only close it from here.` : landed ? 'Everything they changed has already landed.' : 'The newest pull request holds everything they changed, so keeping them open only adds noise.'],
    touches: { parts: [], pages: [], other: ['Pull requests on GitHub (no code changes)'] },
    risk: { word: 'Low', wrong: unmerged ? 'Its change does not reach main unless it is opened again.' : 'Someone looking for an old pull request finds it closed; its branch and work stay.' },
    pictures: null,
    scan: null,
    dev: { prs: list.map((p) => ({ number: p.number, title: p.title, branch: p.branch ?? null, by: p.replacedBy })) },
  };
}
export async function closePrs(project, numbers, { listed, dirOf, gh = ghRun, log } = {}) {
  const list = await closable(project, numbers, { listed, dirOf, gh });
  const dir = projectDir(project, dirOf);
  const done = [];
  for (const p of list) {
    gh(dir, ['pr', 'close', String(p.number), '--comment', typeof p.replacedBy === 'number' ? `Replaced by #${p.replacedBy}.` : p.replacedBy == null ? 'Closed from CHIP without merging.' : `Already in ${p.replacedBy}.`]);
    done.push({ number: p.number, title: p.title, replacedBy: p.replacedBy });
    // written after each one, so Undo has whatever did close even if the next one fails; earlier closes are kept, so
    // each one's Undo still finds it
    const l = readLog(log);
    const earlier = (l.closed[project]?.prs ?? []).filter((x) => Number(x.number) !== Number(p.number));
    l.closed[project] = { prs: [...earlier, done.at(-1)], at: new Date().toISOString() };
    writeLog(l, log);
  }
  const unmerged = list.every((p) => p.replacedBy == null);
  return { ok: true, act: 'close', count: done.length, said: `${plural(done.length, unmerged ? 'pull request' : 'old pull request')} closed on GitHub${unmerged ? ' without merging' : ''}. Undo opens ${done.length === 1 ? 'it' : 'them'} again.` };
}
export function reopenPrs(project, numbers, { dirOf, gh = ghRun, log } = {}) {
  const these = closedHere(project, numbers, log);
  if (!these.length) throw new Refused('CHIP has no closed pull requests to open again.', 'Only pull requests closed from CHIP can be reopened here.');
  const dir = projectDir(project, dirOf);
  for (const p of these) {
    gh(dir, ['pr', 'reopen', String(p.number)]);
    const l = readLog(log);
    const left = (l.closed[project]?.prs ?? []).filter((x) => Number(x.number) !== Number(p.number));
    if (left.length) l.closed[project].prs = left;
    else delete l.closed[project];
    writeLog(l, log);
  }
  return { ok: true, act: 'reopen', count: these.length, said: `${plural(these.length, 'pull request')} open again on GitHub.` };
}

/* ---------- the routes ---------- */
/** repos(): the repos a card names; listed(project): its replaced pull requests now; dirOf(project): its folder;
 *  nameOf(project): its name; changed(): drop the kept reads so the card goes at once. */
export function githubRoutes({ origins, repos, listed, dirOf, nameOf, changed = () => {}, terms, gh, log }) {
  const r = express.Router();
  const ok = (req, res, write) => {
    const o = req.get('origin');
    // a View reads from GitHub too, so another website's page may not call it even without an Origin (an <img> or a link)
    if (req.get('sec-fetch-site') === 'cross-site' || (o ? !origins.has(o) : write)) {
      res.status(403).json({ ok: false, error: 'origin not allowed', why: 'That request did not come from CHIP.', fix: 'Use the button inside CHIP.' });
      return false;
    }
    return true;
  };
  const route = (write, fn) => async (req, res) => {
    if (!ok(req, res, write)) return;
    try {
      const out = await fn(req);
      if (write) changed();
      res.json(out);
    } catch (e) {
      if (e.refused) return res.status(409).json({ ok: false, refused: true, why: e.message, fix: e.fix, hits: e.hits ?? [] });
      console.error('[CHIP github]', String(e.stack ?? e).split('\n').slice(0, 4).join('\n'));
      res.status(500).json({ ok: false, why: 'GitHub or git said no.', fix: 'Nothing was changed on GitHub you did not ask for. Try again, or ask a developer to look at the server log.' });
    }
  };
  const ctx = () => ({ repos: repos(), terms: terms?.(), log });
  const id = (req) => String(req.params.repo).slice(0, 40);
  r.get('/github/repo/:repo/view', route(false, (req) => {
    const act = String(req.query.act ?? 'push');
    if (act === 'update') return updateView(id(req), ctx());
    if (act === 'undo') return undoView(id(req), ctx());
    return pushView(id(req), ctx());
  }));
  r.post('/github/repo/:repo/push', express.json(), route(true, (req) => push(id(req), { branch: typeof req.body?.branch === 'string' ? req.body.branch : null, head: seen(req) }, ctx())));
  r.post('/github/repo/:repo/update', express.json(), route(true, (req) => update(id(req), ctx())));
  r.post('/github/repo/:repo/undo', express.json(), route(true, (req) => undoPush(id(req), ctx())));
  const nums = (q) => (Array.isArray(q) ? q : String(q ?? '').split(',')).map(Number).filter(Boolean);
  const project = (req) => String(req.params.project).slice(0, 40);
  const prCtx = () => ({ dirOf, nameOf, gh, terms: terms?.(), log });
  const seen = (req) => (typeof req.body?.head === 'string' ? req.body.head : null);
  r.get('/github/prs/:project/view', route(false, (req) => {
    const act = String(req.query.act ?? 'close');
    if (act === 'accept') return acceptView(project(req), nums(req.query.numbers)[0], prCtx());
    const named = (v) => ({ name: nameOf?.(project(req)) ?? project(req), ...v });
    if (act === 'revert') return named(revertView(project(req), { log }));
    return prsView(project(req), nums(req.query.numbers), { listed, dirOf, gh, closedLog: act === 'reopen', log }).then(named);
  }));
  r.post('/github/prs/:project/accept', express.json(), route(true, (req) => acceptPr(project(req), nums(req.body?.numbers), { ...prCtx(), head: seen(req) })));
  r.post('/github/prs/:project/revert', express.json(), route(true, (req) => revertPr(project(req), prCtx())));
  r.post('/github/prs/:project/close', express.json(), route(true, (req) => closePrs(String(req.params.project), nums(req.body?.numbers), { listed, dirOf, gh, log })));
  r.post('/github/prs/:project/reopen', express.json(), route(true, (req) => reopenPrs(String(req.params.project), nums(req.body?.numbers), { dirOf, gh, log })));
  return r;
}
