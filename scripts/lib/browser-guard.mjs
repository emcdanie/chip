// Browser-check guard (Elleta, 25 Nov 2026: the card check sat at 0% CPU for 8 to 14 minutes twice and blocked every
// commit; Chromium also crashed under memory pressure). Playwright's page.evaluate, page.screenshot and a bare
// goto have no deadline of their own, and a crashed renderer never answers, so one stuck page held the whole run.
// This wraps each measured page (a route at a width in a state) in a time budget and a crash listener. On a timeout
// or a crash it closes that context, tries the page ONCE more in a fresh context (and a fresh browser if the old one
// died), and if it fails again it records a FAILURE for that page ("timed out" or "page crashed", with its label)
// and moves on. It never passes silently. A whole-run budget stops the run with a clear message, every unmeasured
// page counted as a failure, and a hard watchdog ends the process if even that cannot finish.
// Usage:
//   const guard = createGuard({ chromium, name: 'card-align-check', pageBudgetMs: 120000, runBudgetMs: 45 * 60000 });
//   const r = await guard.page('#/work 1440', { context: { viewport: {...} }, init: (ctx) => ctx.addInitScript(...) },
//                              async (page, ctx) => value);   // value is returned, never pushed: a retry re-runs fn
//   ... r.ok / r.value / r.error ...;  await guard.close();  process.exit(guard.finish(failedCount))
const DEFAULT_PAGE_MS = 90_000;
const DEFAULT_RUN_MS = 40 * 60_000;
const SETUP_MS = 30_000;
const CLOSE_MS = 10_000;

export const withTimeout = (promise, ms, what) =>
  new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`timed out after ${Math.round(ms / 1000)}s: ${what}`)), ms);
    promise.then(
      (v) => { clearTimeout(t); resolve(v); },
      (e) => { clearTimeout(t); reject(e); },
    );
  });

export function createGuard({ chromium, name = 'check', pageBudgetMs = DEFAULT_PAGE_MS, runBudgetMs = DEFAULT_RUN_MS, launchOptions = {}, log = console.log, exit = (code) => process.exit(code) }) {
  const startedAt = Date.now();
  const failures = [];
  let browser = null;
  let done = 0;
  let expiredNoted = false;
  const secs = (from) => ((Date.now() - from) / 1000).toFixed(1);

  // even a run that cannot end itself ends: the budget plus a minute, then the process leaves with a failing code
  const watchdog = setTimeout(() => {
    log(`${name}: HARD STOP: the run budget of ${Math.round(runBudgetMs / 1000)}s plus 60s is over and a call is still stuck. ${failures.length} page(s) failed so far.`);
    exit(1);
  }, runBudgetMs + 60_000);
  watchdog.unref?.();

  const getBrowser = async () => {
    if (browser && browser.isConnected?.() !== false) return browser;
    browser = await withTimeout(chromium.launch(launchOptions), SETUP_MS, 'launching the browser');
    return browser;
  };
  const dropBrowser = async () => {
    const b = browser;
    browser = null;
    if (b) await withTimeout(Promise.resolve(b.close()), CLOSE_MS, 'closing the browser').catch(() => {});
  };

  const attempt = async (opts, fn, budget) => {
    let ctx = null;
    let timer = null;
    let closeFailed = false;
    try {
      const b = await getBrowser();
      ctx = await withTimeout(b.newContext(opts.context ?? {}), SETUP_MS, 'opening a browser context');
      if (opts.init) await withTimeout(Promise.resolve(opts.init(ctx)), SETUP_MS, 'setting up the context');
      const page = await withTimeout(ctx.newPage(), SETUP_MS, 'opening a page');
      page.setDefaultTimeout?.(30_000);
      page.setDefaultNavigationTimeout?.(60_000);
      const crashed = new Promise((_, reject) => page.on('crash', () => reject(new Error('page crashed'))));
      const timedOut = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`timed out after ${Math.round(budget / 1000)}s`)), budget); });
      return await Promise.race([Promise.resolve(fn(page, ctx)), crashed, timedOut]);
    } finally {
      clearTimeout(timer);
      if (ctx) await withTimeout(Promise.resolve(ctx.close()), CLOSE_MS, 'closing the context').catch(() => { closeFailed = true; });
      // a context that will not close means the browser is wedged: the next page gets a new one
      if (closeFailed) await dropBrowser();
    }
  };

  return {
    failures,
    get expired() { return Date.now() - startedAt > runBudgetMs; },
    async page(label, opts, fn) {
      const t0 = Date.now();
      done += 1;
      if (this.expired) {
        const error = `not measured: the run budget of ${Math.round(runBudgetMs / 1000)}s was used up`;
        if (!expiredNoted) { expiredNoted = true; log(`${name}: RUN BUDGET OF ${Math.round(runBudgetMs / 1000)}s USED UP: the pages after this one are not measured and count as failures.`); }
        failures.push({ label, error });
        log(`[${name}] FAIL ${secs(t0).padStart(5)}s  ${label}: ${error}`);
        return { ok: false, error, seconds: 0, retried: false };
      }
      // a page gets what is left of the run, never more than its own budget
      const budget = Math.max(1000, Math.min(opts.budgetMs ?? pageBudgetMs, runBudgetMs - (Date.now() - startedAt)));
      let lastError = null;
      for (let tryNo = 1; tryNo <= 2; tryNo += 1) {
        try {
          const value = await attempt(opts, fn, budget);
          log(`[${name}] ok   ${secs(t0).padStart(5)}s  ${label}${tryNo > 1 ? '  (second try)' : ''}`);
          return { ok: true, value, seconds: Number(secs(t0)), retried: tryNo > 1 };
        } catch (e) {
          lastError = e;
          log(`[${name}] ${tryNo === 1 ? 'retry' : 'FAIL '} ${secs(t0).padStart(5)}s  ${label}: ${e.message}${tryNo === 1 ? ' (trying once more in a fresh context)' : ''}`);
          if (/crashed|Target closed|has been closed|disconnected/i.test(e.message)) await dropBrowser();
        }
      }
      const error = /crashed/.test(lastError.message) ? 'page crashed' : /timed out/.test(lastError.message) ? `timed out (${lastError.message})` : lastError.message;
      failures.push({ label, error });
      return { ok: false, error, seconds: Number(secs(t0)), retried: true };
    },
    async close() {
      clearTimeout(watchdog);
      await dropBrowser();
    },
    // print every guard failure and return the exit code: 1 when any page failed or the caller's own count is above 0
    finish(otherFailures = 0) {
      for (const f of failures) log(`FAIL ${f.label}: ${f.error}`);
      log(`${name}: ${done} page(s) in ${secs(startedAt)}s${failures.length ? `, ${failures.length} timed out, crashed or not measured` : ''}.`);
      return failures.length || otherFailures ? 1 : 0;
    },
  };
}
