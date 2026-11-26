// An empty Needs you with answers marked and not sent keeps its Send all bar in view (26 Nov 2026, CHIP rule "Marking
// shows, and sending is one batch"); only with nothing marked is the pile cleared.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { emptyView } = await import('../../app/src/pages/needsYouModel.js');

test('0 waiting and 3 marked shows the Send all bar and is not cleared', () => {
  assert.deepEqual(emptyView({ waiting: 0, marked: 3 }), { unsent: true, bar: true, cleared: false });
});

test('0 waiting and none marked is cleared, with no bar', () => {
  assert.deepEqual(emptyView({ waiting: 0, marked: 0 }), { unsent: false, bar: false, cleared: true });
});

test('cards still waiting is not the empty view', () => {
  assert.equal(emptyView({ waiting: 2, marked: 3 }), null);
});
