import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGuard, withTimeout } from '../../scripts/lib/browser-guard.mjs';

// a fake Playwright: the page records its listeners so a test can fire 'crash'
const fakeChromium = (onPage) => {
  const state = { launches: 0, contexts: 0, closed: 0, pages: [] };
  const chromium = {
    async launch() {
      state.launches += 1;
      return {
        isConnected: () => true,
        async close() {},
        async newContext() {
          state.contexts += 1;
          return {
            async newPage() {
              const handlers = {};
              const page = { setDefaultTimeout() {}, setDefaultNavigationTimeout() {}, on: (e, h) => { handlers[e] = h; }, fire: (e) => handlers[e]?.() };
              state.pages.push(page);
              onPage?.(page, state);
              return page;
            },
            async close() { state.closed += 1; },
          };
        },
      };
    },
  };
  return { chromium, state };
};
const quiet = () => {};

test('withTimeout rejects a promise that never resolves', async () => {
  await assert.rejects(withTimeout(new Promise(() => {}), 30, 'a hang'), /timed out after 0s: a hang/);
});

test('a page that never resolves is retried once, then recorded as a failure, and the run goes on', async () => {
  const { chromium, state } = fakeChromium();
  const guard = createGuard({ chromium, pageBudgetMs: 60, log: quiet });
  const r = await guard.page('#/work 1440', {}, () => new Promise(() => {}));
  assert.equal(r.ok, false);
  assert.match(r.error, /timed out/);
  assert.equal(state.contexts, 2, 'a fresh context for the second try');
  assert.equal(state.closed, 2, 'both contexts are closed');
  assert.equal(guard.failures.length, 1);
  assert.equal(guard.failures[0].label, '#/work 1440');
  const next = await guard.page('#/health 1440', {}, async () => 7);
  assert.deepEqual([next.ok, next.value], [true, 7]);
  assert.equal(guard.finish(), 1, 'a timed-out page makes the run fail');
  await guard.close();
});

test('a crashed page is recorded as "page crashed" after one retry', async () => {
  const { chromium, state } = fakeChromium();
  const guard = createGuard({ chromium, pageBudgetMs: 2000, log: quiet });
  const r = await guard.page('#/health 320', {}, (page) => new Promise(() => setTimeout(() => page.fire('crash'), 5)));
  assert.equal(r.ok, false);
  assert.equal(r.error, 'page crashed');
  assert.equal(state.contexts, 2);
  await guard.close();
});

test('a page that crashes once and then works passes on the second try', async () => {
  const { chromium } = fakeChromium();
  const guard = createGuard({ chromium, pageBudgetMs: 2000, log: quiet });
  let n = 0;
  const r = await guard.page('p', {}, (page) => (++n === 1 ? new Promise(() => setTimeout(() => page.fire('crash'), 5)) : Promise.resolve('fine')));
  assert.deepEqual([r.ok, r.value, r.retried], [true, 'fine', true]);
  assert.equal(guard.finish(), 0);
  await guard.close();
});

test('an error thrown by the measurement is not hidden', async () => {
  const { chromium } = fakeChromium();
  const guard = createGuard({ chromium, log: quiet });
  const r = await guard.page('p', {}, async () => { throw new Error('boom'); });
  assert.equal(r.ok, false);
  assert.equal(r.error, 'boom');
  await guard.close();
});

test('once the run budget is used up, later pages fail as not measured, with a message', async () => {
  const { chromium } = fakeChromium();
  const lines = [];
  const guard = createGuard({ chromium, runBudgetMs: 30, pageBudgetMs: 20, log: (l) => lines.push(l) });
  await guard.page('a', {}, () => new Promise(() => {}));
  const r = await guard.page('b', {}, async () => 1);
  assert.equal(r.ok, false);
  assert.match(r.error, /not measured/);
  assert.ok(lines.some((l) => /RUN BUDGET/.test(l)));
  assert.equal(guard.finish(), 1);
  await guard.close();
});

test('each page prints a progress line with its label', async () => {
  const { chromium } = fakeChromium();
  const lines = [];
  const guard = createGuard({ chromium, name: 'x', log: (l) => lines.push(l) });
  await guard.page('#/work 1440 menu-open', {}, async () => 1);
  assert.ok(lines.some((l) => /^\[x\] ok .*#\/work 1440 menu-open/.test(l)));
  await guard.close();
});
