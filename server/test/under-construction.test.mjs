// Under construction: with the switch off, Playground and Team are absent from the side menu data and Find, and
// their addresses answer with the notice; with it on they are present (the menu rows tagged) and open as today.
// The switch itself is on only for CHIP_UNDER_CONSTRUCTION=1 or "underConstruction": true in the local config.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { visibleEntries, routeGate, isUnderConstruction, MENU_TAG } from '../../app/src/templates/underConstruction.js';
import { underConstructionOn } from '../lib/config.mjs';

const menu = [
  { label: 'Work', href: '#/work' },
  { label: 'Playground', href: '#/playground' },
  { label: 'Not again', href: '#/not-again' },
  { label: 'Team', href: '#/team' },
  { label: 'Connectors', href: '#/connectors' },
];
const names = (l) => l.map((e) => e.label);

test('off: the two pages are not in the menu data', () => {
  assert.deepEqual(names(visibleEntries(menu, false)), ['Work', 'Not again', 'Connectors']);
});
test('on: both are in the menu, tagged with the menu word, the rest untouched', () => {
  const on = visibleEntries(menu, true);
  assert.deepEqual(names(on), names(menu));
  assert.equal(on.find((e) => e.label === 'Team').badge, MENU_TAG);
  assert.equal(on.find((e) => e.label === 'Playground').badge, MENU_TAG);
  assert.equal(on.find((e) => e.label === 'Work').badge, undefined);
});
test('routes: off shows the notice for both, with or without a query; every other address is untouched', () => {
  for (const h of ['#/playground', '#/team', '#/team?state=quiet', '#/playground?project=chip&route=%23%2Fwork']) assert.equal(routeGate(h, false), 'notice', h);
  for (const h of ['#/work', '#/health', '#/system/components', '#/connectors']) assert.equal(routeGate(h, false), null, h);
});
test('routes: on opens both as today', () => {
  assert.equal(routeGate('#/playground', true), null);
  assert.equal(routeGate('#/team', true), null);
});
test('the switch is off unless set, by environment or by the local config', () => {
  assert.equal(underConstructionOn({}, {}), false);
  assert.equal(underConstructionOn({ CHIP_UNDER_CONSTRUCTION: '0' }, {}), false);
  assert.equal(underConstructionOn({ CHIP_UNDER_CONSTRUCTION: '1' }, {}), true);
  assert.equal(underConstructionOn({}, { underConstruction: true }), true);
  assert.equal(underConstructionOn({}, { underConstruction: 'yes' }), false);
});
