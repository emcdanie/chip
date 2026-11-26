// An empty Needs you celebrates (26 Nov 2026): one burst when her Send all leaves nothing waiting and nothing unsent;
// never on load, never while answers are marked and not sent, never under reduced motion; once per clearing.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { cheersTracker } = await import('../../app/src/pages/needsYouModel.js');

test('a load or refresh at none never cheers', () => {
  const t = cheersTracker();
  assert.equal(t.see({ waiting: 0, marked: 0 }, { byHer: true }), false);
  assert.equal(t.see({ waiting: 0, marked: 0 }, { byHer: true }), false);
});

test('0 waiting with 3 marked and not sent does not cheer; Send all then cheers once', () => {
  const t = cheersTracker();
  t.see({ waiting: 1, marked: 2 });
  assert.equal(t.see({ waiting: 0, marked: 3 }, { byHer: true }), false, 'the last answer is still a draft');
  assert.equal(t.see({ waiting: 0, marked: 0 }, { byHer: true }), true, 'Send all cleared it');
  assert.equal(t.see({ waiting: 0, marked: 0 }, { byHer: true }), false, 'staying at none does not cheer again');
});

test('a new card answered and sent again cheers again', () => {
  const t = cheersTracker();
  t.see({ waiting: 1 });
  t.see({ marked: 1 }, { byHer: true });
  assert.equal(t.see({}, { byHer: true }), true);
  t.see({ waiting: 1 });
  t.see({ marked: 1 }, { byHer: true });
  assert.equal(t.see({}, { byHer: true }), true);
});

test('reduced motion never cheers, and nor does a pile emptied without her', () => {
  const r = cheersTracker();
  r.see({ marked: 1 });
  assert.equal(r.see({}, { byHer: true, reduced: true }), false);
  const s = cheersTracker();
  s.see({ waiting: 3 });
  assert.equal(s.see({}, { byHer: false }), false);
});
