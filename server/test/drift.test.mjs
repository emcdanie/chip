// Drift read from BELLA's specs, no Figma key: a token name with the same Chip value is not drift.
import { test } from 'node:test';
import assert from 'node:assert/strict';
process.env.BELLA_DIR ??= `${process.env.HOME}/DEV/bella-parts`;
const { mismatchOf } = await import('../lib/drift.mjs');

const spec = `name: Button
figma:
  nodeId: '26:320'
mismatch:
  - field: props.type
    code:
      - button
    figma: no such variant property
  - field: tokens.Copy.fontSize
    code:
      - '--x'
    figma: typography/font-size/tag
    sameValueInChip: true
notApplicable: []
`;

test('a spec read from Figma lists its differences, same-value token names apart', () => {
  const m = mismatchOf(spec);
  assert.equal(m.compared, true);
  assert.deepEqual(m.fields, [{ field: 'props.type', sameValue: false }, { field: 'tokens.Copy.fontSize', sameValue: true }]);
});

test('a spec with no Figma read is not compared, and an empty list is no drift', () => {
  const m = mismatchOf('name: Kbd\nmismatch: []\n');
  assert.equal(m.compared, false);
  assert.deepEqual(m.fields, []);
});

test('gaps: specs with no code part, and AGENTS.md "Not in BELLA yet"', async () => {
  const { readGaps } = await import('../lib/drift.mjs');
  const { mkdtempSync, mkdirSync, writeFileSync, rmSync } = await import('node:fs');
  const { join } = await import('node:path');
  const { tmpdir } = await import('node:os');
  const b = mkdtempSync(join(tmpdir(), 'bella-gaps-'));
  mkdirSync(join(b, 'specs/components'), { recursive: true });
  mkdirSync(join(b, 'src/components/BoardLane'), { recursive: true });
  for (const n of ['BoardLane', 'BoardLaneDropSpace', 'Gauge']) writeFileSync(join(b, `specs/components/${n}.spec.yaml`), `name: ${n}\n`);
  writeFileSync(join(b, 'src/components/BoardLane/BoardLane.tsx'), 'export function BoardLaneDropSpace() {}\nexport default function BoardLane() {}\n');
  writeFileSync(join(b, 'AGENTS.md'), '- Not in BELLA yet, ask, don\'t build: Switch/toggle, Checkbox, Dialog/Modal. Stopping is intended.\n');
  const g = readGaps(b);
  rmSync(b, { recursive: true, force: true });
  assert.deepEqual(g.notInCode, ['Gauge']);
  assert.deepEqual(g.notInBella, ['Switch/toggle', 'Checkbox', 'Dialog/Modal']);
});

test('spec and code props: what the spec is behind on', async () => {
  const { specProps, codeProps } = await import('../lib/drift.mjs');
  assert.deepEqual(specProps('name: A\nprops:\n  - name: size\n    type: string\n  - name: old\nvariants:\n  - name: no\n'), ['size', 'old']);
  assert.deepEqual(codeProps('export interface AProps {\n  /** doc */\n  size?: string;\n  tone: string;\n}\n', 'A'), ['size', 'tone']);
});

test('drift history: a snapshot when BELLA moves or the count changes, never twice for the same state', async () => {
  const { driftHistory } = await import('../lib/drift.mjs');
  const { mkdtempSync, rmSync } = await import('node:fs');
  const { join } = await import('node:path');
  const { tmpdir } = await import('node:os');
  const dir = mkdtempSync(join(tmpdir(), 'drift-hist-'));
  const f = join(dir, 'h.json');
  const d = (differing) => ({ total: 88, differing, drifting: 3, specBehind: 2, noSpec: 1 });
  try {
    assert.equal(driftHistory(d(79), 'aaa', f).length, 1);
    assert.equal(driftHistory(d(79), 'aaa', f).length, 1);
    assert.equal(driftHistory(d(75), 'aaa', f).length, 2);
    assert.equal(driftHistory(d(75), 'bbb', f).length, 3);
    assert.deepEqual(driftHistory(d(75), 'bbb', f).map((x) => x.differing), [79, 75, 75]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

/* 26 Nov 2026: a part never read from Figma is its own count, and every plan brings Figma level with the code. */
const bellaWith = async (parts) => {
  const { mkdtempSync, mkdirSync, writeFileSync } = await import('node:fs');
  const { join } = await import('node:path');
  const { tmpdir } = await import('node:os');
  const b = mkdtempSync(join(tmpdir(), 'bella-drift-'));
  mkdirSync(join(b, 'specs/components'), { recursive: true });
  for (const [name, text] of Object.entries(parts)) {
    mkdirSync(join(b, 'src/components', name), { recursive: true });
    writeFileSync(join(b, `src/components/${name}/${name}.tsx`), `export interface ${name}Props {\n  size?: string;\n}\n`);
    if (text != null) writeFileSync(join(b, `specs/components/${name}.spec.yaml`), text);
  }
  return b;
};
const READ = "figma:\n  nodeId: '1:2'\n";
const UNREAD = 'mismatch:\n  - field: figma\n    code: read\n    figma: not read (no --figma file passed)\n';
const PROPS = 'props:\n  - name: size\n';
const four = {
  Differs: `${PROPS}${READ}mismatch:\n  - field: props.tone\n    figma: x\n`,
  Level: `${PROPS}${READ}mismatch: []\n`,
  Unread: `${PROPS}${UNREAD}`,
  Stale: `props:\n  - name: old\n${UNREAD}`,
};

test('a part not read from Figma is counted apart: only compared, stale or spec-less parts differ', async () => {
  const { readDrift } = await import('../lib/drift.mjs');
  const { rmSync } = await import('node:fs');
  const b = await bellaWith({ ...four, Bare: null });
  const d = readDrift(b);
  rmSync(b, { recursive: true, force: true });
  assert.deepEqual([d.total, d.compared, d.drifting, d.unread, d.specBehind, d.noSpec], [5, 2, 1, 2, 1, 1]);
  assert.equal(d.differing, 3); // Differs, Stale, Bare; never Unread
  assert.equal(d.parts.find((p) => p.name === 'Unread').differ, 0);
});

test('history kept under the old count is never compared with the new one', async () => {
  const { COUNT_RULE, driftHistory } = await import('../lib/drift.mjs');
  const { mkdtempSync, readFileSync, writeFileSync, rmSync } = await import('node:fs');
  const { join } = await import('node:path');
  const { tmpdir } = await import('node:os');
  const dir = mkdtempSync(join(tmpdir(), 'drift-hist-'));
  const f = join(dir, 'h.json');
  writeFileSync(f, JSON.stringify([{ at: '2026-11-26T09:00:00Z', head: 'aaa', differing: 99 }]));
  const h = driftHistory({ total: 110, differing: 79, unread: 20 }, 'aaa', f);
  const kept = JSON.parse(readFileSync(f, 'utf8'));
  rmSync(dir, { recursive: true, force: true });
  assert.deepEqual(h.map((x) => [x.differing, x.rule]), [[79, COUNT_RULE]]);
  assert.equal(kept.length, 2); // the old record stays in the file
});

test('every drift plan brings Figma level with the code, keeps her edits, and never changes code toward Figma', async () => {
  const { readDrift } = await import('../lib/drift.mjs');
  const { driftBatch, driftPlan, defaultTarget } = await import('../../app/src/pages/driftPlan.js');
  const { startJobs } = await import('../lib/starts.mjs');
  const { rmSync } = await import('node:fs');
  const b = await bellaWith({ ...four, Bare: null });
  const d = readDrift(b);
  rmSync(b, { recursive: true, force: true });
  const job = startJobs({ drift: d, audits: [] }).groups.flatMap((g) => g.jobs).find((j) => j.id === 'drift');
  const plans = [...['figma', 'behind', 'all'].map((s) => driftBatch(d, s)), driftPlan(d.parts.find((p) => p.name === 'Differs'))];
  const text = (p) => [p.title, p.brief, ...(p.outline ?? []), ...(p.steps ?? []).map((s) => s.title ?? s)].join('\n');
  for (const t of [...plans.map(text), job.brief]) assert.doesNotMatch(t, /code in line with Figma|Change the code|where Figma is the decided/i);
  for (const t of [plans[0].brief, plans[2].brief, plans[3].brief, job.brief]) {
    assert.match(t, /Never change src\/, tokens\/, contracts or stories to match Figma/);
    assert.match(t, /own Figma edits are the decision/);
    assert.match(t, /'Agent · /);
  }
  assert.ok(!plans[0].brief.includes('Unread')); // nothing was compared, so there is nothing to fix
  assert.equal(driftBatch(d, 'figma').outline[0], 'Differs: bring Figma level with the code on 1 field');
  assert.equal(defaultTarget([{ id: 'parity-a' }]), 'figma');
  assert.equal(defaultTarget([{ id: 'parity-a' }, { id: 'check-story' }]), 'both');
  assert.equal(defaultTarget([{ id: 'check-story' }]), 'code');
});
