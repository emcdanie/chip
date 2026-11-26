// Starting a card feels alive and ends honestly (26 Nov 2026, "I can start it but then the drawer is empty way too
// long"): the live line from the run's own events; a run that changed nothing as a result, off the board and not
// proposed again; parts with no colour of their own covered; a question never a run; an old drift plan that cannot
// start; a run's questions and what a kept run still waits for.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

process.env.BELLA_DIR ??= join(process.env.HOME, 'DEV', 'bella-parts');
const { gateLine, liveRun, plainStep, whyNothing, fullNotes } = await import('../../app/src/runWords.js');
const { USE_RECOMMENDED, isScratch, questionBrief, questionCard, staleDriftBrief, stillToDo, mergeCard } = await import('../../app/src/runRules.js');
const { driftBatch, driftPlan } = await import('../../app/src/pages/driftPlan.js');
const { boardModel, needsYouCards, projectStats, tableStatus } = await import('../../app/src/pages/workModel.js');
const { markedCountOf, isAnsweredHere } = await import('../../app/src/pages/needsYouModel.js');
const { ownColour, noColourBy, coverSays } = await import('../../app/src/noColour.js');
const { questionsOf, withFollowUp } = await import('../lib/run-questions.mjs');
const { refusal, readEvent, startRun, changedFiles, _putRun, listRuns } = await import('../lib/runs.mjs');
const { noColourOf } = await import('../lib/gaps.mjs');
const { saveIdea } = await import('../lib/lanes.mjs');

const tmp = mkdtempSync(join(tmpdir(), 'chip-feedback-'));
after(() => rmSync(tmp, { recursive: true, force: true }));

const BRIEF = 'Add the missing contrast pairs for 4 parts in BELLA, one commit:\n- Columns: declare the pair.\nFollow BELLA AGENTS.md; no new tokens.';
const nochange = (id, startedAt, extra = {}) => ({ id, title: 'Declare contrast pairs for 4 parts', brief: BRIEF, status: 'nochange', startedAt, steps: [], files: [], summary: 'No files changed: none of the four parts has colours of its own, so none gets a pair.\n\n- **Columns:** its CSS is grid layout only.\n- **Icon:** it draws with `currentColor`.', ...extra });
const idea = { id: 'idea-1', title: 'Declare contrast pairs for 4 parts', brief: BRIEF, at: '2026-11-24T08:33:50.000Z' };
const boardOf = (ideas, place = {}) => ({ board: { ideas, place, order: {} } });

/* ---------- 1. the live line ---------- */
test('a run step reads as plain words: the tool and the file', () => {
  assert.equal(plainStep('Read src/components/Columns/Columns.module.css'), 'Reading Columns.module.css');
  assert.equal(plainStep('Edited tokens/contracts.json'), 'Editing contracts.json');
  assert.equal(plainStep('Searched for contrast.?pairs?'), 'Searching for “contrast pairs”');
  assert.equal(plainStep('Ran grep -n "pairs\\|contrast" package.json; ls src/components/Columns src/components'), 'Searching for “pairs or contrast”');
  assert.equal(plainStep('Ran cd src/components; cat Columns/Columns.module.css'), 'Reading Columns.module.css');
  assert.equal(plainStep('Ran sed -n 1,80p scripts/contrast-pairs.mjs'), 'Reading contrast-pairs.mjs');
  assert.equal(plainStep('Ran node scripts/contrast-pairs.mjs'), 'Checking the contrast pairs');
  assert.equal(plainStep('Ran npm run build'), 'Building the tokens and docs');
  assert.equal(plainStep('Ran git status --porcelain'), 'Checking which files changed');
});

test('each event of the agent moves the live line, and each tool use is a step', () => {
  const run = { steps: [], status: 'running' };
  readEvent(run, { type: 'system', subtype: 'init' });
  assert.equal(run.now, 'Reading the brief');
  readEvent(run, { type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Read', input: { file_path: '/tmp/chip-runs/chip__x/src/components/Icon/Icon.tsx' } }] } });
  assert.equal(run.now, 'Reading Icon.tsx');
  assert.equal(run.steps.length, 1);
  readEvent(run, { type: 'assistant', message: { content: [{ type: 'text', text: 'None of them sets a colour.' }] } });
  assert.equal(run.now, 'Writing up what it found');
  assert.ok(run.lastStepAt);
});

test('the running drawer: four steps with the current one marked, the live line, the time, what it did before', () => {
  const at = Date.parse('2026-11-26T21:44:00.000Z');
  const run = { status: 'running', startedAt: new Date(at).toISOString(), now: 'Reading Icon.tsx', steps: [{ step: 'Checking the gate is ready' }, { step: 'Searched for pairs', claude: true }, { step: 'Read src/components/Icon/Icon.tsx', claude: true }] };
  const v = liveRun(run, at + 72_000);
  assert.deepEqual(v.steps.map((s) => s.state), ['done', 'current', 'pending', 'pending']);
  assert.equal(v.since, '1 min 12 s');
  assert.equal(v.now, 'Reading Icon.tsx');
  assert.equal(v.left, 2);
  assert.deepEqual(v.did, ['Reading Icon.tsx', 'Searching for “pairs”']);
  assert.equal(liveRun({ status: 'starting', step: 'Making chip/fix-run-x from chip/parts-dev', startedAt: run.startedAt }, at).now, 'Making its own copy of BELLA'); // never a branch name
  assert.equal(liveRun({ status: 'gate', startedAt: run.startedAt }, at).steps[2].state, 'current');
});

test('the gate’s own log says what it is checking', () => {
  assert.equal(gateLine('> bella@0.3.0 build\n> node tokens/build.mjs && node scripts/build-dsds.mjs\n'), 'BELLA’s gate: rebuilding the tokens and docs');
  assert.equal(gateLine('contrast pairs: 501 checked\n PASS browser: chromium src/components/Tag/Tag.stories.tsx\n'), 'BELLA’s gate: checking Tag in the browser');
  assert.equal(gateLine(''), null);
});

/* ---------- 2. a run that changes nothing ---------- */
test('why nothing was needed is one line, from the agent’s own words', () => {
  for (const [summary, why] of [
    ['No files changed, so there is nothing to commit. None of the four parts has a colour of its own, so none needs a contrast pair.\n\n- more', 'None of the four parts has a colour of its own, so none needs a contrast pair.'],
    ['No files changed: none of the four parts has colours of its own, so none gets a pair.', 'None of the four parts has colours of its own, so none gets a pair.'],
    ['I changed no files. None of the four parts has a colour of its own, so none needs a contrast pair.', 'None of the four parts has a colour of its own, so none needs a contrast pair.'],
    ['I made no change. The text you sent names no part to change.', 'The text you sent names no part to change.'],
    ['', 'The agent found nothing in BELLA that needed changing.'],
  ])
    assert.equal(whyNothing(summary), why);
});

test('the notes show in full, and a heading with nothing under it is never drawn', () => {
  const notes = fullNotes('No files changed.\n\n- **Columns:** grid only.\n\n**Not done**\n');
  assert.deepEqual(notes, [{ words: 'No files changed.' }, { label: 'Columns', words: 'grid only.' }]);
  assert.deepEqual(fullNotes('**Applied:**\n- no new tokens'), [{ heading: 'Applied' }, { words: 'no new tokens' }]);
});

test('it sits with finished work, marked Nothing to change, once; its idea leaves the board', () => {
  const runs = [nochange('r3', '2026-11-26T20:44:52.000Z'), nochange('r2', '2026-11-26T20:44:09.000Z'), nochange('r1', '2026-11-26T20:38:51.000Z')];
  const m = boardModel({ runs, ...{ board: boardOf([idea], { 'idea-1': { lane: 'now' } }) } });
  const cards = m.lanes.flatMap((l) => l.cards.map((c) => ({ ...c, laneId: l.id })));
  assert.deepEqual(cards.map((c) => [c.id, c.laneId]), [['r3', 'shipped']]);
  const [c] = cards;
  assert.equal(c.status, 'Nothing to change');
  assert.equal(c.tone, 'neutral');
  assert.equal(c.needs, false);
  assert.equal(c.progress, undefined);
  assert.equal(c.runBrief, null);
  assert.equal(tableStatus(c), 'Nothing to change');
  assert.equal(projectStats(m).shipped, 0, 'nothing was shipped');
  // she closed it: still settled, still no idea back
  const closed = boardModel({ runs: [{ ...runs[0], status: 'closed', closedFrom: 'nochange' }], board: boardOf([idea]) });
  assert.equal(closed.total, 0);
});

test('the same job is refused until it is started again from its record', async () => {
  const list = [nochange('r1', '2026-11-26T20:38:51.000Z')];
  const no = refusal(BRIEF, list);
  assert.equal(no.settled, 'r1');
  assert.match(no.why, /found nothing to change.*Start again/);
  assert.equal(refusal(`  ${BRIEF}\n`, list).settled, 'r1', 'the same job, spacing aside');
  assert.equal(refusal(BRIEF, list, 'r1'), null, 'Start again on its record');
  assert.ok(refusal(BRIEF, list, 'other'));
  assert.equal(refusal('Add the missing contrast pairs for 1 part in BELLA.', list), null, 'a different job');
  // a later run of the job that did something reopens it
  assert.equal(refusal(BRIEF, [...list, { ...list[0], id: 'r2', status: 'passed', startedAt: '2026-11-26T22:00:00.000Z' }]), null);
  _putRun(nochange('test-settled', '2026-11-26T20:38:51.000Z'));
  const before = listRuns().length;
  await assert.rejects(startRun({ brief: BRIEF, title: 'x', approved: true }), (e) => e.refusal && e.settled === 'test-settled');
  assert.equal(listRuns().length, before, 'no run was recorded');
});

/* ---------- 3. no colour of its own ---------- */
test('a part with no colour of its own is measured from its CSS and markup', () => {
  assert.equal(ownColour('.grid { display: grid; gap: var(--layout-gutter); }'), false);
  assert.equal(ownColour('.field { filter: grayscale(1); opacity: 0.07; mask-image: radial-gradient(black 10%, transparent 70%); }'), false);
  assert.equal(ownColour('', "<svg fill={brand ? 'currentColor' : 'none'} stroke=\"currentColor\" style={{ width: 'var(--size-16)' }} />"), false);
  assert.equal(ownColour('.a { color: var(--color-content-ink); }'), true);
  assert.equal(ownColour('.a { background: var(--component-tag-default-background); }'), true);
  assert.equal(ownColour('.a { border: 1px solid #ccc; }'), true);
  assert.equal(ownColour('', '<path fill="#ff0000" />'), true);
  assert.equal(ownColour('/* color: #fff */ .a { color: inherit; border-color: transparent; }'), false);
});

test('the contract’s record counts as covered too, and the count says which', () => {
  assert.equal(noColourBy({ ext: { 'a11y.contrast': 'none' }, css: '.a { color: #000; }' }), 'contract');
  assert.equal(noColourBy({ ext: { a11y: { contrast: 'none' } }, css: '' }), 'contract');
  assert.equal(noColourBy({ ext: { a11y: 'Verified.' }, css: '' }), 'css');
  assert.equal(noColourBy({ ext: null, css: '.a { color: #000; }' }), null);
  assert.equal(coverSays({ of: 106, missing: 0, noColour: { A: 'contract', B: 'contract', C: 'contract', D: 'css' } }), '102 parts declare pairs; 4 parts have no colour of their own and need none (3 recorded in their contract, 1 measured from their CSS)');
});

test('a colourless part is not a missing pair', () => {
  const dir = join(tmp, 'bella');
  mkdirSync(join(dir, 'src/components/Columns'), { recursive: true });
  writeFileSync(join(dir, 'src/components/Columns/Columns.module.css'), '.grid { display: grid; }');
  writeFileSync(join(dir, 'src/components/Columns/Columns.stories.tsx'), "const x = { color: '#fff' };");
  const part = { name: 'Columns', health: { contrast: { status: 'not-covered' } } };
  assert.equal(noColourOf(part, { contracts: {} }, dir), 'css', 'a story’s colours are not the part’s');
  assert.equal(noColourOf(part, { contracts: { columns: { $extensions: { bella: { 'a11y.contrast': 'none' } } } } }, dir), 'contract');
  assert.equal(noColourOf({ ...part, health: { contrast: { status: 'fail' } } }, { contracts: {} }, dir), null, 'a failing pair stays failing');
});

/* ---------- 4. a question is never a run ---------- */
const answerBrief = 'Do this in BELLA: Not landed yet: a session has it\n- Session X\nSources: Where it is\nAsked in CHIP: Where is CHIP coordinator?';
test('a question or its answer cannot start a run or be kept as a job', async () => {
  assert.equal(questionBrief(answerBrief), true);
  assert.equal(questionBrief('Do this: is the button built right?\nAsked in CHIP: is the button built right?'), true);
  assert.equal(questionBrief('Do this: make the side menu wider\nAsked in CHIP: make the side menu wider'), false);
  assert.equal(questionBrief('Do this: can you fix the focus ring?\nAsked in CHIP: can you fix the focus ring?'), false);
  assert.equal(questionBrief(BRIEF), false);
  await assert.rejects(startRun({ brief: answerBrief, title: 'Where is it?', from: 'Talk', approved: true }), (e) => e.refusal && /That was a question/.test(e.message));
  assert.throws(() => saveIdea({ title: 'Where is it?', brief: answerBrief }, join(tmp, 'board.json')), /That was a question/);
  assert.equal(existsSync(join(tmp, 'board.json')), false);
  const m = boardModel({ board: boardOf([{ id: 'idea-q', title: 'Where is it?', brief: answerBrief }]) });
  assert.equal(m.lanes.flatMap((l) => l.cards)[0].brief, undefined);
});

test('the chat answers a question with no plan; only a request for work offers one', async () => {
  const { dataStream } = await import('../lib/ask.mjs');
  const ctx = { now: () => Date.now(), bella: () => ({ components: [] }), sessions: async () => [], branches: () => [], recentCommits: () => [] };
  const done = async (q) => {
    for await (const ev of dataStream(q, 's', { ctx, pick: async () => 'none' })) if (ev.type === 'done') return ev;
    return null;
  };
  const asked = await done('is the button built correctly from the stories?');
  assert.deepEqual([asked.needsAgent, asked.offerPlan ?? false], [false, false]);
  const work = await done('make the side menu wider');
  assert.equal(work.offerPlan, true);
});

/* ---------- 6. a drift plan from before the drift fix ---------- */
const OLD_DRIFT = 'Close the drift of 76 parts in BELLA, one commit:\n- BoardLane: Figma and code differ on props.lane; states.';
test('an old drift plan cannot start; today’s plans can', async () => {
  assert.equal(staleDriftBrief(OLD_DRIFT), true);
  const part = { name: 'Tag', compared: true, differ: 2, fields: ['props.a', 'props.b'], specBehind: ['x'], noSpec: false };
  const never = { name: 'Kbd', compared: false, differ: 0, fields: [], specBehind: ['y'], noSpec: false };
  const d = { parts: [part, never], total: 2, compared: 1 };
  for (const scope of ['figma', 'behind', 'all']) assert.equal(staleDriftBrief(driftBatch(d, scope).brief), false, scope);
  assert.equal(staleDriftBrief(driftPlan(part).brief), false);
  assert.equal(staleDriftBrief(driftPlan(never).brief), false);
  assert.equal(staleDriftBrief(BRIEF), false);
  await assert.rejects(startRun({ brief: OLD_DRIFT, title: 'Close the drift of 76 parts', approved: true }), (e) => e.refusal && e.open === '#/health?drawer=drift');
  const card = boardModel({ board: boardOf([{ id: 'idea-d', title: 'Close the drift of 76 parts', brief: OLD_DRIFT }], { 'idea-d': { lane: 'next' } }) }).lanes.find((l) => l.id === 'next').cards[0];
  assert.equal(card.brief, undefined);
  assert.equal(card.status, 'Out of date');
  assert.deepEqual(card.open, { kind: 'hash', href: '#/health?drawer=drift' });
});

/* ---------- a run's questions, and what a kept run still waits for ---------- */
const SUMMARY = `Everything else below is done.

**Not done**
- The build reads any note that doesn't start with "Verified" as reviewed.

**Questions I wrote nothing for**
- EasingCurve (Accessibility): a motion specimen: what a reader hears when it plays.
- MapLine (Accessibility): a line between steps: hidden, or read as the link it draws.
- Columns, Icon, ScaledFrame: no colours of their own. How should a contract say so? Proposed field for CHIP's Contrast count to read: \`"a11y.contrast": "none"\`.

**Applied:** AGENTS.md.
**Deleted:** none.`;

test('the questions are read from the end of the summary', () => {
  const q = questionsOf(SUMMARY);
  assert.deepEqual(q.map((x) => x.about.join(',')), ['EasingCurve', 'MapLine', 'Columns,Icon,ScaledFrame']);
  assert.equal(q[0].check, 'Accessibility');
  assert.match(q[2].proposed, /a11y\.contrast/);
  assert.deepEqual(questionsOf('No files changed.'), []);
  assert.deepEqual(questionsOf('Questions: none.\n- tokens/bella.json: one line.'), []);
  assert.equal(questionsOf('Questions\n- Tag: keep the old size? Recommended: keep it (WCAG 2.2 · 2.5.5).')[0].proposed, 'Keep it (WCAG 2.2 · 2.5.5).');
});

const kept = { id: 'k1', title: 'Accessibility and contrast for 30 parts', status: 'kept', startedAt: '2026-11-26T19:40:31.000Z', sha: 'abc1234', files: ['tokens/contracts.json', 'scripts/_scratch-ratios.mjs'], summary: SUMMARY, steps: [] };
test('questions she has decided read as answered in chat; others wait with a recommendation, until answers.json holds hers', () => {
  const [r] = withFollowUp([kept]);
  assert.deepEqual(r.questions.map((q) => q.answered?.how), ['Answered in chat', 'Answered in chat', 'Answered in chat']);
  assert.match(r.questions[1].recommended.text, /A connects to B/);
  const open = { ...kept, id: 'k2', summary: 'Questions\n- Toast (Accessibility): should it speak its tone? Recommended: yes, say it (WCAG 2.2 · 1.3.1).' };
  const [w] = withFollowUp([open]);
  assert.equal(w.questions[0].answered, null);
  assert.equal(w.questions[0].recommended.source, 'The run’s own proposal');
  const card = questionCard(w, w.questions[0], { answer: USE_RECOMMENDED });
  assert.equal(card.from, '/runs/k2/questions/toast');
  assert.match(card.note, /^Yes, say it/);
  const [said] = withFollowUp([open], [{ sent: '2026-11-26T22:10:00', answers: { type: 'batch', cards: [card] } }]);
  assert.equal(said.questions[0].answered.how, 'Answered in CHIP');
  assert.match(said.questions[0].answered.text, /^Yes, say it/);
  assert.equal(withFollowUp([{ ...open, status: 'failed' }])[0].questions, undefined, 'a run that stopped asks nothing');
});

test('an open question is a Needs you card; marked, it counts once and leaves the queue', () => {
  const [w] = withFollowUp([{ ...kept, id: 'k3', summary: 'Questions\n- Toast (Accessibility): should it speak its tone?' }]);
  const m = boardModel({ runs: [w] });
  const [q] = needsYouCards(m).filter((c) => c.kind === 'question');
  assert.equal(q.id, 'q-k3-toast');
  assert.equal(q.title, 'Toast: Should it speak its tone?');
  const st = { reviews: {}, reviewSent: {}, fixSent: {}, fixes: { [q.id]: { answer: 'My own answer', note: 'yes' } } };
  assert.equal(isAnsweredHere(q, st), true);
  assert.equal(markedCountOf([q], st), 1);
  assert.equal(needsYouCards(boardModel({ runs: withFollowUp([kept]) })).filter((c) => c.kind === 'question').length, 0);
});

test('a kept run says what is still to do before the counts move', () => {
  const [r] = withFollowUp([kept]);
  const todo = stillToDo(r);
  assert.deepEqual(todo.map((x) => x.id), ['scratch', 'merge']);
  assert.match(todo[0].text, /_scratch-ratios\.mjs/);
  assert.deepEqual(stillToDo({ ...r, landed: true }), []);
  const [asked] = withFollowUp([kept], [{ sent: '2026-11-26T22:12:00', answers: { cards: [mergeCard(r)] } }]);
  assert.equal(stillToDo(asked).find((x) => x.id === 'merge').done, true);
  assert.match(mergeCard(r).note, /Leave out scripts\/_scratch-ratios\.mjs/);
  assert.deepEqual(stillToDo({ ...r, status: 'passed' }).map((x) => x.id), ['accept']);
});

/* ---------- a run never commits an agent's throwaway files ---------- */
test('new scratch files are left out of the commit and removed from the run’s copy; tracked files never', () => {
  assert.equal(isScratch('scripts/_scratch-ratios.mjs'), true);
  assert.equal(isScratch('_try.mjs'), true);
  assert.equal(isScratch('tmp/x.json'), true);
  assert.equal(isScratch('tokens/contracts.json'), false);
  assert.equal(isScratch('src/components/Tag/Tag.tsx'), false);
  const repo = join(tmp, 'repo');
  const g = (...a) => execFileSync('git', ['-C', repo, ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  mkdirSync(join(repo, 'scripts'), { recursive: true });
  execFileSync('git', ['init', '-q', repo]);
  g('config', 'user.email', 'test@example.invalid');
  g('config', 'user.name', 'test');
  writeFileSync(join(repo, 'scripts/_kept.mjs'), 'tracked\n');
  g('add', '.');
  g('commit', '-qm', 'start');
  writeFileSync(join(repo, 'scripts/_kept.mjs'), 'changed\n');
  writeFileSync(join(repo, 'scripts/_scratch-ratios.mjs'), 'x\n');
  writeFileSync(join(repo, 'scripts/_scratch-staged.mjs'), 'x\n');
  g('add', 'scripts/_scratch-staged.mjs');
  mkdirSync(join(repo, 'src/new'), { recursive: true });
  writeFileSync(join(repo, 'src/new/Part.tsx'), 'x\n');
  const r = changedFiles(repo);
  assert.deepEqual(r.changed.sort(), ['scripts/_kept.mjs', 'src/new/Part.tsx']);
  assert.deepEqual(r.left.sort(), ['scripts/_scratch-ratios.mjs', 'scripts/_scratch-staged.mjs']);
  assert.equal(existsSync(join(repo, 'scripts/_scratch-ratios.mjs')), false);
  assert.doesNotMatch(g('status', '--porcelain'), /_scratch/);
  assert.equal(readFileSync(join(repo, 'scripts/_kept.mjs'), 'utf8'), 'changed\n');
});
