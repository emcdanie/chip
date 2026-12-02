// Rule (e) of the responsive check (25 Nov 2026: a toolbar that broke at 320 passed every check): a control outside the
// window, cut by its box, or drawn over a picture fails; a pin made to sit on the picture, a control in a row that
// scrolls sideways, and a control under a scroll do not.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { controlFindings } from '../../scripts/lib/control-rules.mjs';

const box = (left, top, w, h) => ({ left, top, right: left + w, bottom: top + h });
const ctl = (o) => ({ label: 'button "Zoom in"', rect: box(10, 10, 44, 44), seen: box(10, 10, 44, 44), fixed: false, hScroll: false, onPicture: false, over: [], ...o });
const run = (...controls) => controlFindings({ W: 320, H: 800, controls });

test('a control that fits, seen whole, over nothing, passes', () => {
  assert.deepEqual(run(ctl({})), []);
});

test('a control past the right edge fails, unless its row scrolls sideways', () => {
  assert.match(run(ctl({ rect: box(300, 10, 44, 44), seen: box(300, 10, 20, 44) }))[0], /24px past the window's right edge/);
  assert.deepEqual(run(ctl({ rect: box(300, 10, 44, 44), seen: box(300, 10, 44, 44), hScroll: true })), [], 'a scrolling chip row reaches past the edge by design');
});

test('in a fixed toolbar or footer, a control below the window fails; in the page it is reached by scrolling', () => {
  assert.match(run(ctl({ rect: box(10, 780, 44, 44), seen: box(10, 780, 44, 20), fixed: true }))[0], /24px below the window/);
  assert.deepEqual(run(ctl({ rect: box(10, 780, 44, 44), seen: box(10, 780, 44, 44) })), []);
  assert.match(run(ctl({ fixed: true, seen: null }))[0], /hidden by the box around it/);
});

test('a control cut by a box that hides overflow fails, once', () => {
  const f = run(ctl({ seen: box(10, 10, 30, 44) }));
  assert.equal(f.length, 1);
  assert.match(f[0], /is cut by 14 x 0px/);
});

test('a control drawn over a picture fails; a pin made to sit on it, or one under the picture, does not', () => {
  const over = [{ label: 'img "After, 1440"', dx: 44, dy: 44, onTop: true }];
  assert.match(run(ctl({ over }))[0], /covers img "After, 1440" by 44 x 44px/);
  assert.deepEqual(run(ctl({ over, onPicture: true })), []);
  assert.deepEqual(run(ctl({ over: [{ ...over[0], onTop: false }] })), []);
  assert.deepEqual(run(ctl({ over: [{ ...over[0], dx: 3 }] })), [], 'touching the edge is not covering');
});

// The commit gate measures the views and overlays too (25 Nov: the Needs you review view was never in the check's routes)
const { RESPONSIVE_ROUTES, STATES, responsiveRoutesOfFile, responsiveWhy, responsiveWatched } = await import('../../scripts/lib/stage-leaders.mjs');
test('the review view, an open drawer, the Work panel and Mark up are measured, each with a proof it opened', () => {
  for (const r of ['#/work?filter=needs', '#/health?drawer=contrast', '#/work+panel', '#/work+markup']) {
    assert.ok(RESPONSIVE_ROUTES.includes(r), r);
    assert.ok(STATES[r]?.proof, `${r} has a proof`);
  }
  assert.ok(RESPONSIVE_ROUTES.includes('#/work') && RESPONSIVE_ROUTES.includes('#/not-again'));
});

test('a Needs you file needs the review view clean; a template needs every route and state; a file never watched before is now', () => {
  assert.ok(responsiveWatched().includes('app/src/pages/NeedsYouView.jsx'));
  assert.ok(responsiveWatched().includes('app/src/templates/PicturePins.jsx'));
  assert.deepEqual(responsiveRoutesOfFile('app/src/pages/NeedsYouView.jsx'), ['#/work?filter=needs']);
  assert.deepEqual(responsiveRoutesOfFile('app/src/templates/MarkUp.jsx'), RESPONSIVE_ROUTES);
  const f = 'app/src/pages/NeedsYouView.jsx';
  const now = { [f]: 'h1' };
  assert.equal(responsiveWhy(null, [f], now), 'it has not been run');
  assert.match(responsiveWhy({ files: { [f]: 'h0' }, routes: {} }, [f], now), /another version/);
  assert.match(responsiveWhy({ files: now, routes: { '#/work': true } }, [f], now), /not clean on #\/work\?filter=needs/);
  assert.equal(responsiveWhy({ files: now, routes: { '#/work?filter=needs': true } }, [f], now), null);
  assert.equal(responsiveWhy(null, ['server/lib/x.mjs'], now), null, 'a file no page draws is not gated');
});

const { seenThrough } = await import('../../scripts/lib/control-rules.mjs');
test("a control under a box's own scroll fold is reached by scrolling, not cut, even inside a box that hides overflow", () => {
  // a board card 50px below its lane's fold: the lane scrolls, the board around it hides its overflow
  const card = box(10, 650, 200, 100);
  const lane = { rect: box(0, 0, 220, 700), clipX: true, clipY: true, scrollsX: false, scrollsY: true };
  const board = { rect: box(0, 0, 900, 700), clipX: true, clipY: true, scrollsX: false, scrollsY: false };
  assert.deepEqual(seenThrough(card, [lane, board]).seen, card);
  assert.deepEqual(run(ctl({ rect: card, seen: seenThrough(card, [lane, board]).seen })), []);
  // the same box hiding its overflow with no scroll anywhere inside it: cut
  const cut = seenThrough(card, [{ ...lane, scrollsY: false }, board]);
  assert.match(run(ctl({ rect: card, seen: cut.seen }))[0], /is cut by 0 x 50px/);
  // a sideways scroll makes the row reachable that way, and is passed on as hScroll
  assert.equal(seenThrough(card, [{ ...lane, scrollsX: true }]).hScroll, true);
});

const { mustShow, controlsSource } = await import('../../scripts/lib/control-rules.mjs');
test('only a fixed layer or an open dialog must be on screen; a sticky table header lower on the page is reached by scrolling', () => {
  assert.equal(mustShow([{ position: 'static' }, { position: 'sticky' }, { position: 'relative' }]), false);
  assert.equal(mustShow([{ position: 'static' }, { position: 'fixed' }]), true);
  assert.equal(mustShow([{ position: 'static', openDialog: true }]), true);
  // the page-side source carries both helpers in, so it runs on its own
  assert.doesNotMatch(controlsSource(), /SEEN_THROUGH|MUST_SHOW/);
});
