// Health's Accessibility and Contrast counts open one plan (26 Nov): one row per part, the harder group wins, the
// plan runs easiest first, and parts to remove drop out of the total instead of staying "missing".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { accessibilityPlan } from '../../app/src/pages/accessibilityPlan.js';

const plan = (group, need, size = 'S') => ({ plan: { group, who: group === 'draft' || group === 'contract' ? 'agent' : 'you', need, size } });
const gaps = {
  a11y: { Toast: plan('draft', 'Role and name, keys, focus ring, 44 target, ratios'), TableRow: plan('contract', 'A contract first, then its record', 'M'), MapLine: plan('decide', 'Hidden, or read as the link'), ScaledFrame: plan('draft', 'Role and name'), StatusSquare: plan('remove', 'Remove the part') },
  contrast: { ScaledFrame: plan('decide', 'No colours of its own'), PatternField: plan('remove', 'Remove the part') },
};
const rows = [
  { id: 'a11y', missing: Object.keys(gaps.a11y) },
  { id: 'contrast', missing: Object.keys(gaps.contrast) },
];

test('every part shows once, in the group that is hardest for it', () => {
  const a = accessibilityPlan({ gaps, rows, n: 10 });
  assert.equal(a.parts.length, 6);
  const sf = a.parts.find((p) => p.part === 'ScaledFrame');
  assert.equal(sf.group, 'decide');
  assert.equal(sf.who, 'You');
  assert.equal(sf.checks, 'Accessibility and Contrast');
  assert.deepEqual(a.parts.map((p) => p.group), ['draft', 'contract', 'decide', 'decide', 'remove', 'remove']);
});

test('the plan runs easiest first and the total drops by the parts to remove', () => {
  const a = accessibilityPlan({ gaps, rows, n: 10 });
  assert.equal(a.stays, 8);
  assert.match(a.plan.outline[0], /^Draft 1 record from code · S$/);
  assert.match(a.plan.outline[1], /^Contracts for TableRow · M$/);
  assert.match(a.plan.outline[2], /^Answer 2 questions/);
  assert.match(a.plan.outline.at(-1), /^Both bars at 8 of 8 once 2 parts go$/);
  assert.match(a.plan.brief, /Leave PatternField, StatusSquare alone/);
  assert.doesNotMatch(a.plan.brief, /- PatternField:/);
  assert.equal(a.plan.steps.length, 4);
});
