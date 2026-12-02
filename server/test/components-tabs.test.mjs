// A part on System > Components shows its facts as one-line sections in a right panel (26 Nov, her yes); the address
// keeps the section opened last, and the old tab links open the section that holds what they showed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PART_SECTIONS, fixFromHash, partFromHash, partHash, sectionFromHash } from '../../app/src/templates/routes.js';

test('the sections run in the order of the approved panel', () => {
  assert.deepEqual(PART_SECTIONS, ['properties', 'accessibility', 'anatomy', 'quality', 'checks', 'use-it-for', 'do-and-dont', 'hand-off', 'contract', 'changes', 'decisions']);
});

test('a part with no section in its address opens Accessibility', () => {
  assert.equal(sectionFromHash('#/system/components/Button'), 'accessibility');
  assert.equal(sectionFromHash('#/system/components/Button?filter=needs'), 'accessibility');
  assert.equal(sectionFromHash('#/components/Button'), 'accessibility');
  assert.equal(sectionFromHash('#/system/components'), 'accessibility');
});

test('the section in the path is read', () => {
  for (const t of PART_SECTIONS) assert.equal(sectionFromHash(`#/system/components/Button/${t}`), t);
  assert.equal(sectionFromHash('#/system/components/Button/quality?variant=primary'), 'quality');
  assert.equal(partFromHash('#/system/components/Button/quality'), 'Button');
});

test('old tab links open the section that holds what they showed', () => {
  assert.equal(sectionFromHash('#/system/components/Button/inspect'), 'accessibility');
  assert.equal(sectionFromHash('#/system/components/Button/fix'), 'quality');
  assert.equal(fixFromHash('#/system/components/Button/fix'), true);
  assert.equal(fixFromHash('#/system/components/Button/quality'), false);
  assert.equal(sectionFromHash('#/system/components/Button/checks'), 'checks');
  assert.equal(sectionFromHash('#/system/components/Button/changes'), 'changes');
  assert.equal(sectionFromHash('#/components/Button?tab=access'), 'accessibility');
  assert.equal(sectionFromHash('#/components/Button?tab=history'), 'changes');
  assert.equal(sectionFromHash('#/components/button?tab=inspect'), 'accessibility');
  assert.equal(sectionFromHash('#/system/components/Button?tab=quality'), 'quality');
  assert.equal(sectionFromHash('#/system/components/Button/access'), 'accessibility');
  assert.equal(partFromHash('#/components/Button?tab=access'), 'Button');
});

test('an unknown section opens Accessibility, never a blank panel', () => {
  assert.equal(sectionFromHash('#/system/components/Button/nonsense'), 'accessibility');
  assert.equal(sectionFromHash('#/components/Button?tab=picks'), 'accessibility');
});

test('the address of a part and section', () => {
  assert.equal(partHash('Button'), '#/system/components/Button/accessibility');
  assert.equal(partHash('Button', 'quality', 'variant=primary'), '#/system/components/Button/quality?variant=primary');
  assert.equal(partHash('Button', 'quality', '?filter=needs'), '#/system/components/Button/quality?filter=needs');
  assert.equal(partHash('Button', 'nope'), '#/system/components/Button/accessibility');
  assert.equal(partHash('Text Field'), '#/system/components/Text%20Field/accessibility');
});
