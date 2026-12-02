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

test('toast CSS: top centre from 768 and bottom centre on a phone pass; bottom, corner or no phone placement fail', () => {
  const top = '.chip-toasts { position: fixed; inset-block-start: 16px; inset-inline-start: 50%; transform: translateX(-50%); }';
  const phone = ".chip-toasts[data-place='phone'] { position: fixed; inset-block-start: auto; inset-block-end: 24px; inset-inline-start: 50%; transform: translateX(-50%); }";
  const bottom = '.chip-toasts { position: fixed; inset-block-end: 24px; inset-inline-start: 50%; transform: translateX(-50%); }';
  const phoneTop = ".chip-toasts[data-place='phone'] { position: fixed; inset-block-start: 16px; inset-inline-start: 50%; transform: translateX(-50%); }";
  const corner = '.app-toast { position: fixed; top: 8px; right: 8px; }';
  assert.deepEqual(judgeToastPlacements(cssToastPlacements(top + phone)), []);
  assert.match(judgeToastPlacements(cssToastPlacements(top)).join(), /no phone placement/);
  assert.match(judgeToastPlacements(cssToastPlacements(bottom + phone)).join(), /placed at the bottom/);
  assert.match(judgeToastPlacements(cssToastPlacements(top + phoneTop)).join(), /phone toasts sit at the bottom/);
  assert.match(judgeToastPlacements(cssToastPlacements(corner))[0], /corner/);
  assert.deepEqual(cssToastPlacements('/* .x-toast { position: fixed; bottom: 0 } */ .a { color: red }'), []);
});

test('toast JSX inline style at the bottom fails', () => {
  assert.ok(judgeToastPlacements(jsxToastPlacements('<div className="my-toast" style={{ position: "fixed", bottom: 12 }}>')).length >= 1);
  assert.deepEqual(jsxToastPlacements('<div className="my-toast" style={{ top: 12 }}>'), []);
});

test('toast rect from 768: near the top, centred beside the drawer and clear of it', () => {
  const viewport = { width: 1440, height: 900 };
  const drawer = { left: 1000, right: 1440, top: 0, bottom: 900 };
  const ok = { top: 72, left: 320, right: 680, bottom: 136, width: 360 };
  assert.deepEqual(judgeToastRect({ rect: ok, viewport, drawer }), []);
  assert.match(judgeToastRect({ rect: { ...ok, top: 800, bottom: 860 }, viewport }).join(), /belongs at the top/);
  assert.match(judgeToastRect({ rect: { ...ok, left: 900, right: 1260 }, viewport, drawer }).join(), /overlaps/);
});

test('toast rect on a phone: near the bottom, centred, never over a covering drawer title row or buttons', () => {
  const viewport = { width: 320, height: 720 };
  const ok = { top: 600, left: 16, right: 304, bottom: 660, width: 288 };
  const drawer = { left: 0, right: 320, top: 0, bottom: 720 };
  const drawerParts = { 'title row': { left: 0, right: 320, top: 0, bottom: 64 }, footer: { left: 0, right: 320, top: 664, bottom: 720 } };
  assert.deepEqual(judgeToastRect({ rect: ok, viewport }), []);
  assert.deepEqual(judgeToastRect({ rect: ok, viewport, drawer, drawerParts }), []);
  assert.match(judgeToastRect({ rect: { ...ok, top: 72, bottom: 132 }, viewport }).join(), /belongs at the bottom/);
  assert.match(judgeToastRect({ rect: { ...ok, top: 640, bottom: 700 }, viewport, drawer, drawerParts }).join(), /covers the drawer's footer/);
});

test('the checker finds the toast box CHIP draws today (so it cannot pass on nothing)', () => {
  const css = readFileSync(join(ROOT, 'app/src/templates/Screen.css'), 'utf8');
  const found = cssToastPlacements(css);
  assert.ok(found.some((p) => /chip-toasts/.test(p.selector)));
  assert.ok(readdirSync(join(ROOT, 'app/src/templates')).includes('Toasts.jsx'));
});
