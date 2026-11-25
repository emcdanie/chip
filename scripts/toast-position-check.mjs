// Toast position check (Elleta, 25 Nov 2026, Connectors: "Notifications sit at the top": toasts at the top centre on every
// page, never at the bottom, never over the content they refer to).
//   static (default, no browser): every toast or notification box in app/src CSS and JSX must be placed at the top centre;
//     fails on bottom or corner placement. It reads the CSS the app loads, so a retired stylesheet cannot pass for it.
//   --browser: opens Connectors, Set up Notion, runs Test it, and asserts the toast sits at the top, centred, and does not
//     overlap the open drawer. NOT YET RUN (25 Nov): one session holds the browser at a time on this Mac.
// Usage: node scripts/toast-position-check.mjs [--browser] [--app http://localhost:3160]
import { createRequire } from 'node:module';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cssToastPlacements, jsxToastPlacements, judgeToastPlacements, judgeToastRect } from './lib/rails-limits.mjs';

const ROOT = join(fileURLToPath(import.meta.url), '..', '..');
const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]));
const files = walk(join(ROOT, 'app/src')).filter((f) => !/\.stories\./.test(f));
const fails = [];
let boxes = 0;
for (const f of files) {
  const src = readFileSync(f, 'utf8');
  const found = f.endsWith('.css') ? cssToastPlacements(src) : /\.jsx?$/.test(f) ? jsxToastPlacements(src) : [];
  boxes += found.length;
  for (const m of judgeToastPlacements(found)) fails.push(`${relative(ROOT, f)}: ${m}`);
}
console.log(`toast-position (static): ${boxes} toast box(es) measured in app/src.`);
if (!boxes) fails.push('no toast box found in app/src: the check measured nothing');

if (process.argv.includes('--browser')) {
  const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : d; };
  const { bellaDir } = await import('./lib/bella-dir.mjs');
  const { chromium } = createRequire(join(bellaDir(), 'package.json'))('playwright');
  const browser = await chromium.launch();
  for (const viewport of [{ width: 1440, height: 900 }, { width: 320, height: 720 }]) {
    const page = await browser.newPage({ viewport });
    await page.goto(`${arg('app', 'http://localhost:3160')}/#/connectors`);
    await page.getByRole('button', { name: 'Set up Notion' }).first().click();
    await page.getByRole('button', { name: /test it/i }).first().click();
    const toast = page.locator('.chip-toasts [data-bella-component="toast"]').first();
    await toast.waitFor({ timeout: 15000 });
    const rect = await toast.evaluate((el) => { const r = el.getBoundingClientRect(); return { top: r.top, left: r.left, right: r.right, bottom: r.bottom, width: r.width }; });
    const drawer = await page.locator('[role="dialog"]').first().evaluate((el) => { const r = el.getBoundingClientRect(); return { top: r.top, left: r.left, right: r.right, bottom: r.bottom }; }).catch(() => null);
    for (const m of judgeToastRect({ rect, viewport, drawer })) fails.push(`Connectors, Set up Notion at ${viewport.width}: ${m}`);
    console.log(`toast-position (browser) ${viewport.width}: toast top ${Math.round(rect.top)}px, drawer ${drawer ? 'open' : 'not found'}.`);
    await page.close();
  }
  await browser.close();
}
if (fails.length) { console.error(fails.map((m) => `  ${m}`).join('\n')); console.error(`toast-position: ${fails.length} failure(s).`); process.exit(1); }
console.log('toast-position: passes.');
