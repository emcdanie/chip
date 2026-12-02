// Section length and dead-space check (Elleta, 25 Nov 2026, "Sections are short by default"): at 1440 and 320, every
// section and card must run no further than one screen and leave no more than 24px empty under its last content.
// Limits used (the rule names no pixels): height <= the window's height (1440x900, 320x720); dead space <= 24px, the
// card rule's number. NOT YET RUN (25 Nov): it needs a CHIP server and the one browser slot.
// Usage: node scripts/section-length-check.mjs [--app http://localhost:3160] [--route '#/health']
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { bellaDir } from './lib/bella-dir.mjs';
import { VIEWPORTS, judgeSection } from './lib/rails-limits.mjs';

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : d; };
const APP = arg('app', 'http://localhost:3160');
const ROUTES = arg('route', null) ? [arg('route')] : ['#/work', '#/health', '#/health/audits', '#/system/components', '#/system/foundations', '#/system/history', '#/playground', '#/system-map', '#/connectors', '#/team', '#/not-again'];
const { chromium } = createRequire(join(bellaDir(), 'package.json'))('playwright');

// run in the page: each section or card with its height and the empty space between its last content and its bottom edge
const measure = () => {
  const label = (el) => (el.getAttribute('aria-label') || el.querySelector('h1,h2,h3,[data-bella-component="card-title"]')?.textContent || el.tagName).trim().slice(0, 40);
  const els = [...document.querySelectorAll('main section, main [data-bella-component="card"]')].filter((el) => {
    const s = getComputedStyle(el); const r = el.getBoundingClientRect();
    return s.display !== 'none' && s.visibility !== 'hidden' && r.height > 56 && !el.closest('[role="dialog"], dialog, [popover]');
  });
  return els.map((el) => {
    const r = el.getBoundingClientRect();
    let last = r.top;
    for (const d of el.querySelectorAll('*')) {
      const s = getComputedStyle(d); const b = d.getBoundingClientRect();
      if (s.display === 'none' || s.visibility === 'hidden' || b.height === 0 || b.width === 0) continue;
      const hasPaint = d.children.length === 0 || s.backgroundColor !== 'rgba(0, 0, 0, 0)' || s.borderTopWidth !== '0px';
      if (hasPaint) last = Math.max(last, b.bottom);
    }
    return { name: label(el), height: r.height, deadBelow: Math.max(0, r.bottom - last) };
  });
};

const browser = await chromium.launch();
const fails = [];
const lines = [];
for (const viewport of VIEWPORTS) {
  const page = await browser.newPage({ viewport });
  for (const route of ROUTES) {
    await page.goto(`${APP}/${route}`);
    await page.waitForLoadState('networkidle');
    const found = await page.evaluate(measure);
    let worst = 0;
    for (const s of found) {
      worst = Math.max(worst, s.height);
      for (const m of judgeSection(s, viewport)) fails.push(`${route} at ${viewport.width}: "${s.name}" ${m}`);
    }
    lines.push(`${route} at ${viewport.width}: ${found.length} sections measured, tallest ${Math.round(worst)}px`);
  }
  await page.close();
}
await browser.close();
console.log(lines.join('\n'));
if (fails.length) { console.error(fails.map((m) => `  ${m}`).join('\n')); console.error(`section-length: ${fails.length} failure(s).`); process.exit(1); }
console.log('section-length: passes.');
