// A part on System > Components opens on Inspect, its tab lives in the address, and old links open the right tab
// (25 Nov: Inspect first, then Accessibility, then Quality).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PART_TABS, partFromHash, partHash, tabFromHash } from '../../app/src/templates/routes.js';

test('tabs run in the order she works, Inspect first', () => {
  assert.deepEqual(PART_TABS, ['inspect', 'accessibility', 'quality', 'checks', 'fix', 'changes']);
});

test('a part with no tab in its address opens on Inspect', () => {
  assert.equal(tabFromHash('#/system/components/Button'), 'inspect');
  assert.equal(tabFromHash('#/system/components/Button?filter=needs'), 'inspect');
  assert.equal(tabFromHash('#/components/Button'), 'inspect');
  assert.equal(tabFromHash('#/system/components'), 'inspect');
});

test('the tab in the path is read', () => {
  for (const t of PART_TABS) assert.equal(tabFromHash(`#/system/components/Button/${t}`), t);
  assert.equal(tabFromHash('#/system/components/Button/quality?variant=primary'), 'quality');
  assert.equal(partFromHash('#/system/components/Button/quality'), 'Button');
});

test('old ?tab= links and old ids open the right tab', () => {
  assert.equal(tabFromHash('#/components/Button?tab=access'), 'accessibility');
  assert.equal(tabFromHash('#/components/Button?tab=history'), 'changes');
  assert.equal(tabFromHash('#/components/button?tab=inspect'), 'inspect');
  assert.equal(tabFromHash('#/system/components/Button?tab=quality'), 'quality');
  assert.equal(tabFromHash('#/system/components/Button/access'), 'accessibility');
  assert.equal(partFromHash('#/components/Button?tab=access'), 'Button');
});

test('an unknown tab opens Inspect, never a blank panel', () => {
  assert.equal(tabFromHash('#/system/components/Button/nonsense'), 'inspect');
  assert.equal(tabFromHash('#/components/Button?tab=picks'), 'inspect');
});

test('the address of a part and tab', () => {
  assert.equal(partHash('Button'), '#/system/components/Button/inspect');
  assert.equal(partHash('Button', 'quality', 'variant=primary'), '#/system/components/Button/quality?variant=primary');
  assert.equal(partHash('Button', 'quality', '?filter=needs'), '#/system/components/Button/quality?filter=needs');
  assert.equal(partHash('Button', 'nope'), '#/system/components/Button/inspect');
  assert.equal(partHash('Text Field'), '#/system/components/Text%20Field/inspect');
});
