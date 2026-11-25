// Toast position check (her rule, 25 Nov 2026, "Notifications sit at the top", then "toasts are centred"): from 768 a
// toast sits at the top centre, under the page's top row, never over a drawer; on a phone (under 768) at the bottom
// centre, in thumb reach, never over a covering drawer's title row or buttons.
//   static (default, no browser): every toast or notification box in app/src CSS and JSX is checked: the phone-scoped
//     one ([data-place='phone']) must be bottom centre, every other one top centre, and the phone one must exist.
//   --browser: opens Connectors, Set up Notion, runs Test it, at 1440 and 320, and measures the toast against the window
//     and the open drawer.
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
    await page.waitForTimeout(400); // the drawer's slide and the toast's measured place settle
    const measured = await page.evaluate(([toastSel]) => {
      const b = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return { top: r.top, left: r.left, right: r.right, bottom: r.bottom, width: r.width }; };
      const d = [...document.querySelectorAll('dialog[open][data-bella-component="drawer"]')].pop();
      const last = d?.lastElementChild;
      const footer = last && last !== d.firstElementChild && last.getAttribute('role') !== 'region' ? last : null;
      return { rect: b(document.querySelector(toastSel)), drawer: b(d), drawerParts: d ? { 'title row': b(d.firstElementChild), ...(footer ? { footer: b(footer) } : {}) } : {} };
    }, ['.chip-toasts [data-bella-component="toast"]']);
    const { drawer, drawerParts } = measured;
    for (const m of judgeToastRect({ rect: measured.rect ?? rect, viewport, drawer, drawerParts })) fails.push(`Connectors, Set up Notion at ${viewport.width}: ${m}`);
    console.log(`toast-position (browser) ${viewport.width}: toast top ${Math.round(rect.top)}px, drawer ${drawer ? 'open' : 'not found'}.`);
    await page.close();
  }
  await browser.close();
}
if (fails.length) { console.error(fails.map((m) => `  ${m}`).join('\n')); console.error(`toast-position: ${fails.length} failure(s).`); process.exit(1); }
console.log('toast-position: passes.');
