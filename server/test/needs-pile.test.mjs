// Her pile in the review view (25 Nov 2026): the count of what she marked and has not sent, the step line "4 of 10 · 3
// marked, not sent", and the guard that asks before she leaves with answers unsent.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { markedCountOf, pileProgress, leaveAsk, isChangeAsked } = await import('../../app/src/pages/needsYouModel.js');

test('marked counts review pages with an answer and fix cards with an answer, a comment or a noted pin, and nothing else', () => {
  const cards = [{ id: 'a', kind: 'fixes' }, { id: 'b', kind: 'fixes' }, { id: 'c', kind: 'fixes' }, { id: 'd', kind: 'fixes' }];
  const st = {
    reviews: { '/x/': { A: { k1: 'A · one' } }, '/y/': {} },
    fixes: { a: { answer: 'Accept' }, b: { note: '  ' }, c: { pins: [{ note: 'move it' }] }, gone: { answer: 'Accept' } },
  };
  assert.equal(markedCountOf(cards, st), 3, '/x/ page, a and c; b has only spaces, gone is not on the board');
  assert.equal(markedCountOf([], { reviews: {}, fixes: {} }), 0);
});

test('the pile reads as steps: answered of all, and what is still unsent', () => {
  assert.deepEqual(pileProgress({ total: 10, waiting: 6, marked: 3 }).line, '4 of 10 · 3 marked, not sent');
  assert.equal(pileProgress({ total: 10, waiting: 6, marked: 3 }).fill, 40);
  assert.equal(pileProgress({ total: 5, waiting: 5, marked: 0 }).line, '0 of 5');
  assert.equal(pileProgress({ total: 0, waiting: 0, marked: 0 }).fill, 0);
});

test('leaving with unsent answers asks first; staying on the review view, or nothing unsent, does not', () => {
  assert.equal(leaveAsk(0, '#/health'), null);
  assert.equal(leaveAsk(3, '#/work?filter=needs'), null);
  assert.equal(leaveAsk(3, 'http://localhost:3160/#/work?filter=needs&drawer=comments'), null);
  assert.equal(leaveAsk(3, '#/work').title, 'Send 3 answers first?');
  assert.equal(leaveAsk(1, 'http://localhost:3160/#/health').title, 'Send 1 answer first?');
  assert.ok(isChangeAsked('👎 Change it') && isChangeAsked('Change') && !isChangeAsked('Accept'));
});

test('an answer button says its option by name, never a bare letter; a phone keeps the first word, the full name is its accessible name', async () => {
  const { optionButton } = await import('../../app/src/pages/needsYouModel.js');
  assert.deepEqual(optionButton({ letter: 'A', text: 'Bottom sheet' }, { pick: true }), { label: 'A · Bottom sheet · my pick', ariaLabel: 'A · Bottom sheet, my pick' });
  assert.deepEqual(optionButton({ label: "B · This morning's tabs" }), { label: "B · This morning's tabs", ariaLabel: "B · This morning's tabs" });
  assert.equal(optionButton({ letter: 'A', text: 'A sheet that slides up from the foot of the screen.' }).label, 'A · A sheet that slides up', 'whole words, to fit');
  assert.deepEqual(optionButton({ letter: 'A', text: 'Bottom sheet' }, { pick: true, narrow: true }), { label: 'A · Bottom', ariaLabel: 'A · Bottom sheet, my pick' });
  assert.equal(optionButton({ letter: 'Yes', text: 'Yes' }, { pick: true }).label, 'Yes · my pick');
  assert.doesNotMatch(optionButton({ letter: 'B', text: 'Tabs' }).label, /^[A-E]$/);
});
