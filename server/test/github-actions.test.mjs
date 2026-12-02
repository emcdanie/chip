// Push, Update, Close and Undo from a GitHub card (26 Nov), proved against a throwaway bare repo on this Mac as the
// "GitHub": nothing here reaches the real GitHub. Every write refuses other websites; the scan refuses private words,
// keys, personal paths, .env files and email addresses without repeating them; main and force are never used; Undo takes
// a push back in one new change; Update is fast-forward only; Close touches only the listed pull requests. And the cards
// go as soon as their source changes.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { request } from 'node:http';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

process.env.BELLA_DIR ??= join(process.env.HOME, 'DEV', 'bella-parts');
const root = mkdtempSync(join(tmpdir(), 'chip-github-'));
process.env.CHIP_GITHUB_LOG = join(root, 'log.json');
const { githubRoutes, scanRange, touchesOf, whyOf, whatOf, riskOf, pushView, undoPush } = await import('../lib/github-actions.mjs');
const { gitItems, refStamp } = await import('../lib/needs.mjs');
const { appOrigins } = await import('../lib/origin.mjs');

const g = (cwd, ...a) => execFileSync('git', ['-C', cwd, ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const bare = join(root, 'github.git');
const work = join(root, 'work');
const other = join(root, 'other');
execFileSync('git', ['init', '--bare', '-q', '-b', 'main', bare]);
execFileSync('git', ['clone', '-q', bare, work], { stdio: 'ignore' });
for (const d of [work]) (g(d, 'config', 'user.email', 'bot@users.noreply.github.com'), g(d, 'config', 'user.name', 'test'));
g(work, 'checkout', '-q', '-b', 'main');
writeFileSync(join(work, 'README.md'), 'one\n');
g(work, 'add', '.');
g(work, 'commit', '-q', '-m', 'first');
g(work, 'push', '-q', '-u', 'origin', 'main');
g(work, 'checkout', '-q', '-b', 'chip/feature');
writeFileSync(join(work, 'README.md'), 'two\n');
g(work, 'commit', '-q', '-am', 'start');
g(work, 'push', '-q', '-u', 'origin', 'chip/feature');
const TERM = 'Zebrafinch';
const terms = () => ['# a comment line is ignored', TERM].filter((t) => !t.startsWith('#'));
const repos = () => [{ id: 'test', name: 'Test', dir: work, branch: g(work, 'rev-parse', '--abbrev-ref', 'HEAD') }];

let changed = 0;
const ghCalls = [];
// a stand-in gh: pr view answers from here, merge really merges into the throwaway "GitHub", nothing reaches the real one
let pull = null;
let retarget = null; // the base the pull request moves to after it is next read
let fakeGh = (dir, args) => {
  ghCalls.push([dir, ...args]);
  if (args[1] === 'view') {
    const said = JSON.stringify(pull);
    if (retarget) (pull = { ...pull, baseRefName: retarget }), (retarget = null);
    return said;
  }
  if (args[1] === 'merge') {
    const w = join(root, 'merger');
    rmSync(w, { recursive: true, force: true });
    execFileSync('git', ['clone', '-q', '-b', pull.baseRefName, bare, w], { stdio: 'ignore' });
    g(w, 'fetch', '-q', 'origin', `refs/pull/${pull.number}/head`);
    g(w, '-c', 'user.email=bot@users.noreply.github.com', '-c', 'user.name=test', 'merge', '--no-ff', '-q', '-m', 'Merge pull request', pull.headRefOid);
    g(w, 'push', '-q', 'origin', pull.baseRefName);
    pull = { ...pull, state: 'MERGED', mergeCommit: { oid: g(w, 'rev-parse', 'HEAD') } };
  }
  if (args[1] === 'revert') return 'https://github.com/x/y/pull/12\n';
  return '';
};
const listedNow = [{ number: 1, title: 'old one', branch: 'a', replacedBy: 4 }, { number: 2, title: 'old two', branch: 'b', replacedBy: 4 }];
const app = express();
const server = app.listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const port = server.address().port;
const own = `http://localhost:${port}`;
app.use(githubRoutes({ origins: appOrigins(port), repos, terms, listed: async () => listedNow, dirOf: (p) => (p === 'chip' ? work : null), gh: (dir, args) => fakeGh(dir, args), changed: () => changed++ }));
after(() => (server.close(), rmSync(root, { recursive: true, force: true })));
const call = (method, path, body, origin = own) => fetch(`http://127.0.0.1:${port}${path}`, { method, headers: { 'Content-Type': 'application/json', ...(origin ? { Origin: origin } : {}) }, body: body ? JSON.stringify(body) : undefined });
const commit = (file, text, msg) => (writeFileSync(join(work, file), text), g(work, 'add', file), g(work, 'commit', '-q', '-m', msg));
const tipOnGithub = (b = 'chip/feature') => g(bare, 'rev-parse', b);

test('every write refuses another website and a request with no origin; nothing moves on GitHub', async () => {
  commit('a.txt', 'hello\n', 'The Work board shows a tidy card, so the list is easier to scan.');
  const before = tipOnGithub();
  for (const [path, body] of [['/github/repo/test/push', { branch: 'chip/feature' }], ['/github/repo/test/undo'], ['/github/repo/test/update'], ['/github/prs/chip/close', { numbers: [1] }], ['/github/prs/chip/reopen'], ['/github/prs/chip/accept', { numbers: [7] }], ['/github/prs/chip/revert']]) {
    assert.equal((await call('POST', path, body, 'https://evil.example')).status, 403, `${path} from another site`);
    assert.equal((await call('POST', path, body, null)).status, 403, `${path} with no origin`);
  }
  assert.equal((await call('GET', '/github/repo/test/view', null, 'https://evil.example')).status, 403, 'View from another site');
  for (const path of ['/github/repo/test/view?act=update', '/github/prs/chip/view?act=accept&numbers=7']) {
    const r = await new Promise((done) => request({ host: '127.0.0.1', port, path, headers: { 'sec-fetch-site': 'cross-site' } }, done).end());
    assert.equal(r.statusCode, 403, `${path} loaded by another website with no Origin`);
  }
  assert.equal(tipOnGithub(), before, 'GitHub did not move');
  assert.equal(ghCalls.length, 0, 'gh was never run');
});

test('View says what changes, why, what it touches and the risk, from the commits; the developer detail is separate', async () => {
  const r = await call('GET', '/github/repo/test/view?act=push');
  const v = await r.json();
  assert.equal(r.status, 200);
  assert.deepEqual(v.changes, ['The Work board shows a tidy card.'], 'what changed, without its reason');
  assert.deepEqual(v.why, ['The list is easier to scan.']);
  assert.equal(v.scan.ok, true);
  assert.equal(v.dev.branch, 'chip/feature');
  assert.deepEqual(v.dev.files, ['a.txt']);
  assert.ok(!JSON.stringify({ changes: v.changes, touches: v.touches }).includes('a.txt'), 'no file path in the plain part');
});

test('Push saves the named branch only, reports from..to, and the card goes at once', async () => {
  assert.equal(gitItems(repos()).filter((i) => i.id === 'ahead-test').length, 1, 'the Push card is there');
  const before = tipOnGithub();
  const bad = await call('POST', '/github/repo/test/push', { branch: 'main' });
  assert.equal(bad.status, 409, 'another branch than the card names is refused');
  const r = await call('POST', '/github/repo/test/push', { branch: 'chip/feature' });
  const j = await r.json();
  assert.equal(r.status, 200, JSON.stringify(j));
  assert.equal(j.count, 1);
  assert.equal(j.from, before.slice(0, 7));
  assert.equal(tipOnGithub(), g(work, 'rev-parse', 'HEAD'));
  assert.equal(g(bare, 'rev-parse', 'main'), g(work, 'rev-parse', 'main'), 'main on GitHub did not move');
  assert.ok(changed > 0, 'the kept reads were dropped');
  assert.equal(gitItems(repos()).filter((i) => i.id === 'ahead-test').length, 0, 'the card recomputes: GitHub has it now');
});

test('Undo opens its own View, then takes the push back in one new change, pushed the same way', async () => {
  const v = await (await call('GET', '/github/repo/test/view?act=undo')).json();
  assert.equal(v.act, 'undo');
  assert.equal(v.count, 1);
  const pushed = tipOnGithub();
  const r = await call('POST', '/github/repo/test/undo');
  assert.equal(r.status, 200, JSON.stringify(await r.clone().json()));
  const now = tipOnGithub();
  assert.notEqual(now, pushed);
  assert.equal(g(bare, 'rev-parse', `${now}^`), pushed, 'one new change on top: no force, history kept');
  assert.throws(() => g(bare, 'cat-file', '-e', `${now}:a.txt`), 'the file the push added is gone again');
  assert.equal(g(work, 'rev-parse', 'HEAD'), now, 'this Mac follows');
  assert.equal((await call('POST', '/github/repo/test/undo')).status, 409, 'a second Undo has nothing to take back');
});

test('the scan refuses private words, keys, personal paths, .env files and emails, and never repeats them', async () => {
  const home = ['', 'Users', 'someone', 'x'].join('/');
  commit('b.txt', `see ${home}\n`, `Adds notes for ${TERM}`);
  commit('.env', 'X=1\n', 'Keys');
  commit('c.txt', `token ghp_${'a'.repeat(36)}\nmail ${['person', 'company.co'].join('@')}\nok bot@users.noreply.github.com\n`, 'More');
  const before = tipOnGithub();
  const r = await call('POST', '/github/repo/test/push', { branch: 'chip/feature' });
  const j = await r.json();
  assert.equal(r.status, 409);
  assert.equal(j.refused, true);
  const kinds = new Set(j.hits.map((h) => h.kind));
  for (const k of ['nda', 'path', 'env', 'secret', 'email']) assert.ok(kinds.has(k), `${k} tripped`);
  assert.equal(j.hits.filter((h) => h.kind === 'email').length, 1, 'the no-reply address passes');
  const said = JSON.stringify(j);
  assert.ok(!said.includes(TERM) && !said.includes('someone') && !said.includes('company.co') && !said.includes('ghp_'), 'what tripped is named by kind and place, never repeated');
  assert.match(j.hits.find((h) => h.kind === 'nda').what, /^term 1 tripped$/);
  assert.ok(j.hits.every((h) => h.fix), 'each hit says how to fix it');
  assert.equal(tipOnGithub(), before, 'nothing was pushed');
  g(work, 'reset', '-q', '--hard', 'HEAD~3');
});

test('a missing private-words list refuses rather than pass unchecked', () => {
  const s = scanRange(work, ['HEAD~1..HEAD'], { terms: null });
  assert.equal(s.ok, false);
});

test('main is never pushed from a card', async () => {
  g(work, 'checkout', '-q', 'main');
  commit('m.txt', 'm\n', 'On main');
  const r = await call('POST', '/github/repo/test/push', { branch: 'main' });
  assert.equal(r.status, 409);
  assert.match((await r.json()).why, /never pushes to main/);
  assert.equal(pushView('test', { repos: repos(), terms: [] }).main, true);
  g(work, 'reset', '-q', '--hard', 'HEAD~1');
  g(work, 'checkout', '-q', 'chip/feature');
});

test('the kept Needs you is read again at once after a push, from CHIP or by hand', () => {
  commit('stamp.txt', 's\n', 'A change to save');
  const waiting = refStamp(repos());
  assert.equal(refStamp(repos()), waiting, 'unchanged while nothing moves');
  g(work, 'push', '-q', 'origin', 'chip/feature'); // by hand, outside CHIP
  assert.notEqual(refStamp(repos()), waiting, 'the push moved what the kept read was made from');
  assert.equal(gitItems(repos()).filter((i) => i.id === 'ahead-test').length, 0);
});

test('Update adds GitHub’s changes only as a fast-forward, and says why when it cannot', async () => {
  execFileSync('git', ['clone', '-q', '-b', 'chip/feature', bare, other], { stdio: 'ignore' });
  g(other, 'config', 'user.email', 'bot@users.noreply.github.com');
  g(other, 'config', 'user.name', 'test');
  writeFileSync(join(other, 'o.txt'), 'o\n');
  g(other, 'add', '.');
  g(other, 'commit', '-q', '-m', 'From elsewhere');
  g(other, 'push', '-q', 'origin', 'chip/feature');
  assert.equal(gitItems(repos()).filter((i) => i.id === 'behind-test').length, 1, 'the Update card is there');
  assert.equal(gitItems(repos()).find((i) => i.id === 'behind-test').action.label, 'Update');
  const r = await call('POST', '/github/repo/test/update');
  const j = await r.json();
  assert.equal(r.status, 200, JSON.stringify(j));
  assert.equal(j.count, 1);
  assert.equal(readFileSync(join(work, 'o.txt'), 'utf8'), 'o\n');
  assert.equal(gitItems(repos()).filter((i) => i.id === 'behind-test').length, 0, 'the card goes');
  // both moved: refused, nothing mixed
  writeFileSync(join(other, 'o.txt'), 'o2\n');
  g(other, 'commit', '-q', '-am', 'There');
  g(other, 'push', '-q', 'origin', 'chip/feature');
  commit('h.txt', 'h\n', 'Here');
  const here = g(work, 'rev-parse', 'HEAD');
  const d = await call('POST', '/github/repo/test/update');
  assert.equal(d.status, 409);
  assert.match((await d.json()).why, /both changed/);
  assert.equal(g(work, 'rev-parse', 'HEAD'), here, 'this Mac did not move');
});

test('Close touches only the listed pull requests, with a comment; Undo reopens them', async () => {
  const stray = await call('POST', '/github/prs/chip/close', { numbers: [1, 9] });
  assert.equal(stray.status, 409, 'a number the card does not list is refused');
  assert.equal(ghCalls.length, 0);
  const v = await (await call('GET', '/github/prs/chip/view?numbers=1,2')).json();
  assert.equal(v.risk.word, 'Low');
  const r = await call('POST', '/github/prs/chip/close', { numbers: [1, 2] });
  assert.equal(r.status, 200);
  assert.deepEqual(ghCalls.map((c) => c.slice(1, 4)), [['pr', 'close', '1'], ['pr', 'close', '2']]);
  assert.ok(ghCalls.every((c) => c[0] === work && c.includes('--comment')));
  const u = await call('POST', '/github/prs/chip/reopen');
  assert.equal(u.status, 200);
  assert.deepEqual(ghCalls.slice(2).map((c) => c.slice(1, 4)), [['pr', 'reopen', '1'], ['pr', 'reopen', '2']]);
});

test('Push sends only the version View showed, and never a tag along with it', async () => {
  g(work, 'fetch', '-q', 'origin');
  g(work, 'reset', '-q', '--hard', 'origin/chip/feature'); // the test above left both sides moved
  commit('v.txt', 'v\n', 'Seen');
  const seen = (await (await call('GET', '/github/repo/test/view?act=push')).json()).dev.head;
  commit('w.txt', 'w\n', 'Arrived after the look');
  const before = tipOnGithub();
  const late = await call('POST', '/github/repo/test/push', { branch: 'chip/feature', head: seen });
  assert.equal(late.status, 409);
  assert.match((await late.json()).why, /since you looked/);
  assert.equal(tipOnGithub(), before);
  g(work, 'config', 'push.followTags', 'true');
  g(work, 'tag', '-a', '-m', 'a tag', 'v-test');
  assert.equal((await call('POST', '/github/repo/test/push', { branch: 'chip/feature' })).status, 200);
  assert.equal(g(bare, 'tag', '-l'), '', 'no tag went to GitHub');
  g(work, 'config', '--unset', 'push.followTags');
  g(work, 'tag', '-d', 'v-test');
});

test('Undo takes back a push that holds a merge, and moves the branch in whichever folder has it', async () => {
  g(work, 'checkout', '-q', '-b', 'side');
  commit('s.txt', 's\n', 'On a side branch');
  g(work, 'checkout', '-q', 'chip/feature');
  commit('f.txt', 'f\n', 'Beside it');
  g(work, 'merge', '-q', '--no-ff', '-m', 'Both together', 'side');
  const before = tipOnGithub();
  assert.equal((await call('POST', '/github/repo/test/push', { branch: 'chip/feature' })).status, 200);
  // the branch is checked out in another folder, as BELLA's is: that folder's files must follow, not look changed
  const tree = join(root, 'tree');
  g(work, 'checkout', '-q', 'side');
  g(work, 'worktree', 'add', '-q', tree, 'chip/feature');
  const named = () => [{ id: 'test', name: 'Test', dir: work, branch: 'chip/feature' }];
  const done = undoPush('test', { repos: named(), terms: [] });
  assert.match(done.said, /taken back/);
  assert.equal(g(bare, 'rev-parse', 'chip/feature^{tree}'), g(bare, 'rev-parse', `${before}^{tree}`), 'GitHub has the files it had before');
  assert.equal(g(tree, 'rev-parse', 'HEAD'), tipOnGithub());
  assert.equal(g(tree, 'status', '--porcelain'), '', 'the other folder is clean');
  g(work, 'worktree', 'remove', tree);
  g(work, 'checkout', '-q', 'chip/feature');
  g(work, 'branch', '-q', '-D', 'side');
});

test('the scan reads file names, the branch name and what a merge itself added, and hides a private file name', () => {
  const start = g(work, 'rev-parse', 'HEAD');
  commit(`${TERM}-notes.txt`, 'plain\n', 'Notes');
  let s = scanRange(work, [`${start}..HEAD`], { terms: [TERM] });
  assert.equal(s.ok, false);
  assert.ok(!JSON.stringify(s).includes(TERM), 'the file name is not repeated');
  g(work, 'reset', '-q', '--hard', start);
  g(work, 'checkout', '-q', '-b', 'side2');
  commit('p.txt', 'p\n', 'Side');
  g(work, 'checkout', '-q', 'chip/feature');
  commit('q.txt', 'q\n', 'Main line');
  g(work, 'merge', '-q', '--no-ff', '--no-commit', 'side2');
  writeFileSync(join(work, 'q.txt'), `q ${TERM}\n`);
  g(work, 'commit', '-q', '-am', 'Merged');
  s = scanRange(work, [`${start}..HEAD`], { terms: [TERM] });
  assert.equal(s.ok, false, 'a line added only by the merge is caught');
  assert.equal(scanRange(work, [`${start}..${start}`], { terms: [TERM], also: [{ where: 'the branch name', place: 'the branch name', text: `x/${TERM}` }] }).ok, false);
  g(work, 'reset', '-q', '--hard', start);
  g(work, 'branch', '-q', '-D', 'side2');
  commit('+.txt', '++ mail ' + ['person', 'company.co'].join('@') + '\n', 'Plus');
  assert.equal(scanRange(work, [`${start}..HEAD`], { terms: [] }).ok, false, 'a line that starts with ++ is read');
  g(work, 'reset', '-q', '--hard', start);
});

test('Accept merges one pull request, only the scanned version with passed checks; Undo opens one that takes it back', async () => {
  g(work, 'push', '-q', 'origin', 'main:refs/heads/chip/next'); // a target that is not main
  g(work, 'checkout', '-q', '-b', 'chip/topic', 'main');
  commit('t.txt', 't\n', 'The board loads sooner, so she waits less.');
  const head = g(work, 'rev-parse', 'HEAD');
  g(work, 'push', '-q', 'origin', 'chip/topic', `${head}:refs/pull/7/head`);
  g(work, 'checkout', '-q', 'chip/feature');
  const open = { number: 7, title: 'The board loads sooner', body: '', state: 'OPEN', isDraft: false, headRefName: 'chip/topic', headRefOid: head, baseRefName: 'chip/next', url: 'https://github.com/x/y/pull/7', statusCheckRollup: [{ status: 'COMPLETED', conclusion: 'SUCCESS' }], mergeable: 'MERGEABLE', mergeCommit: null };
  const main = g(bare, 'rev-parse', 'main');
  const next = g(bare, 'rev-parse', 'chip/next');
  ghCalls.length = 0;
  for (const [change, why] of [[{ statusCheckRollup: [{ status: 'IN_PROGRESS' }] }, /checks/], [{ statusCheckRollup: [] }, /checks/], [{ isDraft: true }, /draft/], [{ mergeable: 'CONFLICTING' }, /conflict/], [{ state: 'CLOSED' }, /closed/]]) {
    pull = { ...open, ...change };
    const r = await call('POST', '/github/prs/chip/accept', { numbers: [7] });
    assert.equal(r.status, 409);
    assert.match((await r.json()).why, why);
  }
  pull = { ...open, body: `about ${TERM}` };
  const blocked = await call('POST', '/github/prs/chip/accept', { numbers: [7] });
  assert.equal(blocked.status, 409);
  assert.ok(!JSON.stringify(await blocked.json()).includes(TERM));
  pull = open;
  assert.match((await (await call('POST', '/github/prs/chip/accept', { numbers: [7], head: main })).json()).why, /since you looked/);
  assert.equal((await call('POST', '/github/prs/chip/accept', { numbers: [7, 8] })).status, 409);
  assert.ok(!ghCalls.some((c) => c[2] === 'merge'), 'nothing was merged by any refusal');
  assert.equal(g(bare, 'rev-parse', 'chip/next'), next);
  const v = await (await call('GET', '/github/prs/chip/view?act=accept&numbers=7')).json();
  assert.equal(v.blocked, null);
  assert.equal(v.base, 'chip/next');
  assert.equal(v.intoMain, false);
  assert.deepEqual(v.changes, ['The board loads sooner.']);
  assert.equal(v.scan.ok, true);
  assert.equal(v.dev.head, head);
  const r = await call('POST', '/github/prs/chip/accept', { numbers: [7], head });
  const j = await r.json();
  assert.equal(r.status, 200, JSON.stringify(j));
  assert.match(j.said, /#7 is in chip\/next \([0-9a-f]{7}\): 1 change/);
  assert.deepEqual(ghCalls.find((c) => c[2] === 'merge').slice(1), ['pr', 'merge', '7', '--merge', '--match-head-commit', head]);
  assert.notEqual(g(bare, 'rev-parse', 'chip/next'), next);
  assert.equal(g(bare, 'rev-parse', 'main'), main, 'main did not move');
  assert.equal((await (await call('GET', '/github/prs/chip/view?act=revert')).json()).number, 7);
  const u = await (await call('POST', '/github/prs/chip/revert')).json();
  assert.match(u.said, /\(#12\)/);
  assert.deepEqual(ghCalls.at(-1).slice(1, 4), ['pr', 'revert', '7']);
  assert.equal((await call('POST', '/github/prs/chip/revert')).status, 409, 'nothing left to take back');
});

/** An open, passing pull request into `base`, with its head on the throwaway "GitHub" as a real one has. */
function openPull(number, base) {
  g(work, 'checkout', '-q', '-b', `chip/pr${number}`, 'main');
  commit(`pr${number}.txt`, 'x\n', `Change ${number} is easier to read.`);
  const head = g(work, 'rev-parse', 'HEAD');
  g(work, 'push', '-q', 'origin', `chip/pr${number}`, `${head}:refs/pull/${number}/head`);
  g(work, 'checkout', '-q', 'chip/feature');
  return { number, title: `Change ${number}`, body: '', state: 'OPEN', isDraft: false, headRefName: `chip/pr${number}`, headRefOid: head, baseRefName: base, url: `https://github.com/x/y/pull/${number}`, statusCheckRollup: [{ status: 'COMPLETED', conclusion: 'SUCCESS' }], mergeable: 'MERGEABLE', mergeCommit: null };
}

test('no merge into main: Accept is refused from GitHub’s own data at the click, whatever the browser says', async () => {
  const open = openPull(20, 'main');
  const main = g(bare, 'rev-parse', 'main');
  ghCalls.length = 0;
  for (const base of ['main', 'master', '', undefined]) {
    pull = { ...open, baseRefName: base };
    const r = await call('POST', '/github/prs/chip/accept', { numbers: [20], head: open.headRefOid, base: 'chip/next', baseRefName: 'chip/next', intoMain: false });
    assert.equal(r.status, 409, `base ${base}`);
    const j = await r.json();
    assert.match(j.why, /never merges into/);
    assert.match(j.fix, /Main is merged on GitHub/);
  }
  pull = open;
  const w = await (await call('GET', '/github/prs/chip/view?act=accept&numbers=20')).json();
  assert.equal(w.intoMain, true);
  assert.match(w.blocked.why, /never merges into main/);
  // moved to main after the first read, while the scan ran: the second read stops it
  pull = { ...open, baseRefName: 'chip/next' };
  retarget = 'main';
  const late = await call('POST', '/github/prs/chip/accept', { numbers: [20] });
  assert.equal(late.status, 409);
  assert.match((await late.json()).why, /never merges into main/);
  assert.ok(!ghCalls.some((c) => c[2] === 'merge'), 'gh pr merge never ran');
  assert.equal(g(bare, 'rev-parse', 'main'), main, 'main did not move');
});

test('Undo of an accept never merges into main: it only opens the pull request, to be merged on GitHub', async () => {
  // a record whose target is main (kept by an older CHIP)
  writeFileSync(process.env.CHIP_GITHUB_LOG, JSON.stringify({ pushes: {}, closed: {}, accepted: { chip: { number: 20, title: 'Change 20', base: 'main', count: 1 } } }));
  const main = g(bare, 'rev-parse', 'main');
  ghCalls.length = 0;
  const v = await (await call('GET', '/github/prs/chip/view?act=revert')).json();
  assert.equal(v.intoMain, true);
  assert.match(v.changes[1], /until you merge that new one on GitHub/);
  const j = await (await call('POST', '/github/prs/chip/revert')).json();
  assert.match(j.said, /Main is merged on GitHub/);
  assert.doesNotMatch(j.said, /Accept/);
  assert.deepEqual(ghCalls.map((c) => c.slice(1, 3).join(' ')), ['pr revert'], 'one call, and it is not a merge');
  assert.equal(g(bare, 'rev-parse', 'main'), main);
});

test('Close takes one open pull request into main off the list without merging; each Undo reopens its own', async () => {
  writeFileSync(process.env.CHIP_GITHUB_LOG, JSON.stringify({ pushes: {}, closed: {} }));
  const first = openPull(21, 'main');
  ghCalls.length = 0;
  for (const other of [{ ...first, baseRefName: 'chip/next' }, { ...first, state: 'MERGED' }]) {
    pull = other;
    assert.equal((await call('POST', '/github/prs/chip/close', { numbers: [21] })).status, 409, 'only an open one into main, unless the card lists it');
  }
  assert.ok(!ghCalls.some((c) => c[2] === 'close'));
  pull = first;
  const v = await (await call('GET', '/github/prs/chip/view?act=close&numbers=21')).json();
  assert.match(v.changes[0], /without being merged/);
  assert.equal((await call('POST', '/github/prs/chip/close', { numbers: [21] })).status, 200);
  assert.deepEqual(ghCalls.find((c) => c[2] === 'close').slice(1), ['pr', 'close', '21', '--comment', 'Closed from CHIP without merging.']);
  pull = { ...first, number: 22, title: 'Change 22' };
  assert.equal((await call('POST', '/github/prs/chip/close', { numbers: [22] })).status, 200);
  ghCalls.length = 0;
  const seen = await (await call('GET', '/github/prs/chip/view?act=reopen&numbers=21')).json();
  assert.deepEqual(seen.dev.prs.map((p) => p.number), [21]);
  assert.equal((await call('POST', '/github/prs/chip/reopen', { numbers: [21] })).status, 200);
  assert.deepEqual(ghCalls.map((c) => c.slice(1, 4)), [['pr', 'reopen', '21']], 'only its own');
  assert.equal((await call('POST', '/github/prs/chip/reopen', { numbers: [22] })).status, 200);
  assert.equal((await call('POST', '/github/prs/chip/reopen', { numbers: [22] })).status, 409);
  assert.ok(!ghCalls.some((c) => c[2] === 'merge'));
});

test('plain words: parts and pages from paths, the reason from the first sentence, the risk in one word', () => {
  const t = touchesOf(['src/components/Button/Button.tsx', 'app/src/pages/NeedsYouView.jsx', 'app/src/pages/workModel.js', 'server/lib/x.mjs', 'docs/a.md']);
  assert.deepEqual(t.parts, ['Button']);
  assert.deepEqual(t.pages, ['Needs you', 'Work']);
  assert.equal(riskOf(t, ['src/components/Button/Button.tsx']).word, 'High');
  assert.equal(riskOf(touchesOf(['docs/a.md']), ['docs/a.md']).word, 'Low');
  assert.equal(whyOf('Cards now line up, so the board reads at a glance.'), 'The board reads at a glance.');
  assert.equal(whyOf('Cards now line up.'), null, 'no reason given: none invented');
  assert.equal(whatOf('Step shows its state as a dot: Done, Now, so one language is spoken.'), 'Step shows its state as a dot.');
});

test('the Work board reads what needs her and the pull requests on its 15-second tick, not only the cards', async () => {
  const { LIVE_READS } = await import('../../app/src/pages/workModel.js');
  for (const u of ['/needs', '/work/lanes', '/work/board']) assert.ok(LIVE_READS.includes(u), u);
});
