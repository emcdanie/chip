// Stage leader check (Elleta, 23 Nov 2026: "the leaders are crossing and a mess.. make sure this doesn't
// happen"). For every part with an anatomy, at 320, 768, 1024 and 1440, it measures what the Components stage
// actually draws and fails when
//   - two leaders cross,
//   - a leader passes through another label, the picked piece's outline tag ("Focus ring · 4px · border/focus"; 1 Dec: Fill
//     and Label ran through it at 1440) or the part,
//   - two labels overlap, or a label is cut by the stage's edge,
//   - a leader's dot is not inside the measured box of the piece its label names (Elleta, 23 Nov: "every dot sat
//     on the top or bottom edge of the fill, not on Send or the ring"). The box is read from the live part: the
//     element the anatomy names (target); the focus ring's box is that grown by its offset, the shadow's is that
//     extended below by its size. A leader may enter the part only on the last leg, to its own dot (down to it, or level
//     with it from a label beside the part).
// Each part-width is measured twice: as it opens, and with a piece picked (its ring, else its first piece), so its tag shows;
// the tag must be whole, inside the stage and clear of its caption, readout and tools (1 Dec: cut and over the caption at 320).
// A part-width also passes in legend mode (numbered pins and a legend under the stage, no leaders), when every pin
// is drawn inside the stage, no two pins overlap, and every name in the legend is whole and on screen. A phone draws
// numbered pins off the part with leaders and the names in a legend (her pick A): both sets of rules apply.
// Usage: node scripts/stage-leader-check.mjs [--app http://localhost:3160] [--out dir] [--part Button]
// Needs a CHIP server and Playwright in BELLA_DIR (as data-sweep.mjs). Exit 1 on any failure.
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { bellaDir } from './lib/bella-dir.mjs';
import { createGuard } from './lib/browser-guard.mjs';
import { RECORD, leaderInputsHash } from './lib/stage-leaders.mjs';

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const APP = arg('app', 'http://localhost:3160');
const OUT = arg('out', join(tmpdir(), 'chip-stage-leaders'));
const ONLY = arg('part', null);
const WIDTHS = [320, 768, 1024, 1440];
const { chromium } = createRequire(join(bellaDir(), 'package.json'))('playwright');
mkdirSync(OUT, { recursive: true });

const bella = await (await fetch(`${APP}/data/bella.json`)).json();
const parts = bella.components.filter((c) => (c.parts ?? []).length && (!ONLY || c.name === ONLY));

/* geometry, run in the page: every leader as a polyline in client pixels, every label's box, the part's box */
const measure = (specs) => {
  const stage = document.querySelector('[data-bella-component="stage"]');
  const live = document.querySelector('[data-stage-part]')?.firstElementChild;
  if (!stage || !live) return null;
  const box = (el) => {
    const r = el.getBoundingClientRect();
    return { l: r.left, r: r.right, t: r.top, b: r.bottom };
  };
  const leaders = [...stage.querySelectorAll('[data-bella-component="leader"] path')]
    .filter((p) => !/arrow|dot/.test(p.getAttribute('class') ?? '') && p.getTotalLength() > 1)
    .map((p) => {
      const m = p.getScreenCTM();
      const n = Math.max(24, Math.ceil(p.getTotalLength() / 3));
      const pts = Array.from({ length: n + 1 }, (_, i) => {
        const q = p.getPointAtLength((p.getTotalLength() * i) / n);
        return [m.a * q.x + m.c * q.y + m.e, m.b * q.x + m.d * q.y + m.f];
      });
      return { label: p.closest('[data-bella-component="leader"]')?.getAttribute('aria-label') ?? '', pts };
    });
  const rows = [...document.querySelectorAll('ul[aria-label$="parts on the stage"] > li')];
  const pins = [...stage.querySelectorAll('[data-stage-pin]')].map((p) => box(p.firstElementChild ?? p));
  const legend = rows.length ? { rows: rows.map((r) => { const t = r.querySelector('[class*="title"], span, p') ?? r; const q = box(r); return { text: r.textContent.trim(), ...q, clipped: [...r.querySelectorAll('*')].some((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflow !== 'visible') || q.r > innerWidth + 0.5 || q.l < -0.5 }; }), pins } : null;
  // each named piece's expected box on screen, and where its dot is
  const root = live.firstElementChild ?? live;
  const sc = root.offsetWidth ? root.getBoundingClientRect().width / root.offsetWidth : 1;
  const pieces = specs.map((x) => {
    let el = !x.target || x.target === ':scope' ? root : root.querySelector(x.target) ?? root;
    // a piece moved out of the part's own box (Button's label rolls its copy out of view on focus): the visible box that
    // holds it, its nearest ancestor inside the part
    const rb = box(root);
    const within = (b) => b.t >= rb.t - 1 && b.b <= rb.b + 1 && b.l >= rb.l - 1 && b.r <= rb.r + 1;
    while (el !== root && !within(box(el))) el = el.parentElement;
    const q = box(el);
    const z = x.zone ?? {};
    if (x.kind === 'ring') {
      const g = Math.abs(z.inset ?? 4) * sc;
      return { ...x, box: { l: q.l - g, r: q.r + g, t: q.t - g, b: q.b + g } };
    }
    if (x.kind === 'shadow') return { ...x, box: { ...q, b: q.b + (z.size ?? 8) * sc } };
    return { ...x, box: q };
  });
  const dist = (pt, b) => Math.hypot(Math.max(b.l - pt[0], 0, pt[0] - b.r), Math.max(b.t - pt[1], 0, pt[1] - b.b));
  const chipBoxes = [...stage.querySelectorAll('[data-stage-chip]')].map(box);
  leaders.forEach((l) => {
    const a = l.pts[0];
    const z = l.pts[l.pts.length - 1];
    const near = (pt) => Math.min(...chipBoxes.map((c) => dist(pt, c)));
    l.dot = near(a) <= near(z) ? z : a; // the end that is not on a label
  });
  const pinDots = [...stage.querySelectorAll('[data-stage-pin]')].map((p) => ({ n: p.textContent.trim(), ...box(p.firstElementChild ?? p) }));
  const tags = [...stage.querySelectorAll('[data-bella-component="anatomy-tag"]')].map((t) => ({ name: t.textContent.trim(), ...box(t), cut: t.scrollWidth > t.clientWidth + 1 }));
  // the stage's corners: its caption, its readout and its tools (direct children outside the content box)
  const corners = [...stage.children].filter((c) => !c.querySelector('[data-stage-part]')).map((c) => ({ name: c.textContent.trim() || 'the tools', ...box(c) }));
  // the pick as each place shows it: the legend's pressed chip, the stage's selected label or pin (its number)
  const num = (el) => (el?.textContent.trim().match(/^\d+/) ?? [null])[0];
  const picked = {
    legend: num(document.querySelector('[data-stage-legend] [aria-pressed="true"], [data-stage-legend] [aria-selected="true"], [data-stage-legend] [aria-current="true"]')),
    stage: num(stage.querySelector('[data-stage-chip] [aria-pressed="true"], [data-stage-chip] [data-selected]')),
  };
  return { legend, pieces, pinDots, tags, corners, picked, stage: box(stage), part: box(live), chips: [...stage.querySelectorAll('[data-stage-chip]')].map((c) => ({ name: c.textContent.trim(), ...box(c) })), leaders };
};

const cross = (p, q, r, s) => {
  const d = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  return d(p, q, r) * d(p, q, s) < 0 && d(r, s, p) * d(r, s, q) < 0;
};
const inside = (pt, b, pad = 0) => pt[0] > b.l + pad && pt[0] < b.r - pad && pt[1] > b.t + pad && pt[1] < b.b - pad;

function judge(g) {
  const bad = [];
  const { leaders, chips, part, stage } = g;
  for (let i = 0; i < leaders.length; i += 1)
    for (let j = i + 1; j < leaders.length; j += 1) {
      const a = leaders[i].pts;
      const b = leaders[j].pts;
      let hit = false;
      for (let x = 0; x < a.length - 1 && !hit; x += 1) for (let y = 0; y < b.length - 1 && !hit; y += 1) hit = cross(a[x], a[x + 1], b[y], b[y + 1]);
      if (hit) bad.push(`leaders cross: ${leaders[i].label} and ${leaders[j].label}`);
    }
  leaders.forEach((l, i) => {
    // the first and last 4px of a line sit on its own label and on the part's edge
    const body = l.pts.filter((_, k) => k > 0 && k < l.pts.length - 1);
    chips.forEach((c, k) => {
      if (k === i) return;
      if (body.some((pt) => inside(pt, c, -1))) bad.push(`${l.label} passes through the label ${c.name}`);
    });
    // the tag on the picked piece's outline: no leader through it
    g.tags.forEach((t) => {
      if (body.some((pt) => inside(pt, t, -1))) bad.push(`${l.label} passes through the tag "${t.name}"`);
    });
    // the last leg runs inside the part to the leader's own dot, nowhere else: straight down to it, or level with it
    if (body.some((pt) => inside(pt, part, 3) && Math.abs(pt[0] - l.dot[0]) > 3 && Math.abs(pt[1] - l.dot[1]) > 3)) bad.push(`${l.label} passes through the part`);
  });
  chips.forEach((c) => g.tags.forEach((t) => c.l < t.r && t.l < c.r && c.t < t.b && t.t < c.b && bad.push(`the label ${c.name} covers the tag "${t.name}"`)));

  for (let i = 0; i < chips.length; i += 1) {
    for (let j = i + 1; j < chips.length; j += 1) {
      const a = chips[i];
      const b = chips[j];
      if (a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b) bad.push(`labels overlap: ${a.name} and ${b.name}`);
    }
    if (chips[i].l < stage.l - 0.5 || chips[i].r > stage.r + 0.5) bad.push(`the stage cuts the label ${chips[i].name}`);
  }
  return bad;
}

/* a dot sits inside the measured box of the piece it names (1px for rounding) */
function judgeDots(g) {
  const bad = [];
  const within = (pt, b) => pt[0] >= b.l - 1 && pt[0] <= b.r + 1 && pt[1] >= b.t - 1 && pt[1] <= b.b + 1;
  if (g.leaders.length) {
    g.leaders.forEach((l) => {
      const piece = g.pieces.find((x) => l.label.endsWith(`points to ${x.title}`));
      if (!piece) return bad.push(`${l.label}: no named piece found`);
      if (!within(l.dot, piece.box)) bad.push(`${piece.title}: its dot is not on the ${piece.title.toLowerCase()} (${Math.round(l.dot[0])}, ${Math.round(l.dot[1])} outside ${Math.round(piece.box.l)}..${Math.round(piece.box.r)} x ${Math.round(piece.box.t)}..${Math.round(piece.box.b)})`);
    });
  } else
    g.pinDots.forEach((d) => {
      const piece = g.pieces.find((x) => String(x.n) === d.n);
      if (piece && !within([(d.l + d.r) / 2, (d.t + d.b) / 2], { l: piece.box.l - 22, r: piece.box.r + 22, t: piece.box.t - 22, b: piece.box.b + 22 })) bad.push(`${piece.title}: pin ${d.n} is not on the ${piece.title.toLowerCase()}`);
    });
  return bad;
}

/* the tag whole, inside the stage, covering none of its corners (1 Dec, fix 5: cut after "border/" over the caption at 320) */
function judgeTag(g) {
  const bad = [];
  g.tags.forEach((t) => {
    if (t.cut || t.l < g.stage.l - 0.5 || t.r > g.stage.r + 0.5) bad.push(`the tag "${t.name}" is cut by the stage's edge`);
    g.corners.forEach((c) => c.l < t.r && t.l < c.r && c.t < t.b && t.t < c.b && bad.push(`the tag "${t.name}" covers ${c.name}`));
  });
  return bad;
}

/* nothing covers a pin, a label, the tag or the part's text (1 Dec, near 800: the tag over pin 2, pins on "Send"), and the
   pick is shown the same in the legend and on the stage (the legend said Shadow while the stage showed Fill) */
function judgeCover(g) {
  const bad = [];
  const hit = (a, b) => a.l < b.r - 0.5 && b.l < a.r - 0.5 && a.t < b.b - 0.5 && b.t < a.b - 0.5;
  const text = g.pieces.filter((x) => x.kind === 'content').map((x) => x.box);
  const pins = g.chips.length ? [] : (g.legend?.pins ?? []);
  [...g.chips.map((c) => ({ what: `the label ${c.name}`, ...c })), ...pins.map((p, i) => ({ what: `pin ${i + 1}`, ...p }))].forEach((c) => {
    text.forEach((t) => hit(c, t) && bad.push(`${c.what} covers the part's text`));
    g.tags.forEach((t) => hit(c, t) && bad.push(`the tag "${t.name}" covers ${c.what}`));
  });
  g.tags.forEach((t) => text.forEach((x) => hit(t, x) && bad.push(`the tag "${t.name}" covers the part's text`)));
  if (g.picked.legend && g.picked.stage && g.picked.legend !== g.picked.stage) bad.push(`the legend shows ${g.picked.legend} picked, the stage ${g.picked.stage}`);
  return bad;
}

/* a phone's legend under pins with leaders: every name there, whole and on screen */
function judgeLegendRows(g, n) {
  const bad = [];
  if (g.legend.rows.length !== n) bad.push(`legend names ${g.legend.rows.length} of ${n} parts`);
  g.legend.rows.forEach((r) => r.clipped && bad.push(`legend row "${r.text}" is clipped`));
  return bad;
}

function judgeLegend(g, n) {
  const bad = [];
  const { legend, stage } = g;
  if (legend.rows.length !== n) bad.push(`legend names ${legend.rows.length} of ${n} parts`);
  legend.rows.forEach((r) => r.clipped && bad.push(`legend row "${r.text}" is clipped`));
  if (legend.pins.length !== n) bad.push(`${legend.pins.length} of ${n} pins drawn`);
  legend.pins.forEach((p, i) => {
    if (p.l < stage.l - 0.5 || p.r > stage.r + 0.5 || p.t < stage.t - 0.5 || p.b > stage.b + 0.5) bad.push(`pin ${i + 1} is outside the stage`);
    legend.pins.slice(i + 1).forEach((q, j) => p.l < q.r && q.l < p.r && p.t < q.b && q.t < p.b && bad.push(`pins ${i + 1} and ${i + j + 2} overlap`));
  });
  return bad;
}

/* --sweep (1 Dec 2026, her "I want this to work in all viewports"): one part (Button unless --part names another) from 320
   to 1920 in steps of about 100, with 375, 430, 775, 800 and 900, picking each row of the right panel (or its phone sheet)
   and each label on the stage in turn; every pick is judged by the rules above plus judgeCover. Prints widths by picks. */
if (process.argv.includes('--sweep')) {
  const SWEEP = arg('widths', null)?.split(',').map(Number) ?? [320, 375, 430, 500, 600, 700, 775, 800, 900, 1000, 1100, 1200, 1300, 1440, 1920];
  const ROWS = 'ul[aria-label^="Accessibility: pick"] > li button, ul[aria-label^="Anatomy: pick"] > li button';
  const part = parts.find((p) => p.name === (ONLY ?? 'Button'));
  const specs = part.parts.map(({ key, n, title, kind, target, zone }) => ({ key, n, title, kind, target, zone }));
  const rows = [];
  // a sweep page picks a dozen things one after another: its own budget
  const sweepGuard = createGuard({ chromium, name: 'stage-leader-check --sweep', pageBudgetMs: 5 * 60000, runBudgetMs: 60 * 60000 });
  for (const width of SWEEP) {
    const unit = await sweepGuard.page(`${part.name} ${width} sweep`, { context: { viewport: { width, height: 900 }, colorScheme: 'light' } }, async (page) => {
      await page.goto(`${APP}/#/components/${part.id ?? part.name.toLowerCase()}`, { waitUntil: 'load', timeout: 30000 });
      await page.waitForSelector('[data-stage-chip], [data-stage-pin]', { timeout: 20000 }).catch(() => {});
      await page.waitForTimeout(1800);
      // the picks: the panel's Accessibility and Anatomy rows (Anatomy opened first) and the stage's labels; never a row
      // that opens a plan or a fix
      await page.evaluate(() => [...document.querySelectorAll('summary, button')].find((e) => /^Anatomy/.test(e.textContent.trim()) && e.getAttribute('aria-expanded') === 'false')?.click());
      await page.waitForTimeout(600);
      const panelRows = await page.evaluate((sel) => [...document.querySelectorAll(sel)].map((b, i) => `${b.closest('ul').getAttribute('aria-label').split(':')[0]} · ${b.querySelector('[class*="label"]')?.textContent.trim() ?? i}`), ROWS);
      const picks = [...panelRows.map((t, i) => ({ kind: 'row', t, i })), ...part.parts.map((x) => ({ kind: 'chip', key: x.key, t: `Stage · ${x.title}` }))];
      const out = [];
      for (const pk of picks) {
        const ok = await page.evaluate(({ kind, t, key, i, sel }) => {
          const b = kind === 'row' ? document.querySelectorAll(sel)[i] : document.querySelector(`[data-stage-chip="${key}"] button, [data-stage-pin="${key}"] button`) ?? [...document.querySelectorAll('[data-stage-legend] li button, [data-stage-legend] li [role="button"]')].find((e) => e.textContent.trim().replace(/^\d+/, '') === t.replace(/^Stage · /, ''));
          if (!b) return false;
          b.click();
          return true;
        }, { ...pk, sel: ROWS });
        if (!ok) { out.push({ pick: pk.t, bad: ['nothing to pick'] }); continue; }
        await page.waitForTimeout(1200);
        await page.waitForFunction(() => document.getAnimations().length === 0, null, { timeout: 5000 }).catch(() => {});
        const g = await page.evaluate(measure, specs);
        if (!g) { out.push({ pick: pk.t, bad: [] }); continue; } // an accessibility view (Target, Reader) has no anatomy stage
        const labels = g.chips.length === part.parts.length;
        const bad = [...judgeTag(g), ...judgeCover(g), ...(labels ? [...judge(g), ...judgeDots(g)] : [])];
        out.push({ pick: pk.t, bad: [...new Set(bad)] });
        process.stderr.write(`  ${width} ${pk.t}: ${bad.length ? `FAIL ${bad.slice(0, 2).join('; ')}` : 'ok'}\n`);
      }
      return out;
    });
    rows.push({ width, picks: unit.ok ? unit.value : [{ pick: 'all', bad: [String(unit.error)] }] });
  }
  await sweepGuard.close();
  const names = [...new Set(rows.flatMap((r) => r.picks.map((p) => p.pick)))];
  console.log(`width  ${names.map((n) => n.slice(0, 12).padEnd(12)).join(' ')}`);
  for (const r of rows) console.log(`${String(r.width).padEnd(6)} ${names.map((n) => { const p = r.picks.find((x) => x.pick === n); return (!p ? '-' : p.bad.length ? 'FAIL' : 'ok').padEnd(12); }).join(' ')}`);
  for (const r of rows) for (const p of r.picks) if (p.bad.length) console.log(`FAIL ${r.width} ${p.pick}: ${p.bad.join('; ')}`);
  const cells = rows.flatMap((r) => r.picks);
  const failed = cells.filter((p) => p.bad.length).length;
  console.log(`stage-leader-check --sweep: ${cells.length - failed} of ${cells.length} width-picks clean, ${rows.length} widths`);
  process.exit(failed ? 1 : 0);
}
const guard = createGuard({ chromium, name: 'stage-leader-check', pageBudgetMs: 90000, runBudgetMs: 30 * 60000 });
const results = [];
for (const motion of ['normal', 'reduced']) {
for (const part of parts) {
  for (const width of motion === 'reduced' ? [1440] : WIDTHS) {
    const shownWidth = motion === 'reduced' ? `${width} reduced` : width;
    const unit = await guard.page(`${part.name} ${shownWidth}`, { context: { viewport: { width, height: 1000 }, colorScheme: 'light', reducedMotion: motion === 'reduced' ? 'reduce' : 'no-preference' } }, async (page) => {
      await page.goto(`${APP}/#/components/${part.id ?? part.name.toLowerCase()}?tab=inspect`, { waitUntil: 'load', timeout: 30000 }); // the anatomy stage, by an old ?tab= link (it redirects to the Accessibility section, the panel every part opens with since 26 Nov)
      await page.waitForSelector('[data-stage-chip]', { timeout: 20000 }).catch(() => {});
      await page.waitForTimeout(1800); // the part settles into the largest size its labels fit
      // a leader that draws in (BELLA Leader draw map 900ms, pick 250ms) is measured once it has finished
      await page.waitForFunction(() => document.getAnimations().length === 0, null, { timeout: 5000 }).catch(() => {});
      const specs = part.parts.map(({ key, n, title, kind, target, zone }) => ({ key, n, title, kind, target, zone }));
      const look = async (when) => {
        const g = await page.evaluate(measure, specs);
        const labels = g && g.chips.length === part.parts.length;
        const bad = !g ? ['no stage'] : [...judgeTag(g), ...(labels ? [...judge(g), ...judgeDots(g), ...(g.legend ? judgeLegendRows(g, part.parts.length) : [])] : g.legend && !g.chips.length && !g.leaders.length ? [...judgeLegend(g, part.parts.length), ...judgeDots(g)] : [`${g.chips.length} of ${part.parts.length} labels drawn`])];
        return { mode: !g ? 'none' : labels ? (g.legend ? 'pins' : 'labels') : 'legend', tag: g?.tags.length ?? 0, bad: bad.map((b) => `${when}: ${b}`), leaders: g?.leaders.length ?? 0 };
      };
      const first = await look('as opened');
      const suffix = `${width}${motion === 'reduced' ? '-reduced' : ''}`;
      await page.locator('[data-bella-component="stage"]').first().screenshot({ path: join(OUT, `${part.name}-${suffix}.png`), timeout: 15000 }).catch(() => {});
      // pick a piece (its ring, else its first), so its outline and tag show, and measure again
      const pick = part.parts.find((x) => x.kind === 'ring') ?? part.parts[0];
      let picked = { mode: 'none', tag: 0, bad: [], leaders: 0 };
      const target = page.locator(`[data-stage-chip="${pick.key}"] button, [data-stage-pin="${pick.key}"] button`).first();
      if (await target.count()) {
        // a click as the keyboard's Enter would give it: a pin can sit under the live part's own hit area (Input's field)
        await target.evaluate((b) => b.click());
        await page.waitForTimeout(1800);
        await page.waitForFunction(() => document.getAnimations().length === 0, null, { timeout: 5000 }).catch(() => {});
        picked = await look(`${pick.title} picked`);
        if (!picked.tag) picked.bad.push(`${pick.title} picked: no tag shown`);
        await page.locator('[data-bella-component="stage"]').first().screenshot({ path: join(OUT, `${part.name}-${suffix}-picked.png`), timeout: 15000 }).catch(() => {});
      } else picked.bad.push(`${pick.title}: no pin or label to pick`);
      const bad = [...first.bad, ...picked.bad];
      return { part: part.name, width: shownWidth, mode: `${first.mode}, ${picked.mode} with tag`, pins: part.parts.length, leaders: first.leaders, ok: !bad.length, bad };
    });
    results.push(unit.ok ? unit.value : { part: part.name, width: shownWidth, mode: 'none', pins: part.parts.length, leaders: 0, ok: false, bad: [`${unit.error}: this part was not measured`] });
  }
}
}
await guard.close();
writeFileSync(join(OUT, 'results.json'), JSON.stringify(results, null, 1));
for (const r of results) console.log(`${r.ok ? 'ok  ' : 'FAIL'} ${r.part.padEnd(10)} ${String(r.width).padStart(4)}  ${r.pins} pins · ${r.mode}${r.ok ? '' : `: ${[...new Set(r.bad)].join('; ')}`}`);
const failed = results.filter((r) => !r.ok).length;
// the record the guard reads: only a full run counts (every part, every width)
writeFileSync(RECORD, JSON.stringify({ at: new Date().toISOString(), hash: leaderInputsHash(), full: !ONLY, ok: !failed, clean: results.length - failed, total: results.length }, null, 1));
console.log(`stage-leader-check: ${results.length - failed} of ${results.length} part-widths clean · ${OUT}`);
process.exit(guard.finish(failed));
