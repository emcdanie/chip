// One status mark: BELLA's StatusDot and its word (24 Nov). 25 Nov: every plan drawer showed each step's state as an
// outlined Tag and nothing failed, because the guard did not know a Tag used as a state and no drawer check looked
// for state marks. These run the source rule, the drawer verdict and the commit guard on fixtures.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { sourceMark, judgeMarks, isStateWord } from '../../scripts/lib/status-marks.mjs';

const SCRIPTS = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'scripts');

test('source: the plan drawer\'s old step tag fails', () => {
  const old = `<Step number={1} title={t} state={st} tag={phone ? undefined : <Tag variant="line" tone={st === 'done' ? 'success' : 'info'}>{word}</Tag>} />`;
  assert.match(sourceMark(old), /Step's tag slot/);
});

test('source: the word in Step\'s tag slot passes (Step draws the dot)', () => {
  assert.equal(sourceMark(`<Step number={1} title={t} state={st} tag={phone ? undefined : word} />`), null);
  assert.equal(sourceMark(`<Step title="Gate" tag="Done" />`), null);
});

test('source: a Tag with a dot, a state tone or a state word fails', () => {
  assert.match(sourceMark(`<Tag variant="line" tone="success" showDot>Passed</Tag>`), /dot/);
  assert.match(sourceMark(`<Tag tone={STATUS_TONE[r.status] ?? 'neutral'}>{r.status}</Tag>`), /follows a state/);
  assert.match(sourceMark(`<Tag tone={ok ? 'success' : 'attention'} count={x} />`), /follows a state/);
  assert.match(sourceMark(`<Tag variant="outline" tone="success">Done</Tag>`), /says a state/);
  assert.match(sourceMark(`<ListRow title={c} tag={<Tag variant="line">Made</Tag>} />`), /says a state \("Made"\)/);
});

test('source: a Tag that labels, counts or measures passes', () => {
  assert.equal(sourceMark(`<Tag variant="outline">{a}</Tag>`), null);
  assert.equal(sourceMark(`<Tag tone="count">{n}</Tag>`), null);
  assert.equal(sourceMark(`<Tag variant="line">{\`Step \${i + 1}\`}</Tag>`), null);
  assert.equal(sourceMark(`<Tag variant="outline" tone="info" count={n}>working</Tag>`), null);
  assert.equal(sourceMark(`<StatusDot tone="success" label="Done" />`), null);
  // the Work table's Lane column: a place on the board in its lane colour, not a state
  assert.equal(sourceMark(`render: (r) => <Tag variant="solid" tone={LANE_TAG[r.laneId] ?? 'default'}>{r.lane}</Tag> },`), null);
});

test('state words', () => {
  for (const w of ['Done', 'Now', 'Left', 'Failed', 'Needs work', 'Waiting on you', 'Merged.']) assert.ok(isStateWord(w), w);
  for (const w of ['Step 1', 'Tokens', '7.2:1', 'Draw the part']) assert.ok(!isStateWord(w), w);
});

// what collectMarks returns in the page, as fixtures
const tag = (text, more = {}) => ({ kind: 'tag', component: 'tag', within: [], text, w: 60, h: 32, inStep: false, hasDot: false, ...more });

test('drawer: the old plan steps (outlined Tag in a Step) fail, once per step', () => {
  const fails = judgeMarks([tag('Done', { inStep: true, within: ['step', 'drawer'] }), tag('Now', { inStep: true }), tag('Left', { inStep: true })]);
  assert.equal(fails.length, 3);
  assert.match(fails[0], /Tag in a Step \("Done"\)/);
});

test('drawer: the new plan steps (StatusDot and its word) pass', () => {
  // collectMarks never reports a StatusDot: its dot is round, its word is text
  assert.deepEqual(judgeMarks([]), []);
  assert.deepEqual(judgeMarks([tag('Tokens'), tag('3 parts')]), []);
});

test('drawer: StatusPill, StatusSquare, a dotted Tag, a state-word Tag fail', () => {
  assert.equal(judgeMarks([{ kind: 'status-pill', text: 'Passing', within: [] }, { kind: 'status-square', text: '', within: [] }]).length, 2);
  assert.equal(judgeMarks([tag('7.2:1', { hasDot: true })]).length, 1);
  assert.equal(judgeMarks([tag('Healthy')]).length, 1);
});

test('drawer: coloured left bars, diamonds, squares and shape glyphs fail', () => {
  const fails = judgeMarks([
    { kind: 'left-bar', how: 'border-left 4px', component: 'list-row', within: ['list-row'], text: 'Button: needs work', w: 400, h: 56 },
    { kind: 'left-bar', how: '::before 3px', component: null, within: [], text: 'Drift', w: 300, h: 48 },
    { kind: 'diamond', component: 'list-row', within: [], text: '', w: 10, h: 10 },
    { kind: 'square', component: null, within: [], text: '', w: 8, h: 8 },
    { kind: 'glyph', component: null, within: [], text: '◆', w: 10, h: 20 },
  ]);
  assert.equal(fails.length, 5);
});

test('drawer: lines, ticks and group colour bars are not state marks', () => {
  assert.deepEqual(judgeMarks([
    { kind: 'left-bar', how: 'border-left 2px', component: 'branch-group', within: ['branch-group'], text: 'Tokens 4', w: 300, h: 48 },
    { kind: 'square', component: 'swatch', within: ['swatch'], text: '', w: 16, h: 16 },
    { kind: 'square', component: 'progress-target', within: ['progress'], text: '', w: 8, h: 8 },
  ]), []);
  // a glyph or a Tag is never excused by where it sits
  assert.equal(judgeMarks([{ kind: 'glyph', component: 'branch-group', within: ['branch-group'], text: '■' }]).length, 1);
});

function guard(files) {
  const root = mkdtempSync(join(tmpdir(), 'chip-marks-'));
  try {
    mkdirSync(join(root, 'scripts'), { recursive: true });
    cpSync(join(SCRIPTS, 'on-system-guard.mjs'), join(root, 'scripts', 'on-system-guard.mjs'));
    cpSync(join(SCRIPTS, 'lib'), join(root, 'scripts', 'lib'), { recursive: true });
    mkdirSync(join(root, 'data'), { recursive: true });
    writeFileSync(join(root, 'data', 'on-system-baseline.json'), JSON.stringify({ files: {} }));
    cpSync(join(SCRIPTS, '..', 'data', 'rules.json'), join(root, 'data', 'rules.json'));
    mkdirSync(join(root, 'app', 'src', 'pages'), { recursive: true });
    mkdirSync(join(root, 'app', 'src', 'templates'), { recursive: true });
    for (const [path, text] of Object.entries(files)) {
      mkdirSync(dirname(join(root, path)), { recursive: true });
      writeFileSync(join(root, path), text);
    }
    const r = spawnSync(process.execPath, [join(root, 'scripts', 'on-system-guard.mjs')], { encoding: 'utf8' });
    return { code: r.status, out: r.stdout + r.stderr };
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test('guard: a plan drawer with Tag step states blocks the commit; the word passes', () => {
  const main = "import Plan from './templates/Plan.jsx';\nexport default Plan;\n";
  const bad = guard({ 'app/src/main.jsx': main, 'app/src/templates/Plan.jsx': `export default ({ st, word }) => <Step title="a" state={st} tag={<Tag variant="line" tone={st === 'done' ? 'success' : 'info'}>{word}</Tag>} />;\n` });
  assert.equal(bad.code, 1, bad.out);
  assert.match(bad.out, /state mark that is not the status dot/);
  const good = guard({ 'app/src/main.jsx': main, 'app/src/templates/Plan.jsx': 'export default ({ st, word }) => <Step title="a" state={st} tag={word} />;\n' });
  assert.doesNotMatch(good.out, /state mark that is not the status dot/, good.out);
});
