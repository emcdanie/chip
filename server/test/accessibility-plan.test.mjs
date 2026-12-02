// Health's Accessibility and Contrast counts open one plan (26 Nov): one row per part, the harder group wins, the
// plan runs easiest first, parts to remove drop out of the total, and what is hers is asked, never decided by the run.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { accessibilityPlan, onePartPlan } from '../../app/src/pages/accessibilityPlan.js';
import { planOf, recordSince } from '../lib/gaps.mjs';

const plan = (group, need, extra = {}) => ({ plan: { group, who: group === 'draft' || group === 'contract' ? 'agent' : 'you', need, size: 'S', ...extra } });
const gaps = {
  a11y: { Toast: plan('draft', 'Role and name, keys, focus ring, 44 target, ratios'), TableRow: plan('contract', 'A contract first, then its record'), MapLine: plan('decide', 'Hidden, or read as the link'), ScaledFrame: plan('draft', 'Role and name'), StatusSquare: plan('remove', 'Remove the part') },
  contrast: { ScaledFrame: plan('decide', 'Which colour is text'), Icon: plan('decide', 'Which colour is text'), PatternField: plan('remove', 'Remove the part'), Chip: plan('draft', 'Pairs from its own colour tokens', { how: 'Chip: add to PAIRS the line below.' }) },
};
const rows = [
  { id: 'a11y', pass: 5, missing: Object.keys(gaps.a11y) },
  { id: 'contrast', pass: 6, missing: Object.keys(gaps.contrast) },
];

test('every part shows once, in the group that is hardest for it', () => {
  const a = accessibilityPlan({ gaps, rows, n: 10 });
  assert.equal(a.parts.length, 8);
  const sf = a.parts.find((p) => p.part === 'ScaledFrame');
  assert.equal(sf.group, 'decide');
  assert.equal(sf.who, 'Agent and you');
  assert.match(sf.missing, /^Accessibility: Role and name\. Contrast: Which colour is text$/);
  assert.deepEqual(a.parts.map((p) => p.group), ['draft', 'draft', 'contract', 'decide', 'decide', 'decide', 'remove', 'remove']);
  assert.equal(a.stays, 8);
});

test('a part that waits on a question still gets the record an agent can draft', () => {
  const { plan: p } = accessibilityPlan({ gaps, rows, n: 10 });
  assert.match(p.brief, /- ScaledFrame: draft \$extensions\.bella\.a11y/);
  assert.match(p.brief, /- Chip: add to PAIRS/);
  assert.doesNotMatch(p.brief, /- Chip: draft \$extensions/); // a contrast gap writes pairs, not a record
  // one question per thing that is hers
  assert.match(p.brief, /Do not decide the next ones/);
  assert.match(p.brief, /- Question, MapLine \(Accessibility\): Hidden, or read as the link/);
  assert.match(p.brief, /- Question, Icon \(Contrast\): Which colour is text/);
  assert.match(p.brief, /Leave PatternField, StatusSquare alone/);
  assert.doesNotMatch(p.brief, /- PatternField:/);
  assert.deepEqual(p.steps.map((s) => s.id), ['Chip', 'Toast', 'TableRow', 'ScaledFrame']);
});

test('the plan runs easiest first and says what one run reaches, never more', () => {
  const { plan: p } = accessibilityPlan({ gaps, rows, n: 10 });
  assert.deepEqual(p.outline, [
    'Draft 2 records from code · S',
    'Add contrast pairs for 1 part · S',
    'Contracts for TableRow, then their records · M',
    'Ask you 3 questions in its summary · S',
    'Pass BELLA’s gate; you Accept or Undo · S',
  ]);
  assert.match(p.expect, /Accessibility then reads 8 of 10;.*nothing is pushed/);
  assert.equal(p.doneSays, '3 records and contrast pairs for 1 part drafted; 3 questions wait for your answer');
});

test('a row has its own plan only when something can be drafted', () => {
  const a = accessibilityPlan({ gaps, rows, n: 10 });
  const of = (n) => a.parts.find((p) => p.part === n);
  assert.equal(onePartPlan(of('MapLine')), null);
  assert.equal(onePartPlan(of('StatusSquare')), null);
  const one = onePartPlan(of('ScaledFrame'));
  assert.equal(one.title, 'ScaledFrame: draft its accessibility');
  assert.match(one.brief, /- ScaledFrame: draft/);
  assert.match(one.brief, /Question, ScaledFrame \(Contrast\)/);
  assert.doesNotMatch(one.brief, /Toast/);
});

test('nothing to draft: no plan and no Start', () => {
  const only = { a11y: { MapLine: gaps.a11y.MapLine }, contrast: {} };
  assert.equal(accessibilityPlan({ gaps: only, rows: [{ id: 'a11y', pass: 9, missing: ['MapLine'] }, { id: 'contrast', pass: 10, missing: [] }], n: 10 }).plan, null);
});

test('a contrast gap is a draft, or a question when CHIP cannot tell what to pair', () => {
  const c = { name: 'Thing', hasContract: true };
  assert.equal(planOf('contrast', c, { suggest: { pairs: [] }, brief: 'b' }, '').group, 'draft');
  const unclear = planOf('contrast', c, { suggest: null, noSuggest: { why: 'Thing’s colour tokens carry no role CHIP can pair by name.' } }, '');
  assert.equal(unclear.group, 'decide');
});

test('a decision she has made is written by the agent, never asked again', () => {
  const p = planOf('a11y', { name: 'MapLine', hasContract: true }, {}, '');
  assert.equal(p.group, 'draft');
  assert.match(p.how, /- MapLine: draft .* as decided on 26 Nov: Reads as the link it draws/);
});

test('why the count is short is measured from the dates, and says nothing when it cannot be', () => {
  const parts = [{ name: 'Old', hasA11yNotes: false }, { name: 'New', hasA11yNotes: true }, { name: 'Newer', hasA11yNotes: true }];
  assert.deepEqual(recordSince(parts, { Old: '2026-11-19', New: '2026-11-21', Newer: '2026-11-22' }), { after: '2026-11-19', parts: 2 });
  assert.equal(recordSince(parts, { New: '2026-11-21' }), null); // the missing part's date is unknown
  assert.equal(recordSince(parts, { Old: '2026-11-23', New: '2026-11-21', Newer: '2026-11-22' }), null); // nothing newer
});
