// Rule (f) of the responsive check (25 Nov 2026): the Needs you footer's helper line, squeezed to one letter a line at 768
// and 685, fails; text that fits, a long path that may break, and a short label do not.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { squeezedText, textSource } from '../../scripts/lib/text-rules.mjs';

const helper = 'Accept says it looks right. Change asks for a comment.';
test('the squeezed footer helper fails both ways: one letter a line, and narrower than its longest word', () => {
  assert.match(squeezedText({ label: 'p "Accept says"', text: helper, lines: 45, boxWidth: 9, longestWordWidth: 60 }), /letter by letter: 45 characters on 45 lines/);
  // at 685 the box reported no width at all while its 45 letters ran down the screen
  assert.match(squeezedText({ label: 'span', text: helper, lines: 45, boxWidth: 0, longestWordWidth: 60 }), /letter by letter/);
  assert.match(squeezedText({ label: 'p "x"', text: 'Accept the change', lines: 2, boxWidth: 40, longestWordWidth: 58 }), /40px wide, narrower than its longest word \(58px\)/);
});

test('text that fits passes, and so does a short label or a box with no long word', () => {
  assert.equal(squeezedText({ label: 'p', text: helper, lines: 2, boxWidth: 380, longestWordWidth: 60 }), null);
  assert.equal(squeezedText({ label: 'span', text: 'A · B', lines: 1, boxWidth: 30, longestWordWidth: 0 }), null);
  assert.equal(squeezedText({ label: 'span', text: '0 of 12', lines: 1, boxWidth: 50, longestWordWidth: 0 }), null);
  assert.doesNotMatch(textSource(), /SQUEEZED/);
});
