import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cssToastPlacements, jsxToastPlacements, judgeSection, judgeToastPlacements, judgeToastRect } from '../../scripts/lib/rails-limits.mjs';

const ROOT = join(fileURLToPath(import.meta.url), '..', '..', '..');

test('a section past one screen, or with over 24px dead space, fails', () => {
  const vp = { width: 1440, height: 900 };
  assert.deepEqual(judgeSection({ height: 600, deadBelow: 24 }, vp), []);
  assert.equal(judgeSection({ height: 901, deadBelow: 0 }, vp).length, 1);
  assert.equal(judgeSection({ height: 100, deadBelow: 25 }, vp).length, 1);
  assert.equal(judgeSection({ height: 1000, deadBelow: 80 }, { width: 320, height: 720 }).length, 2);
});

test('toast CSS: bottom and corner fail, top centre passes', () => {
  const top = '.chip-toasts { position: fixed; inset-block-start: 16px; inset-inline-start: 50%; transform: translateX(-50%); }';
  const bottom = '.chip-toasts { position: fixed; inset-block-end: 24px; inset-inline-start: 50%; transform: translateX(-50%); }';
  const corner = '.app-toast { position: fixed; top: 8px; right: 8px; }';
  assert.deepEqual(judgeToastPlacements(cssToastPlacements(top)), []);
  assert.equal(judgeToastPlacements(cssToastPlacements(bottom)).length, 1);
  assert.match(judgeToastPlacements(cssToastPlacements(corner))[0], /corner/);
  assert.deepEqual(cssToastPlacements('/* .x-toast { position: fixed; bottom: 0 } */ .a { color: red }'), []);
});

test('toast JSX inline style at the bottom fails', () => {
  assert.equal(judgeToastPlacements(jsxToastPlacements('<div className="my-toast" style={{ position: "fixed", bottom: 12 }}>')).length, 1);
  assert.deepEqual(jsxToastPlacements('<div className="my-toast" style={{ top: 12 }}>'), []);
});

test('toast rect: must be near the top, centred and clear of the drawer', () => {
  const viewport = { width: 1440, height: 900 };
  const ok = { top: 16, left: 540, right: 900, bottom: 80, width: 360 };
  assert.deepEqual(judgeToastRect({ rect: ok, viewport, drawer: { left: 1000, right: 1440, top: 0, bottom: 900 } }), []);
  assert.equal(judgeToastRect({ rect: { ...ok, top: 800, bottom: 860 }, viewport }).length, 1);
  assert.match(judgeToastRect({ rect: { ...ok, left: 900, right: 1260 }, viewport, drawer: { left: 1000, right: 1440, top: 0, bottom: 900 } }).join(), /overlaps/);
});

test('the checker finds the toast box CHIP draws today (so it cannot pass on nothing)', () => {
  const css = readFileSync(join(ROOT, 'app/src/templates/Screen.css'), 'utf8');
  const found = cssToastPlacements(css);
  assert.ok(found.some((p) => /chip-toasts/.test(p.selector)));
  assert.ok(readdirSync(join(ROOT, 'app/src/templates')).includes('Toasts.jsx'));
});
