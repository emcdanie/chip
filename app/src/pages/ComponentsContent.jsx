// Components · the studio (layout B, picked 22 Nov 2026; the right panel, her yes 26 Nov, mock
// 2026-11-25-components-right-panel). The component sits big in the middle with the zoom tools beside it, the list in
// the side menu, and its facts in a fixed right panel like Figma's: one outlined line per section (Properties,
// Accessibility, Anatomy and tokens, Quality, Checks, Use it for, Do and don't, Hand off, Contract, Changes, Decisions),
// several open at once; picking a row shows that piece on the part, and Pop out opens the section over the stage in the
// drawer template. On a phone the panel is a half-height bottom sheet over the stage. Its states run in a strip below. Every row is a BELLA ListRow that opens what it
// names; every number is read from CHIP's data (/data/bella.json, /gaps, /drift, /checks, /figma-lint,
// /bella-spec, /bella-history, /contrast-pairs, /stories), and what nothing measures says so.
//
// Holes, left on purpose until BELLA has the part (never drawn here):
// - the outline round a picked piece (the mock's blue box): the Stage has no selection outline, and AnatomyHighlight can
//   only be placed with a style the guard forbids, so the picked piece is the selected marker, its chip with the value.
// - the progress rings on the Checks tab and on Sending: BELLA has no circle loader / progress ring.
// - the floating Terminal window: BELLA has no floating window (shell work, not this page).
import { Fragment, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Card from '@bella/components/Card/Card';
import SectionHead from '@bella/components/SectionHead/SectionHead';
import StatusDot from '@bella/components/StatusDot/StatusDot';
import TextStack from '@bella/components/TextStack/TextStack';
import Pin from '@bella/components/Pin/Pin';
import PinLabel from '@bella/components/PinLabel/PinLabel';
import Select from '@bella/components/Select/Select';
import SegmentedControl from '@bella/components/SegmentedControl/SegmentedControl';
import Heading from '@bella/components/Heading/Heading';
import Button from '@bella/components/Button/Button';
import Tooltip from '@bella/components/Tooltip/Tooltip';
import Input from '@bella/components/Input/Input';
import Stage from '@bella/components/Stage/Stage';
import Stat from '@bella/components/Stat/Stat';
import Progress from '@bella/components/Progress/Progress';
import ListRow, { ListRowGroup } from '@bella/components/ListRow/ListRow';
import IconWell from '@bella/components/IconWell/IconWell';
import Step, { StepDay } from '@bella/components/Step/Step';
import VariantTile from '@bella/components/VariantTile/VariantTile';
import FilterChip from '@bella/components/FilterChip/FilterChip';
import SearchField from '@bella/components/SearchField/SearchField';
import NoResults from '../templates/NoResults.jsx';
import ResultsBar from '../templates/ResultsBar.jsx';
import Disclosure from '@bella/components/Disclosure/Disclosure';
import ToolColumn from '@bella/components/ToolColumn/ToolColumn';
import CodeBlock from '@bella/components/CodeBlock/CodeBlock';
import Drawer from '@bella/components/Drawer/Drawer';
import TreeItem from '@bella/components/TreeItem/TreeItem';
import Marker from '@bella/components/Marker/Marker';
import EmptyState from '@bella/components/EmptyState/EmptyState';
import Toast from '@bella/components/Toast/Toast';
import Flow from '../templates/Flow.jsx';
import useNarrow from '../templates/useNarrow.js';
import Toasts from '../templates/Toasts.jsx';
import useAsk, { AskAnswer } from '../templates/useAsk.jsx';
import { keyPhrases } from '../templates/keyPhrase.js';
import { handOff } from './healthModel.js';
import { planRun } from '../templates/RunPlan.jsx';
import { SPECIMENS, PLAY } from '../specimens.jsx';
import { forceAttr, installForcedStates } from '../forcedStates.js';
import { ContractCard, StoryDrawer, StorySample } from './DocReader.jsx';
import AllFixes from './AllFixes.jsx';
import A11yStage, { controlOf, onStoryDrawn, storyPart, touchOf } from './A11yViews.jsx';
import QualityPanel, { soft, useQuality } from './QualityPanel.jsx';
import FigmaSetup, { useFigma } from '../templates/FigmaSetup.jsx';
import { day, usePartDetail, useStudio, studioChecks, studioFixes, studioDocs, studioProps } from './componentsModel.js';
import { defaultTarget, FIGMA_RULES } from './driftPlan.js';
import { markOf } from '../templates/marks.js';
import Loading from '../templates/Loading.jsx';
import { DEFAULT_SECTION, fixFromHash, partHash, sectionFromHash } from '../templates/routes.js';

// the word each state tone carries (her review, 24 Nov: one status mark, the dot and its word)
const STATE_WORD = { success: 'Healthy', attention: 'Needs work', danger: 'Failing', info: 'Note', neutral: 'Not measured' };

const noop = () => {};
// the page is on System > Components (or an old Components address on its way there), so the tab lives in the address
const onComponents = () => /^#\/?(system\/)?components\b/.test(window.location.hash);
export const FILTERS = ['all', 'needs', 'ready'];
// The right panel's sections, in the approved mock's order (26 Nov, her yes): what it is set to, can it be used, its
// pieces, is it right, the checks, how to use it, how to hand it off, then what changed and why. The ids are the address's
// words (#/system/components/Button/quality, routes.js PART_SECTIONS); the six old tabs open the section that holds them.
const SECTIONS = [
  { id: 'properties', title: 'Properties' },
  { id: 'accessibility', title: 'Accessibility' },
  { id: 'anatomy', title: 'Anatomy and tokens' },
  { id: 'quality', title: 'Quality' },
  { id: 'checks', title: 'Checks' },
  { id: 'use-it-for', title: 'Use it for' },
  { id: 'do-and-dont', title: "Do and don't" },
  { id: 'hand-off', title: 'Hand off' },
  { id: 'contract', title: 'Contract' },
  { id: 'changes', title: 'Changes' },
  { id: 'decisions', title: 'Decisions' },
];
const POPS = new Set(['properties', 'accessibility', 'anatomy', 'quality', 'checks', 'do-and-dont', 'hand-off', 'contract', 'changes']);
const FACT_WORD = { ok: 'Passes', gap: 'Needs you', fail: 'Fails', none: 'Not measured' };
const FACT_TONE = { ok: 'success', gap: 'attention', fail: 'danger', none: 'neutral' };
/* The stage's sample label: Figma 690:492657's own ("Send"). */
const SAMPLE_LABEL = { Button: 'Send' };
/* The sample's own props, as the approved mock draws it: Button with its send icon, leading (Button icon + leadingIcon). */
const SAMPLE_PROPS = { Button: { icon: 'SendDiagonal', leadingIcon: true } };
/* Words read in Lexend, numbers in Geist Mono (mono for numbers only): a row's value goes in the matching slot. */
const val = (v) => (v == null || v === '' ? {} : /^[\d.,:×\s·%+-]+(ms|px)?$/.test(String(v)) || typeof v === 'number' ? { value: v } : { valueLabel: v });
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const ratio = (r) => `${Number(r).toFixed(2)}:1`;
/* The keyword marker (CHIP rules, 22 Nov): the few words that say what changed, by the tested rule. */
function Keyed({ text, names }) {
  const t = String(text ?? '');
  const marks = keyPhrases(t, { names });
  if (!marks.length) return t;
  const out = [];
  let from = 0;
  marks.forEach((m, i) => {
    out.push(t.slice(from, m.at), <Marker key={i}>{m.text}</Marker>);
    from = m.at + m.text.length;
  });
  out.push(t.slice(from));
  return <>{out}</>;
}

/* The live part, as the code renders it: the Playground's props when the part
   has them (variant and label follow the controls), else its specimen. */
function LivePart({ part, variant, label, state, bare = false }) {
  const play = PLAY[part.name];
  if (play) {
    const { C, children, props } = play;
    return (
      <C {...props} {...(SAMPLE_PROPS[part.name] ?? {})} {...(variant ? { variant } : {})} disabled={state === 'disabled' || undefined}>
        {label || children}
      </C>
    );
  }
  const Specimen = SPECIMENS[part.name];
  return Specimen ? <Specimen /> : <StorySample name={part.name} bare={bare} />; // no hand specimen: its first story, drawn from BELLA's Storybook
}

/* a part drawn from its story: the frame's own elements are out of reach, so pins and measures say so */
const isSampled = (name) => !PLAY[name] && !SPECIMENS[name];

/* One state, worn by the live part: BELLA's own :hover / :focus-visible /
   :active rules copied onto attributes (forcedStates.js), so no value is
   written here. */
/* BELLA's own :hover / :focus-visible / :active rules worn by the live part
   (forcedStates.js copies them onto attributes), so no value is written here. */
function useForcedState(id, state) {
  useLayoutEffect(() => {
    const el = document.getElementById(id)?.querySelector('[data-bella-component]');
    if (!el) return;
    for (const a of ['data-force-hover', 'data-force-focus', 'data-force-active']) el.removeAttribute(a);
    const f = forceAttr(state === 'active' || state === 'pressed' ? 'active' : state === 'hover' || state === 'focus' ? state : null);
    if (f) el.setAttribute(f[0], f[1]);
  });
}

/* One state in a VariantTile (BELLA fc64c23, Figma VariantTile): the live part
   wearing it; a click shows that state on the stage. */
function StateThumb({ part, variant, label, state, selected, onPick }) {
  const id = useId();
  useForcedState(id, state.id);
  return (
    <VariantTile label={state.label} selected={selected} onClick={onPick}>
      <Flow id={id} align="center" inert="" aria-hidden="true">
        <LivePart part={part} variant={variant} label={label} state={state.id} />
      </Flow>
    </VariantTile>
  );
}

/* The anatomy pins and their labels, spread around the part on the whole stage (Elleta, 23 Nov: "the leaders are
   crossing and a mess.. we have the full bg to use"). Each pin sits on the part's top or bottom edge by what it
   is (fill, text and edge above; box, ring and shadow below). Its label sits above or below the part, on the
   left of its pin or the right of it, at a row of its own; BELLA's Leader runs level from the label to the pin's
   column, then straight to the pin. For each side of the part the layout tries the pins' orders, spreads,
   run lengths, which side of its pin each label takes and which row each gets, and keeps the arrangement where
   no label leaves the stage, no two labels overlap and no line meets another line or a label. The part then
   takes the size where that works. scripts/stage-leader-check.mjs measures the result on every part with an
   anatomy at 320, 768, 1024 and 1440. */
const BELOW = new Set(['box', 'ring', 'shadow', 'state', 'edge']);
const LEVEL = 48; // one label's row: its height and the space to the next
const LABEL_H = 40;
const PIN = 44; // a numbered pin's box: two pins never overlap
// Pins only, for a stage too narrow to hold every label uncut: numbered pins on the part's top and bottom edges,
// spread evenly, with the names in a legend under the stage (same numbers and names as at wide widths)
/* Where a pin's dot sits: on the piece its label names, measured from that piece's own box (Elleta, 23 Nov: every dot
   sat on the fill's top or bottom edge, not on "Send" or the outer ring). pc is the piece's box against the stage
   centre, at the size drawn. The shadow and the focus ring are drawn outside the box, so their dot is below it; every
   other piece takes a dot inside its own box, near the edge the pin comes from. lo..hi is the dot's room along x. */
const FIXED_BELOW = new Set(['shadow', 'ring']);
function anchorOf(x, pc, k, side, edgeY) { // k: the drawn scale, since a zone's size is in unscaled CSS px
  if (!pc) return { lo: -1e9, hi: 1e9, y: edgeY };
  const l = pc.cx - pc.w / 2;
  const rt = pc.cx + pc.w / 2;
  const t = pc.cy - pc.h / 2;
  const b = pc.cy + pc.h / 2;
  const z = x.zone ?? {};
  const room = (m) => { const q = Math.min(m, pc.w / 4); return { lo: l + q, hi: rt - q }; };
  // ylo..yhi: the dot's room along y, inside the piece's own box (the shadow's and the ring's band below the part)
  if (x.kind === 'shadow') return { ...room(2), y: b + ((z.size ?? 8) * k) * 0.7, ylo: b + 1, yhi: b + (z.size ?? 8) * k - 1 };
  if (x.kind === 'ring') return { ...room(0), y: b + (Math.abs(z.inset ?? 4) * k) * 0.85, ylo: b + 1, yhi: b + Math.abs(z.inset ?? 4) * k - 1 }; // on the ring's outer edge
  const up = side === 'top';
  const own = { ylo: t + 1, yhi: b - 1 };
  if (x.kind === 'content') return { ...room(2), ...own, y: up ? t + pc.h * 0.3 : b - pc.h * 0.3 };
  if (x.kind === 'fill') {
    const ins = Math.min((z.inset ?? 6) * k, pc.h / 2);
    return { ...room(ins), ...own, y: up ? t + ins : b - ins };
  }
  return { ...room(2), ...own, y: up ? t + 1 : b - 1 }; // box, edge, state, part: on the piece's own edge
}
// Legend mode: no two numbered pins touch. Each pin keeps to its own piece's box; one that would sit on another
// moves to the nearest free spot inside that box.
function settlePins(items, gap = PIN) {
  const placed = [];
  return items.map(({ an, px, py }) => {
    const clear = (x, y) => Math.min(Infinity, ...placed.map((q) => Math.max(Math.abs(q.x - x), Math.abs(q.y - y))));
    let best = { x: px, y: py, c: clear(px, py) };
    if (best.c < gap) {
      // inside its piece first; when the pieces are too small to hold the pins apart, up to half a pin past its edge
      const lo = an.lo - PIN / 2;
      const hi = Math.max(an.lo, an.hi) + PIN / 2;
      const ylo = (an.ylo ?? py) - PIN / 2;
      const yhi = Math.max(ylo, (an.yhi ?? py) + PIN / 2);
      let pick = null;
      for (let i = 0; i <= 24; i += 1)
        for (let j = 0; j <= 4; j += 1) {
          const x = lo + ((hi - lo) * i) / 24;
          const y = ylo + ((yhi - ylo) * j) / 4;
          const c = clear(x, y);
          const d = Math.hypot(x - px, y - py) + (x < an.lo || x > an.hi || y < (an.ylo ?? py) || y > (an.yhi ?? py) ? 1000 : 0); // prefer inside
          if (c >= gap ? !pick || pick.c < gap || d < pick.d : !pick || (pick.c < gap && c > pick.c)) pick = { x, y, c, d };
        }
      if (pick) best = pick;
    }
    placed.push({ x: best.x, y: best.y });
    return best;
  });
}
const clearance = (pts) => Math.min(Infinity, ...pts.flatMap((p, i) => pts.slice(i + 1).map((q) => Math.max(Math.abs(p.x - q.x), Math.abs(q.y - p.y)))));
const scalePieces = (pieces, k) => (pieces ? Object.fromEntries(Object.entries(pieces).map(([key, q]) => [key, { cx: q.cx * k, cy: q.cy * k, w: q.w * k, h: q.h * k }])) : null);
// move a pin to the other side only if its piece can sit there (the shadow and the ring are drawn below the part)
const movable = (item) => !FIXED_BELOW.has(item.x.kind);
function balance(top, bottom, most) {
  while (top.length > bottom.length + 2 || top.length > most) {
    const i = top.map(movable).lastIndexOf(true);
    if (i < 0) break;
    bottom.unshift(...top.splice(i, 1));
  }
  while (bottom.length > top.length + 2 || bottom.length > most) {
    const i = bottom.findIndex(movable);
    if (i < 0) break;
    top.push(...bottom.splice(i, 1));
  }
}
function pinsOnly(anatomy, box, scale, picked, pieces) {
  const top = [];
  const bottom = [];
  anatomy.forEach((x, i) => (BELOW.has(x.kind) ? bottom : top).push({ x, i }));
  balance(top, bottom, Infinity);
  const wanted = [];
  let tight = Infinity; // the least room between two pins on one edge
  for (const [zone, pins] of [['top', top], ['bottom', bottom]]) {
    const m = pins.length;
    const spread = 0.8 * box.w;
    const step = m > 1 ? spread / (m - 1) : Infinity;
    tight = Math.min(tight, step);
    const edge = zone === 'top' ? box.cy - box.h / 2 : box.cy + box.h / 2;
    const want = pins.map(({ x }, j) => {
      const an = anchorOf(x, pieces?.[x.key], scale, zone, edge);
      return { an, px: Math.min(an.hi, Math.max(an.lo, box.cx + (m > 1 ? -spread / 2 + j * step : 0))), py: an.y };
    });
    pins.forEach(({ x, i }, j) => wanted.push({ ...want[j], x, i }));
  }
  const at = settlePins(wanted);
  const out = wanted.map(({ x, i }, j) => ({ id: x.key, x: Math.round(at[j].x / scale), y: Math.round(at[j].y / scale), label: x.n ?? i + 1, selected: x.key === picked }));
  return { markers: out.sort((p, q) => p.label - q.label), tight, clear: clearance(at) };
}
const perms = (n) => (n <= 1 ? [[0]] : perms(n - 1).flatMap((p) => Array.from({ length: n }, (_, i) => [...p.slice(0, i), n - 1, ...p.slice(i)])));
const PERMS = [0, 1, 2, 3, 4].map((n) => (n ? perms(n) : [[]]));
// a phone's pins are small, so two can share a row when they stand apart: every pin on one of the first two rows, then
// one row each (her pick A: one row above the part, two below)
const twoRows = (n) => Array.from({ length: 1 << n }, (_, m) => Array.from({ length: n }, (_, j) => (m >> j) & 1));
const PIN_LEVELS = [0, 1, 2, 3, 4].map((n) => (n ? [...twoRows(n), ...perms(n)] : [[]]));
// do two axis-aligned boxes (or a segment, as a thin box) touch, with a little air
const touch = (a, b, air = 2) => a.x0 - air < b.x1 && b.x0 - air < a.x1 && a.y0 - air < b.y1 && b.y0 - air < a.y1;
// topKeys: the pins that sit above the part; missing = by what each is, kept within two of even and four a side
// avoid: boxes no label and no line may touch (the picked piece's outline tag, Stage outline: 1 Dec, a leader ran through it)
// sides: pins labelled beside the part instead, level with their dot (key -> 'left' | 'right'; the approved mock's Label);
// reach: how far the drawn part reaches past its box on each side (the focus ring); pinOnly: each label is the numbered
// pin alone (a phone, her pick A: the names in a legend under the stage)
function anatomyMarkers(anatomy, box, scale, picked, widths, topKeys, pieces, avoid = [], sides = null, reach = 0, pinOnly = false) {
  const H = pinOnly ? PIN : LABEL_H;
  const top = [];
  const bottom = [];
  const beside = [];
  anatomy.forEach((x, i) => (sides?.has(x.key) ? beside : (topKeys ? topKeys.has(x.key) && movable({ x }) : !BELOW.has(x.kind)) ? top : bottom).push({ x, i }));
  if (!topKeys) balance(top, bottom, 4);
  const half = box.sw / 2 - 6; // a label keeps 6 clear of the stage's edge
  const out = [];
  let over = 0;
  const wOf = (pin) => (pinOnly ? PIN : widths[pin.x.key] ?? 150);
  // the labels beside the part first: level with their dot, 16 past the part's side (and its ring), a straight leader in
  const blockR = [...avoid];
  const blockL = [];
  const dots = [];
  for (const { x, i } of beside) {
    const right = sides.get(x.key) === 'right';
    const pc = pieces?.[x.key];
    const an = anchorOf(x, pc, scale, 'top', box.cy - box.h / 2);
    const cy = pc ? pc.cy : box.cy;
    const py = Math.round(Math.min(an.yhi ?? cy, Math.max(an.ylo ?? cy, cy)));
    const px = Math.round(right ? an.hi : an.lo);
    const edgeX = right ? box.cx + box.w / 2 + reach + 16 : box.cx - box.w / 2 - reach - 16;
    const x0 = right ? edgeX : edgeX - wOf({ x });
    const rect = { x0, x1: x0 + wOf({ x }), y0: py - H / 2, y1: py + H / 2 };
    const line = { x0: Math.min(px, edgeX), x1: Math.max(px, edgeX), y0: py, y1: py };
    over += Math.max(0, -half - rect.x0) + Math.max(0, rect.x1 - half);
    over += (blockR.filter((r) => touch(r, rect)).length + blockR.filter((r) => touch(line, r, 1)).length + blockL.filter((l) => touch(l, line, 2) || touch(l, rect, 1)).length) * 1000;
    blockR.push(rect);
    blockL.push(line);
    dots.push([px, py]);
    out.push({ id: x.key, x: Math.round(px / scale), y: Math.round(py / scale), label: x.n ?? i + 1, part: x.title, chipX: edgeX, chipY: py, selected: x.key === picked, pinOnly });
  }
  for (const [zone, pins] of [['top', top], ['bottom', bottom]]) {
    const m = pins.length;
    if (!m) continue;
    if (m > 4) {
      over += 1e6; // more pins on one side than the search lays out
      continue;
    }
    const dir = zone === 'top' ? -1 : 1;
    const edge = zone === 'top' ? box.cy - box.h / 2 : box.cy + box.h / 2;
    // with a tag on the picked piece's top edge, the labels above start one row higher, leaving its row to the tag
    const lift = avoid.some((r) => (zone === 'top' ? r.y1 <= edge + 1 : r.y0 >= edge - 1)) ? 1 : 0;
    const spreads = [Math.max(0.5 * box.w, Math.min(0.8 * box.w, 60)), 0.8 * box.w];
    const orders = [pins, [...pins].sort((p, q) => wOf(p) - wOf(q)), [...pins].sort((p, q) => wOf(q) - wOf(p))];
    let best = null;
    orders.forEach((order, oi) => spreads.forEach((spread, si) => {
      const gapX = m > 1 ? spread / (m - 1) : 0;
      const anchors = order.map((pin) => anchorOf(pin.x, pieces?.[pin.x.key], scale, zone, edge));
      // each dot keeps to its own piece's width
      const px = order.map((_, j) => Math.round(Math.min(anchors[j].hi, Math.max(anchors[j].lo, box.cx + (m > 1 ? -spread / 2 + j * gapX : 0)))));
      const py = anchors.map((an) => an.y);
      for (const g of [14, 8, 4]) {
        for (let mask = 0; mask < 1 << m; mask += 1) {
          // chips: left of the pin when its bit is set
          const chipsX = order.map((pin, j) => (mask >> j) & 1 ? [px[j] - g - wOf(pin), px[j] - g] : [px[j] + g, px[j] + g + wOf(pin)]);
          const cut = chipsX.reduce((t, [x0, x1]) => t + Math.max(0, -half - x0) + Math.max(0, x1 - half), 0);
          for (const lv of (pinOnly ? PIN_LEVELS : PERMS)[m]) {
            const y = lv.map((k) => edge + dir * (28 + LEVEL * (k + lift)));
            const rects = chipsX.map(([x0, x1], j) => ({ x0, x1, y0: y[j] - H / 2, y1: y[j] + H / 2 }));
            // each leader: level run from its label to the pin's column, then straight to the pin
            const lines = order.map((_, j) => {
              const edgeX = (mask >> j) & 1 ? chipsX[j][1] : chipsX[j][0];
              return [{ x0: Math.min(edgeX, px[j]), x1: Math.max(edgeX, px[j]), y0: y[j], y1: y[j] }, { x0: px[j], x1: px[j], y0: Math.min(y[j], py[j]), y1: Math.max(y[j], py[j]) }];
            });
            // the tag and the labels beside the part: no label on them, no line through them, no line across theirs
            let bad = 0;
            for (let j = 0; j < m && bad < 3; j += 1) {
              bad += blockR.filter((r) => touch(rects[j], r) || lines[j].some((seg) => touch(seg, r, 1))).length;
              bad += blockL.filter((l) => touch(l, rects[j], 1) || lines[j].some((seg) => touch(seg, l, 2))).length;
              bad += dots.filter(([dx, dy]) => Math.abs(px[j] - dx) < 12 && Math.abs(py[j] - dy) < 12).length;
            }
            for (let i = 0; i < m && bad < 3; i += 1)
              for (let j = 0; j < m; j += 1) {
                if (i === j) continue;
                if (j > i && touch(rects[i], rects[j])) bad += 1; // two labels overlap
                if (lines[i].some((seg) => touch(seg, rects[j], 1))) bad += 1; // a line through another label
                if (j > i && lines[i].some((a) => lines[j].some((b) => touch(a, b, 2)))) bad += 1; // two lines meet
                if (j > i && Math.abs(px[i] - px[j]) < 12 && Math.abs(py[i] - py[j]) < 12) bad += 1; // two dots on top of each other
              }
            // a phone keeps its stage short: the fewest rows first
            const score = [cut + bad * 1000, pinOnly ? Math.max(...lv) : 0, oi ? 1 : 0, si, -g, mask];
            if (!best || score.some((v, q) => v < best.score[q] && score.slice(0, q).every((w, r) => w === best.score[r]))) best = { g, order, px, py, mask, lv, score, lift };
          }
        }
      }
    }));
    over += best.score[0];
    best.order.forEach(({ x, i }, j) => {
      const left = (best.mask >> j) & 1;
      out.push({ id: x.key, x: Math.round(best.px[j] / scale), y: Math.round(best.py[j] / scale), label: x.n ?? i + 1, part: x.title, chipX: left ? best.px[j] - best.g : best.px[j] + best.g, chipY: Math.round(edge + dir * (28 + LEVEL * (best.lv[j] + best.lift))), selected: x.key === picked, pinOnly });
    });
  }
  return { markers: out.sort((p, q) => p.label - q.label), over };
}
// the ways to put one or two pins beside the part, one a side, for a stage where the tag leaves them no room above or
// below: the pieces drawn inside the part only (the ring and the shadow are drawn under it)
function sideChoices(anatomy) {
  const keys = anatomy.filter((x) => movable({ x })).map((x) => x.key);
  const out = [];
  for (const k of keys) out.push(new Map([[k, 'right']]), new Map([[k, 'left']]));
  for (const a of keys) for (const b of keys) if (a !== b) out.push(new Map([[a, 'left'], [b, 'right']]));
  return out;
}

/* An element's width, kept current. */
function useWidth(id) {
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    const el = document.getElementById(id);
    if (!el) return undefined;
    const ro = new ResizeObserver(() => setW(Math.round(el.getBoundingClientRect().width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, [id]);
  return w;
}

/* The live part's box against the stage's centre, measured after layout and
   again when the stage resizes. */
/* The picked piece's outline on the stage, in the part's own pixels from the centre (Stage outline), with its tag on the
   edge the label layout left it (side: 'top' or 'bottom', chosen with the labels so no label or leader touches it). */
function outlineBox(piece, tag, pad, label, side) {
  return { x: piece.cx / tag, y: piece.cy / tag, width: piece.w / tag + pad * 2, height: piece.h / tag + pad * 2, label, tag: side ?? 'top' };
}

/* How far the focus ring reaches out of its part: BELLA's ring width plus its offset, in the part's own pixels. */
function ringReach() {
  const cs = getComputedStyle(document.documentElement);
  return (parseFloat(cs.getPropertyValue('--focus-ring-width')) || 0) + (parseFloat(cs.getPropertyValue('--focus-ring-offset')) || 0);
}

function useBox(stageWrapId, partId, deps, tag, anatomy = [], shownId = null) {
  const [box, setBox] = useState(null);
  useLayoutEffect(() => {
    const wrap = document.getElementById(stageWrapId);
    // the stage's content box: the child that holds the part (a phone stage also has its tools in a corner)
    const content = [...(wrap?.querySelector('[data-bella-component="stage"]')?.children ?? [])].find((c) => c.querySelector('[data-stage-part]'));
    const measure = () => {
      const live = document.getElementById(partId)?.firstElementChild;
      if (!content || !live) return;
      const c = content.getBoundingClientRect();
      const p = live.getBoundingClientRect();
      // each anatomy piece's own box, from the element its contract names (target), against the same centre
      const root = shownId ? document.getElementById(shownId)?.firstElementChild : null;
      const pieces = {};
      if (root)
        for (const x of anatomy) {
          let el = !x.target || x.target === ':scope' ? root : root.querySelector(x.target) ?? root;
          // a piece moved out of the part's own box (Button's label rolls its copy out of view on focus): the visible box
          // that holds it, its nearest ancestor inside the part
          const rb = root.getBoundingClientRect();
          const within = (b) => b.top >= rb.top - 1 && b.bottom <= rb.bottom + 1 && b.left >= rb.left - 1 && b.right <= rb.right + 1;
          while (el !== root && !within(el.getBoundingClientRect())) el = el.parentElement;
          const q = el.getBoundingClientRect();
          pieces[x.key] = { cx: Math.round(q.left + q.width / 2 - (c.left + c.width / 2)), cy: Math.round(q.top + q.height / 2 - (c.top + c.height / 2)), w: Math.round(q.width), h: Math.round(q.height) };
        }
      const next = { cx: Math.round(p.left + p.width / 2 - (c.left + c.width / 2)), cy: Math.round(p.top + p.height / 2 - (c.top + c.height / 2)), w: Math.round(p.width), h: Math.round(p.height), sw: Math.round(c.width), tag, pieces };
      setBox((was) => (was && Object.keys(next).every((k) => (k === 'pieces' ? JSON.stringify(was[k]) === JSON.stringify(next[k]) : was[k] === next[k])) ? was : next));
    };
    measure();
    // a part draws its inner pieces after first paint (a lazy story, a font): read the pieces again
    const later = [setTimeout(measure, 250), setTimeout(measure, 700)];
    const ro = new ResizeObserver(measure);
    if (content) ro.observe(content);
    const inner = shownId ? document.getElementById(shownId)?.firstElementChild : null;
    if (inner) ro.observe(inner);
    // a part that moves without resizing (Card lifts 2 on focus, when its ring is picked): read it again once it settles
    inner?.addEventListener('transitionend', measure);
    return () => (ro.disconnect(), later.forEach(clearTimeout), inner?.removeEventListener('transitionend', measure));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return box;
}

/* The picked anatomy part: name, pass or finding, its sentence, BELLA's measured
   contrast for its token against the bar, the token, and Fix for a finding. */
function PartCard({ a, touch, value, onFix }) {
  const c = a.contrast;
  // one fact a line: its name and its value on one left edge, 8 apart (Figma's card rows, not list rows)
  const fact = (name, v) => (
    <Flow direction="row" gap={12} justify="between" wrap>
      <TextStack title={name} />
      <TextStack subtitle={v} />
    </Flow>
  );
  return (
    <Card footerAction={a.status === 'finding' ? <Button variant="primary" size="sm" onClick={onFix}>Fix</Button> : undefined}>
      <Flow gap={12}>
        {/* the verdict under the name, so the sentence keeps the card's full width */}
        <Flow gap={8}>
          <TextStack title={a.title} />
          <Flow direction="row">
            <StatusDot tone={a.status === 'finding' ? 'attention' : 'success'} label={a.status === 'finding' ? 'Finding' : 'Passes'} />
          </Flow>
          <TextStack body={a.detail} />
        </Flow>
        {c ? (
          <Flow gap={8}>
            <Stat label="Contrast" value={ratio(c.ratio)} />
            {/* the contrast meter as Figma builds it: Stat plus Progress with its target mark; 21:1 is the most contrast there is */}
            <Progress drawIn label={`Contrast ${ratio(c.ratio)}, target ${c.bar}:1`} showLabel={false} showTarget tone={c.ok ? 'success' : 'attention'} fill={Math.min(100, Math.round((c.ratio / 21) * 100))} target={Math.round((c.bar / 21) * 100)} />
          </Flow>
        ) : null}
        <Flow gap={8}>
          {c ? fact('Target', `${c.bar}:1`) : null}
          {/* the touch target against 44 (20 Nov: Accessibility shows it), measured on the live part, for every part */}
          {touch ? fact('Touch', `${touch.w} × ${touch.h} · ${touch.w >= 44 && touch.h >= 44 ? 'passes' : 'under 44'}`) : null}
          {value ? fact('Value', value) : null}
          {a.token ? (
            <Flow gap={4}>
              <TextStack title="Token" />
              <TextStack subtitle={a.token} />
            </Flow>
          ) : null}
        </Flow>
      </Flow>
    </Card>
  );
}

/* Questions from the part's own data: its first finding or failing check, then its use. */
function questions(part, detail) {
  const failing = part.checks.find((k) => !k.ok);
  const finding = detail.anatomy.find((x) => x.status === 'finding');
  return [
    finding ? `Why is the ${finding.title.toLowerCase()} a finding?` : failing ? `Why does ${failing.title} fail?` : `When do I use ${part.name}?`,
    detail.anatomy.length ? `Which tokens does ${part.name} use?` : `What are ${part.name}'s parts?`,
  ];
}

/* The composer under a thread: one field for the next question. */
function FollowUp({ part, onAsk }) {
  const [q, setQ] = useState('');
  const send = () => q.trim() && (onAsk(q.trim()), setQ(''));
  return <Input label="Ask a follow-up" placeholder={`Ask about ${part.name}`} value={q} onChange={setQ} onSend={send} sendLabel="Ask" />;
}

/* What a check's fix does, in her verbs, and what the check counts. */
const VERB = { story: 'Add a story', docs: 'Add a doc page', contract: 'Match the contract to the code', dsds: 'Add a spec entry', contrast: 'Declare a contrast pair', a11y: 'Add an accessibility record' };
const NOUN = { story: 'a story', docs: 'a doc page', contract: 'a matching contract', dsds: 'a spec entry', contrast: 'a contrast pair', a11y: 'an accessibility record' };
const sentence = (t) => String(t ?? '').split(/(?<=[.!?])\s/)[0];
const shortDay = (t) => (t ? new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : null);

/* A question CHIP can answer from its own check data (the model isn't asked): why a check fails
   for this part, or which parts lack what a check counts (Elleta, 21 Nov: "its supposed to help me"). */
function dataAnswer(q, part, gapsData, n) {
  const gaps = gapsData?.gaps;
  if (!gaps) return null;
  const why = q.match(/^Why does (.+) fail\?$/);
  const which = q.match(/^Which parts lack (.+)\?$/);
  if (why) {
    const check = part.checks.find((k) => k.title === why[1]);
    const g = check && gaps[check.id]?.[part.name];
    if (!g) return null;
    const lacking = Object.keys(gaps[check.id]).length;
    const ran = gapsData.at;
    const stale = ran && Date.now() - new Date(ran).getTime() > 7 * 864e5;
    return {
      verdict: `**${VERB[check.id]}** to ${part.name}. [1]`,
      bullets: [
        `**What's missing:** ${sentence(g.missing)} [1]`,
        `**How many:** ${lacking} of ${n} components lack ${NOUN[check.id]} [2]`,
        g.suggest?.text ? `**Start from:** ${sentence(g.suggest.text)} [3]` : `**The rule:** ${sentence(g.why?.rule)} [3]`,
      ],
      // each source opens in place (her mock's Citation open): what it says first, with its mark,
      // the exact line folded, and where to open it; all from /gaps, nothing written for it
      sources: [
        {
          n: 1,
          title: g.where?.[0] ? `${g.where[0].file} · ${g.where[0].field}` : `${part.name}'s files`,
          when: ran,
          findings: [{ ok: false, text: `**${part.name}** lacks ${NOUN[check.id]}` }],
          exact: g.missing,
        },
        {
          n: 2,
          title: `The ${check.title} check`,
          when: ran,
          stale,
          findings: [
            ...[part.name, ...Object.keys(gaps[check.id]).filter((x) => x !== part.name).slice(0, 1)].map((x) => ({ ok: false, text: `**${x}** lacks ${NOUN[check.id]}` })),
            ...(lacking > 2 ? [{ ok: false, text: `**${lacking - 2} others** lack it too` }] : []),
            { ok: true, text: `**${n - lacking} others** have ${NOUN[check.id]}` },
          ],
          exact: g.why?.rule,
          open: { label: 'Open in Health', href: '#/health' },
        },
        {
          n: 3,
          title: g.suggest?.model ? `${g.suggest.model.name}'s note, the model to follow` : g.why?.source ?? 'BELLA’s rules',
          findings: g.suggest?.model ? [{ ok: true, text: `**${g.suggest.model.name}** has ${NOUN[check.id]}` }] : undefined,
          exact: g.suggest?.text ?? g.why?.rule,
          open: g.suggest?.model ? { label: `Open ${g.suggest.model.name} in Components`, href: `#/components/${encodeURIComponent(g.suggest.model.name)}` } : undefined,
        },
      ],
      path: [
        { title: `Read the ${check.title} check`, detail: ran ? `run ${shortDay(ran)}` : undefined },
        { title: `Found ${part.name} in its list`, detail: `${lacking} ${lacking === 1 ? 'part' : 'parts'} in all` },
        { title: 'Read the rule', detail: g.why?.source },
        { title: 'Asked the model', detail: 'not needed: every line is CHIP’s own data', skipped: true },
      ],
      fix: { id: check.id, title: check.title },
      followUps: [`Which parts lack ${NOUN[check.id]}?`, `What goes in ${NOUN[check.id]}?`],
    };
  }
  if (which) {
    const id = Object.keys(NOUN).find((k) => NOUN[k] === which[1]);
    const names = id ? Object.keys(gaps[id] ?? {}) : null;
    if (!names) return null;
    return {
      verdict: names.length ? `**${names.length} of ${n} parts** lack ${which[1]}. [1]` : `Every part has ${which[1]}. [1]`,
      bullets: names.length ? [`**The parts:** ${names.slice(0, 8).join(', ')}${names.length > 8 ? ` and ${names.length - 8} more` : ''} [1]`] : [],
      sources: [
        {
          n: 1,
          title: `The ${part.checks.find((k) => k.id === id)?.title ?? id} check`,
          when: gapsData.at,
          findings: [...names.slice(0, 2).map((x) => ({ ok: false, text: `**${x}** lacks ${which[1]}` })), { ok: true, text: `**${n - names.length} others** have ${which[1]}` }],
          open: { label: 'Open in Health', href: '#/health' },
        },
      ],
      path: [{ title: 'Read the check’s list', detail: gapsData.at ? `run ${shortDay(gapsData.at)}` : undefined }, { title: 'Asked the model', detail: 'not needed: CHIP’s own data', skipped: true }],
    };
  }
  return null;
}

/* The checks with the touch target in: A11y fails when the live part's target is under 44 (her rule). Figma reads "Keys, labels, 44 targets"; "44 targets" fits the Checks column at 1100 (a list row's value never wraps). */
function checksWithTouch(part, touch) {
  const small = touch && (touch.w < 44 || touch.h < 44);
  return part.checks.map((k) => {
    if (k.id !== 'a11y') return k;
    if (small) return { ...k, ok: false, words: `${touch.w} × ${touch.h} target` };
    return k.ok ? { ...k, words: touch ? '44 targets' : k.words } : k;
  });
}


/* The stage: the live part, big, with its numbered pins and name chips (the approved Anatomy look). It
   measures each anatomy part on the live part in the theme on show and hands the values up, so the
   Tokens rows and the pins say the same thing and follow the variant. */
function StudioStage({ part, detail, variant, label, shown, picked, onPick, onMeasured, onTouch, zoom = null, onScale = noop, outline: given = null, caption, compact = false, tools = null, onZoomBy }) {
  const [lit, setLit] = useState(null);
  const stageId = useId();
  const liveId = useId();
  const shownId = useId();
  // the focus ring is drawn while its leader is picked or pointed at (23 Nov: "Focus ring" pointed at a part with no ring):
  // the part wears BELLA's own focus rule, so the dot on the ring has a ring to sit on
  const ringKey = (detail?.anatomy ?? []).find((x) => x.kind === 'ring')?.key;
  useForcedState(shownId, shown === 'default' && ringKey && (picked === ringKey || lit === ringKey) ? 'focus' : shown);
  useEffect(() => installForcedStates(), []);
  const anatomy = isSampled(part.name) ? [] : detail?.anatomy ?? [];
  const a = anatomy.find((x) => x.key === picked) ?? anatomy[0] ?? null;
  // the part is drawn at the size where every label fits the stage: its own size first, then smaller, then larger
  // (a wide label reaches across the middle to a pin on the far side, so a bigger part can hold it where a
  // small one cannot). The unscaled box is read from the part as drawn, so no size is tried on screen. On a phone the
  // part stays at 1.5 at most, so the stage, its legend and the sheet's first rows share the screen
  const SCALES = compact ? [1.5, 1.25, 1, 0.75, 0.5, 0.35] : PLAY[part.name] ? [2, 1, 0.5, 0.35, 0.25, 1.5] : [1, 0.5, 0.35, 0.25, 1.5, 2];
  const [scale, setScale] = useState(SCALES[0]);
  const [widths, setWidths] = useState({});
  const pinsShown = useRef(false); // the labels drawn are pins alone: their widths are not the names'
  const deadline = useRef(0); // when the label search as a whole stops (0: no limit beyond each size's own)
  // the leaders draw in on a stage's first show (all of them), then only the picked part's, each time another part
  // is picked (BELLA Stage leaderDraw: map, then pick); the first pick a part opens with is not a pick
  const [pickedByYou, setPickedByYou] = useState(false);
  const lastPicked = useRef(null);
  useEffect(() => {
    lastPicked.current = null;
    setPickedByYou(false);
  }, [part.id]);
  useEffect(() => {
    if (picked == null) return;
    if (lastPicked.current != null && picked !== lastPicked.current) setPickedByYou(true);
    lastPicked.current = picked;
  }, [picked]);
  const legendChanges = useRef(0);
  // numbered pins and a legend, when no arrangement of labels fits uncut, and always on a phone (compact: her pick A, 25
  // Nov, the phone mock: the part with numbered pins, the names in a row of chips under the stage)
  // set only when a label stays cut by the stage's edge as drawn; otherwise legend mode follows the layout itself (below), so a
  // passing moment where nothing fits never sticks (1 Dec sweep, 1100: pins stayed on the part after the labels fitted)
  const [cutLegend, setCutLegend] = useState(false);
  // the tool column's zoom: a step she picks holds the part at that size; Fit (null) hands the size back to the labels
  const drawn = zoom != null ? zoom / 100 : scale;
  useEffect(() => onScale(drawn), [drawn, onScale]);
  const box = useBox(stageId, liveId, [part.id, variant, label, drawn, anatomy.length, a?.key], drawn, anatomy, shownId);
  // the picked piece's tag: its short form (name and value) where the whole one would not fit the stage (1 Dec: Card's ran
  // past the stage's edge at 1024)
  // its short form (name and value), or the name alone, where the whole one would run past the stage's right edge from the
  // outline's left edge (1 Dec, fix 5: at 320 it was cut after "border/")
  const fits = (text) => {
    if (!given || !box?.sw) return true;
    const pc = box.pieces?.[given.key];
    const left = pc ? pc.cx - pc.w / 2 - (given.ring ? ringReach() * (box.tag ?? 1) : 0) : -box.sw / 2;
    const w = String(text).length * 10 + 24;
    return left + w <= box.sw / 2 - 8 && w <= box.sw - 48;
  };
  const tagText = !given ? null : [given.label, given.short, given.name].filter(Boolean).find(fits) ?? given.name ?? given.label;
  const outline = given ? { ...given, label: tagText } : given;
  // the outline tag's own width, read once drawn (the layout keeps its labels and leaders off it)
  const [tagW, setTagW] = useState(null);
  // the best arrangement at one size: the usual split of pins above and below, then other splits only if it does not fit;
  // with a picked piece, its tag on the top edge or under the bottom one, and if no line can clear it there, one or two
  // pins labelled beside the part (the approved mock's Label), so no leader crosses the tag (1 Dec: Fill and Label ran
  // through "Focus ring · 4px")
  const named = anatomy;
  // pins: each label the numbered pin alone, standing off the part with its leader, the names in a legend under the stage
  // (a phone always; a wider stage when no arrangement of named labels fits, before pins on the part itself)
  const solveAt = (s, b, pins = compact) => {
    const k = s / b.tag;
    const scaled = { cx: b.cx * k, cy: b.cy * k, w: b.w * k, h: b.h * k, sw: b.sw };
    const pieces = scalePieces(b.pieces, k);
    const keys = anatomy.map((x) => x.key);
    const reach = anatomy.some((x) => x.kind === 'ring') ? ringReach() * s : 0;
    const op = outline ? pieces?.[outline.key] : null;
    const pad = outline?.ring ? ringReach() * s : 0;
    const tw = tagW ?? String(outline?.label ?? '').length * 10 + 24;
    const tagBox = (side) => {
      if (!op) return [];
      const x0 = op.cx - op.w / 2 - pad;
      const y = side === 'top' ? op.cy - op.h / 2 - pad - 34 : op.cy + op.h / 2 + pad;
      return [{ x0, x1: x0 + tw, y0: y, y1: y + 34 }];
    };
    const fixed = new Set(anatomy.filter((x) => !movable({ x })).map((x) => x.key));
    const sized = (set, besideN) => {
      const up = [...set].filter((key) => !fixed.has(key)).length;
      const down = keys.length - besideN - up;
      return up <= 4 && down <= 4 && Math.abs(up - down) <= 2 + besideN;
    };
    // the tag itself inside the stage: a part drawn so big that its picked piece starts past the stage's edge does not fit
    const tagCut = (avoid) => avoid.reduce((t, r) => t + Math.max(0, -(b.sw / 2 - 6) - r.x0) + Math.max(0, r.x1 - (b.sw / 2 - 6)), 0);
    const run = (avoid, sides, set) => {
      const r = anatomyMarkers(named, scaled, s, a?.key, widths, set, pieces, avoid, sides, reach, pins);
      return { ...r, over: r.over + tagCut(avoid) };
    };
    let best = null;
    // a time budget per size, so a part with many pieces never holds the page: past it, the best found so far
    const until = Math.min(performance.now() + (pins ? 200 : 100), deadline.current || Infinity);
    // the first ways are always tried in full (they are few, and what the accepted pictures draw); the long searches of
    // every split stop at the time budget
    const keep = (r, tag, timed = false) => {
      if (!best || r.over < best.over) best = { ...r, tag };
      return !best.over || (timed && performance.now() > until);
    };
    const tags = op ? ['top', 'bottom'] : [null];
    for (const tag of tags) if (keep(run(tagBox(tag), null), tag)) return best;
    // labels beside the part, the usual split for the rest: with a tag on it, or a stage too narrow for every label above
    // and below (tried before the other splits: it is what the accepted pictures draw)
    for (const tag of tags) for (const sides of sideChoices(anatomy)) if (keep(run(tagBox(tag), sides), tag)) return best;
    // the tag's edge left free: every other pin on the far edge (a wide tag covers the whole edge it stands on)
    if (op)
      for (const tag of tags)
        for (const sides of [null, ...sideChoices(anatomy)]) {
          const set = new Set(tag === 'bottom' ? keys.filter((key) => !fixed.has(key) && !sides?.has(key)) : []);
          if (keep(run(tagBox(tag), sides, set), tag)) return best;
        }
    for (const tag of tags)
      for (let m = 0; m < 1 << keys.length; m += 1) {
        const set = new Set(keys.filter((_, i) => (m >> i) & 1));
        if (sized(set, 0) && keep(run(tagBox(tag), null, set), tag, true)) return best;
      }
    for (const tag of tags)
      for (const sides of sideChoices(anatomy)) {
        for (let m = 0; m < 1 << keys.length; m += 1) {
          const set = new Set(keys.filter((key, i) => (m >> i) & 1 && !sides.has(key)));
          if (set.size !== [...keys].filter((key, i) => (m >> i) & 1).length) continue;
          if (sized(set, sides.size) && keep(run(tagBox(tag), sides, set), tag, true)) return best;
        }
      }
    return best;
  };
  const layout = useMemo(() => {
    if (!box?.tag || !anatomy.length) return null;
    let best = null;
    deadline.current = performance.now() + 400; // the whole search, every size and both kinds of label, never holds the page longer
    for (const pins of compact ? [true] : [false, true])
      for (const s of SCALES) {
        const r = solveAt(s, box, pins);
        if (!best || r.over < best.over) best = { ...r, s, pins };
        if (!r.over) return (deadline.current = 0), best;
      }
    deadline.current = 0;
    return best;
  }, [box, anatomy, a?.key, widths, outline?.key, outline?.label, tagW]); // eslint-disable-line react-hooks/exhaustive-deps
  const legend = cutLegend || Boolean(layout?.over);
  // a part that does not scale evenly (CodeBlock fills the stage) could swing between two sizes: after a few
  // changes the size stays where it is
  const changes = useRef(0);
  const seen = useRef(new Map()); // size -> how far its labels overflow, measured as drawn
  useEffect(() => {
    changes.current = 0;
    legendChanges.current = 0;
    seen.current = new Map();
    setCutLegend(false);
    setScale(SCALES[0]);
    // a new pick lays the labels out afresh: pins and a legend chosen for one tag never stick to the next (1 Dec sweep)
  }, [part.id, box?.sw, compact, given?.key, given?.label]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (legend || !layout || box?.tag !== scale) return; // in legend mode the pins choose the size
    const here = solveAt(scale, box, layout.pins).over;
    seen.current.set(scale, here);
    // the size drawn already fits every label: stay (the search, timed, can name another size each time it runs)
    if (layout.s === scale || (!here && !layout.over)) return;
    if (changes.current < 12) {
      changes.current += 1;
      setScale(layout.s);
    } else {
      // it will not settle: stay at the size that fitted best when drawn
      const [fit] = [...seen.current.entries()].sort((p, q) => p[1] - q[1])[0];
      if (fit !== scale) setScale(fit);
    }
  }, [layout, scale, box, legend]); // eslint-disable-line react-hooks/exhaustive-deps
  // a label still cut by the stage's edge once the part has taken its size: numbered pins and a legend instead
  useEffect(() => {
    if (!layout || box?.tag !== scale || legend) return;
    const st = document.getElementById(stageId)?.querySelector('[data-bella-component="stage"]');
    const r = st?.getBoundingClientRect();
    const cut = r && [...st.querySelectorAll('[data-stage-chip]')].some((c) => {
      const q = c.getBoundingClientRect();
      return q.left < r.left - 0.5 || q.right > r.right + 0.5;
    });
    if (cut && changes.current >= 12) setCutLegend(true);
  });
  // the live part's touch target, unscaled: its own box or its hit area, whichever is larger. A part drawn from its story
  // is measured inside the story's frame, never the frame's own width switch; a part with no control has none (null).
  useLayoutEffect(() => {
    const holder = document.getElementById(shownId);
    if (!isSampled(part.name)) return void onTouch(touchOf(holder?.querySelector('button, a, input, [role]')));
    const read = () => onTouch(touchOf(controlOf(storyPart(holder))));
    read();
    return onStoryDrawn(holder, read);
  }, [box, shownId, onTouch, part.name]);
  const [measured, setMeasured] = useState({});
  const [themeTick, setThemeTick] = useState(0);
  useEffect(() => {
    const mo = new MutationObserver(() => setThemeTick((t) => t + 1));
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'class'] });
    return () => mo.disconnect();
  }, []);
  /* Each anatomy part's facts, measured on the live part (never the contract's text), after the part's own
     transition so the new variant's paint is read, and once more for a paint that starts late. */
  useLayoutEffect(() => {
    const t = [setTimeout(measure, 250), setTimeout(measure, 700)];
    return () => t.forEach(clearTimeout);
    function measure() {
      const root = document.getElementById(shownId)?.firstElementChild;
      if (!root || !anatomy.length) return;
      const n = (v) => String(Math.round(parseFloat(v) || 0));
      const hex = (c) => {
        const m = String(c).match(/rgba?\(([^)]+)\)/);
        if (!m) return null;
        const [r, g, b, al = '1'] = m[1].split(/[ ,/]+/).filter(Boolean).map(Number);
        return al === 0 ? 'none' : `#${[r, g, b].map((x) => x.toString(16).padStart(2, '0')).join('')}`;
      };
      const tokenColour = (el, name) => {
        const probe = document.createElement('span');
        probe.style.color = `var(${name})`;
        el.appendChild(probe);
        const v = hex(getComputedStyle(probe).color);
        probe.remove();
        return v;
      };
      const out = {};
      for (const x of anatomy) {
        const el = !x.target || x.target === ':scope' ? root : root.querySelector(x.target) ?? root;
        const cs = getComputedStyle(el);
        if (x.kind === 'fill') {
          const layers = (cs.backgroundImage.match(/rgba?\([^)]*\)/g) ?? []).map(hex).filter((h) => h && h !== 'none');
          const paint = layers[0] ?? hex(cs.backgroundColor) ?? 'none';
          out[x.key] = { text: x.token && tokenColour(el, x.token) === paint ? `${x.token} · ${paint}` : paint, colour: paint !== 'none' ? paint : null };
        } else if (x.kind === 'box') out[x.key] = { text: `${n(cs.minHeight) !== '0' ? `${n(cs.minHeight)} min` : `${n(el.offsetHeight)} tall`} · padding ${n(cs.paddingTop)} / ${n(cs.paddingRight)} · corner ${n(cs.borderTopLeftRadius)}` };
        else if (x.kind === 'content') out[x.key] = { text: `${cs.fontFamily.split(',')[0].replace(/["']/g, '')} ${n(cs.fontSize)} · weight ${cs.fontWeight}`, colour: hex(cs.color) };
        else if (x.kind === 'ring') {
          const w = cs.getPropertyValue('--focus-ring-width').trim();
          const o = cs.getPropertyValue('--focus-ring-offset').trim();
          const c = tokenColour(el, x.token ?? '--color-border-focus');
          out[x.key] = { text: `${w ? `${n(w)} ring, ${n(o)} offset` : 'ring'} · ${c ?? ''} · keyboard focus only`, colour: c };
        } else if (x.kind === 'shadow') {
          const sh = cs.boxShadow;
          const empty = sh === 'none' || /rgba\([^)]*,\s*0\)/.test(sh) || /^(\S+\s+)?(0px\s*)+$/.test(sh.replace(/rgba?\([^)]*\)/g, '').trim());
          out[x.key] = { text: empty ? 'none' : `${x.token ?? 'shadow'}` };
        } else if (x.token) {
          const c = tokenColour(el, x.token);
          out[x.key] = { text: `${x.token}${c ? ` · ${c}` : ''}`, colour: c };
        }
      }
      setMeasured((m) => (JSON.stringify(m) === JSON.stringify(out) ? m : out));
    }
  }, [box, shownId, anatomy, variant, label, themeTick]);
  useEffect(() => onMeasured(measured), [measured, onMeasured]);
  /* Leaders back (Elleta, 23 Nov: "yes i want the leaders otherwise i dont know what it is"; replaces
     "pins only, decided B"). Each pin has a name chip in a column right of the part and a leader to its
     dot; the picked one has the 2px ink edge and leader, and clicking one picks it. The values are in
     the card beside, so the chip is the name only and fits a narrow stage. */
  // each label's own width, read once drawn, so the layout can tell which side of a pin it fits on
  useLayoutEffect(() => {
    const st = document.getElementById(stageId)?.querySelector('[data-bella-component="stage"]');
    if (!st || pinsShown.current) return;
    const next = {};
    st.querySelectorAll('[data-stage-chip]').forEach((c) => (next[c.getAttribute('data-stage-chip')] = Math.ceil(c.getBoundingClientRect().width)));
    if (Object.keys(next).length && JSON.stringify(next) !== JSON.stringify(widths)) setWidths(next);
  });
  // legend mode: the biggest size where the part fits the stage, its pins keep 36 apart and the top and bottom pins clear each other
  const pinsAt = useMemo(() => {
    if (!legend || !box?.tag) return null;
    let pick = null;
    // on a phone the part stays at 1.5 at most, so the stage, its legend and the sheet's first rows share the screen
    for (const s of compact ? [1.5, ...SCALES.filter((x) => x < 1.5)] : SCALES) {
      const k = s / box.tag;
      const r = pinsOnly(anatomy, { cx: box.cx * k, cy: box.cy * k, w: box.w * k, h: box.h * k }, s, a?.key, scalePieces(box.pieces, k));
      if (box.w * k <= box.sw - 48 && r.tight >= 36 && box.h * k >= LABEL_H && r.clear >= PIN) {
        pick = { ...r, s };
        break;
      }
    }
    return pick ?? { ...pinsOnly(anatomy, { cx: box.cx, cy: box.cy, w: box.w, h: box.h }, box.tag, a?.key, box.pieces), s: box.tag };
  }, [legend, box, anatomy, a?.key]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (pinsAt && pinsAt.s !== scale && box?.tag === scale && legendChanges.current < 3) {
      legendChanges.current += 1; // its own budget: the label search may have used all of the other one
      setScale(pinsAt.s);
    }
  }, [pinsAt, scale, box]);
  // the labels as placed, and the edge the picked piece's tag takes (the side the layout kept clear for it)
  const placed = useMemo(() => {
    if (zoom != null) return box?.tag ? { ...solveAt(drawn, box, layout?.pins ?? compact), pins: layout?.pins ?? compact } : { markers: [] };
    if (legend) return { markers: pinsAt && pinsAt.s === scale ? pinsAt.markers : box?.tag ? pinsOnly(anatomy, box, scale, a?.key, box.pieces).markers : [] };
    if (!layout) return { markers: [] };
    if (layout.s === scale || !box?.tag) return layout;
    return { ...solveAt(scale, box, layout.pins), pins: layout.pins }; // the size could not move to the layout's: label the part as drawn
  }, [zoom, drawn, legend, pinsAt, layout, scale, box, anatomy, a?.key, widths, outline?.key, outline?.label, tagW]); // eslint-disable-line react-hooks/exhaustive-deps
  const markers = placed.markers;
  pinsShown.current = Boolean(placed.pins);
  // the tag's width as drawn, for the next layout
  useLayoutEffect(() => {
    const t = document.getElementById(stageId)?.querySelector('[data-bella-component="anatomy-tag"]');
    const w = t ? Math.ceil(t.getBoundingClientRect().width) : null;
    if (w && w !== tagW) setTagW(w);
  });
  /* Dev Mode's selection (her yes, 26 Nov; the mock's blue box): the piece picked in the panel is the selected marker (its
     2px edge and leader) and the Stage outlines it in the selection blue with a tag giving its name, value and token. Its
     box is the piece as measured on the part (useBox), in the part's own pixels; the focus ring's box reaches out by the
     ring's width and offset, so the outline goes round the real ring. */
  const shownMarkers = outline ? markers.map((m) => (m.id === outline.key ? { ...m, selected: true } : m)) : markers;
  const piece = outline && box?.tag ? box.pieces?.[outline.key] : null;
  const ringPad = outline?.ring ? ringReach() : 0;
  const stageOutline = piece ? outlineBox(piece, box.tag, ringPad, outline.label, placed.tag) : null;
  return (
    <Flow gap={8} id={stageId} grow="first">
      {/* the stage is the picture: the part itself (its own buttons) and its numbered labels sit on the leader drawing by
          design, so the screen-size check's "covers a picture" rule (e) leaves them be (25 Nov); layout unchanged */}
      <Flow fill data-on-picture>
      {/* the part on a white card (the right-panel mock), what it shows in its top-left corner, on a phone its light or dark
          and Fit in the top-right one (her pick A); a pinch or a trackpad pinch zooms it */}
      <Stage label={`${part.name} on the stage`} surface="card" caption={caption} tools={tools} onZoomBy={onZoomBy} outline={stageOutline} readout={`${Math.round(drawn * 100)}%`} leaderVariant="red" leaderDraw={pickedByYou ? 'pick' : 'map'} markers={shownMarkers} scale={drawn} onSelect={onPick} activeId={lit} onActiveChange={setLit}>
        <Flow id={liveId} align="center" data-stage-part="">
          <Flow id={shownId} align="center">
            <LivePart part={part} variant={variant} label={label} state={shown} />
          </Flow>
        </Flow>
      </Stage>
      </Flow>
      {/* the legend: one row a part, the same number and name as the pin, a click picks it */}
      {compact || (placed.pins && !legend) ? (
        // a phone: the names as a row of chips under the stage, the same number and name as the pin, a click picks it
        <Flow as="ul" direction="row" gap={8} wrap aria-label={`${part.name}'s parts on the stage`} data-stage-legend="">
          {anatomy.map((x, i) => (
            <li key={x.key}>
              <PinLabel tone="red" number={String(x.n ?? i + 1)} selected={x.key === a?.key} onClick={() => onPick(x.key)}>
                {x.title}
              </PinLabel>
            </li>
          ))}
        </Flow>
      ) : legend ? (
        <ListRowGroup ariaLabel={`${part.name}'s parts on the stage`} data-stage-legend="">
          {anatomy.map((x, i) => (
            <ListRow key={x.key} layout="inline" pin={<Pin number={String(x.n ?? i + 1)} tone="red" variant="solid" />} title={x.title} selected={x.key === a?.key} onClick={() => onPick(x.key)} showDivider={i < anatomy.length - 1} />
          ))}
        </ListRowGroup>
      ) : null}
    </Flow>
  );
}

/* The strip under the stage (her MediSync reference, 22 Nov): a titled row with ← → at its right, large
   white cards all one size, the current one outlined in the selection blue. As many cards as fit; the
   arrows and the arrow keys move the selection, and the stage follows. */
function Strip({ title, label, items, current, onPick, render }) {
  const id = useId();
  const w = useWidth(id);
  // Figma's card is 176 wide, 16 apart
  const k = Math.max(1, Math.min(items.length, Math.floor((w + 16) / 192) || 1));
  const idx = Math.max(0, items.findIndex((x) => x.id === current));
  const [start, setStart] = useState(0);
  const first = Math.min(Math.max(0, items.length - k), idx < start ? idx : idx >= start + k ? idx - k + 1 : start);
  useEffect(() => setStart(first), [first]);
  const go = (d) => {
    const next = items[Math.min(items.length - 1, Math.max(0, idx + d))];
    if (next && next.id !== current) onPick(next.id);
    requestAnimationFrame(() => document.getElementById(id)?.querySelector('[aria-pressed="true"]')?.focus());
  };
  const onKey = (e) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      go(e.key === 'ArrowRight' ? 1 : -1);
    }
  };
  return (
    <Flow gap={16}>
      <SectionHead
        title={title}
        titleLevel={3}
        action={
          <Flow direction="row" gap={8} align="center">
            <Button variant="tertiary" iconOnly icon="NavArrowLeft" ariaLabel={`Previous ${label}`} disabled={idx === 0} onClick={() => go(-1)} />
            <Button variant="secondary" shape="pill" iconOnly icon="NavArrowRight" ariaLabel={`Next ${label}`} disabled={idx === items.length - 1} onClick={() => go(1)} />
          </Flow>
        }
      />
      <Flow id={id} direction="row" gap={16} equal role="group" aria-label={`${title}: arrow keys move between them`} onKeyDown={onKey}>
        {items.slice(first, first + k).map((x) => (
          <Fragment key={x.id}>{render(x, x.id === current, () => onPick(x.id))}</Fragment>
        ))}
      </Flow>
    </Flow>
  );
}

/* The component list (left): BELLA's TreeItem, the component-list row (16 on a 44 row, a chevron group
   with its count, a "needs work" dot that is spoken, the current row in light blue), one list of every
   component A to Z under a find field and the All, Needs work and Ready chips. TreeItem marks needs work with its end dot, not the mock's bar: that is the part's own design
   (Figma TreeItem "Needs work"). No Pinned group: CHIP keeps no pinned parts (the side menu pins pages,
   not parts). The list sits on the page, not in a Card: inside a Card's 24 padding, TreeItem's icon and
   dot leave about 90 for the name and long names broke mid-word; on the page 14 characters fit. */
// rows the side menu's part list shows before Show more, the part she is on among them (option-a-sketch, 25 Nov: about
// seven under System; five, the floor for this list (1 Dec), is what leaves Playground, Needs you and Not again in view at
// 1440 by 900 above Team and Connectors)
const MENU_ROWS = 5;

function PartList({ model, query, setQuery, filter, current, onPick, onFilter, inMenu = false, onAllFixes }) {
  const q = query.trim().toLowerCase();
  const match = (p) => !q || p.name.toLowerCase().includes(q) || p.category.toLowerCase().includes(q);
  const total = model.parts.length;
  // one list of every component, A to Z; the chips narrow it (Elleta, 23 Nov: "how come i cant see all the components")
  const shown = model.parts
    .filter((p) => match(p) && (filter === 'needs' ? !p.ready : filter === 'ready' ? p.ready : true))
    .sort((a, b) => a.name.localeCompare(b.name));
  // the selected component is in view when the list opens or the selection changes
  // the scroll then settles on a row's edge: a row or group heading never rests half under the sticky Find block (her
  // review, 24 Nov: "Ready" and its count were cut under "All fixes")
  const headRef = useRef(null);
  useEffect(() => {
    const list = document.getElementById('part-list');
    list?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' });
    const settle = () => {
      const head = headRef.current;
      if (!list || !head) return;
      let box = list.parentElement;
      while (box && !/(auto|scroll)/.test(getComputedStyle(box).overflowY)) box = box.parentElement;
      if (!box) return;
      const edge = head.getBoundingClientRect().bottom;
      // the rows and the group headings (a Disclosure's summary)
      const cut = [...list.querySelectorAll('summary, button, a')].map((el) => el.getBoundingClientRect()).find((r) => r.top < edge - 1 && r.bottom > edge + 1);
      if (cut) box.scrollTop += cut.bottom - edge;
    };
    settle();
    const t = setTimeout(settle, 400); // again once the menu and its fonts have laid out
    return () => clearTimeout(t);
  }, [current, filter, query]);
  // 14 characters fit the row beside TreeItem's icon and dot; a longer name is cut, its full name on hover
  // (TreeItem takes no accessible name or tooltip of its own: a BELLA gap, so a screen reader hears the cut name)
  // in the menu the row is narrower (about 11 characters). The group's name says the state, so its rows carry no mark
  // (a row of a kind carries the same mark as its neighbours: none)
  const fit = 14;
  // in the menu the list is one short run with no group headings (the room they take is rows), what needs work first,
  // each such row with the needs-work status dot; the drawer's list keeps its groups
  // in the menu every name is whole, on one line (1 Dec: "BrandWo…" broke over two lines): the row has no icon (the same
  // grid on every row said nothing) and no needs-work dot (a plain list carries no status mark; the parts that need work
  // come first, under All fixes, which counts them), so the longest name, SegmentedControl, has the room
  const row = (p) => <TreeItem key={p.id} kind="item" showIcon={!inMenu} label={inMenu || p.name.length <= fit ? p.name : <span title={p.name}>{`${p.name.slice(0, fit - 1)}…`}</span>} current={p.id === current} onClick={() => onPick(p.id)} />;
  // the groups in her task order: what needs work, then the ready ones (second pass M22)
  const needs = shown.filter((p) => !p.ready);
  const ready = shown.filter((p) => p.ready);
  const groups = inMenu ? [[null, [...needs, ...ready]]] : filter === 'all' && needs.length && ready.length ? [['Needs work', needs], ['Ready', ready]] : [[null, shown]];
  // in the side menu the list is short, so Playground, Needs you and Not again stay in view under it and the menu scrolls
  // as one (her pick A, 25 Nov, option-a-sketch: about seven rows under System): the first MENU_ROWS rows, the part she is
  // on always among them, then Show 10 more, the rule other long lists use (second pass, 23 Nov), and Show fewer
  const [more, setMore] = useState(0);
  const cap = inMenu ? MENU_ROWS + more : Infinity;
  // the part she is on takes one of the rows when it would fall past them
  const onPast = inMenu && groups.flatMap(([, list]) => list).findIndex((p) => p.id === current) >= cap;
  let room = onPast ? cap - 1 : cap;
  const kept = groups.map(([name, list]) => {
    const rows = list.filter((p) => (room > 0 ? (room -= 1, true) : p.id === current));
    return [name, list, rows];
  });
  const left = shown.length - kept.reduce((n, [, , rows]) => n + rows.length, 0);
  const needCount = model.parts.filter((p) => !p.ready).length;
  return (
    <Flow gap={inMenu ? 8 : 16}>
      {/* search first and always in view (15 Nov); the groups below are the filter (Needs work, Ready), so there are no
          chips repeating them and no title or hide button repeating the menu (one control group, 22 Nov) */}
      {/* stays at the top while the rows scroll; in the menu it also covers the menu scroll's ring room above it, so no row
          shows through there */}
      {/* in the menu the list is short and scrolls with the menu, so its head does not stick */}
      <Flow gap={8} sticky={!inMenu} ref={headRef} style={inMenu ? undefined : { background: 'var(--color-background-default)', paddingBlockEnd: 'var(--spacing-4)' }}>
        {/* in the side menu the menu's own Find is the one search (her pick A, 25 Nov: one menu, one search); the list's
            drawer below 1024 keeps its own */}
        {inMenu ? null : <SearchField label="Find a part" placeholder="Find a part" showShortcut={false} value={query} onChange={setQuery} />}
        {inMenu ? (
          // in the menu one line holds All fixes and the list's Show 10 more and Show fewer (as icons, each named by its
          // tooltip and for screen readers), so at 1440 by 900 the menu keeps five parts, Playground, Needs you and Not
          // again in view above Team and Connectors (1 Dec: no room for a line of its own)
          <Flow direction="row" gap={4} align="center" wrap>
            {onAllFixes && needCount ? <Button variant="tertiary" size="sm" ariaLabel={`All fixes, ${needCount} parts`} onClick={onAllFixes}>{`All fixes · ${needCount}`}</Button> : null}
            {left > 0 ? (
              <Tooltip label={`Show ${Math.min(10, left)} more`}>
                <Button variant="tertiary" size="sm" iconOnly icon="NavArrowDown" ariaLabel={`Show ${Math.min(10, left)} more parts`} onClick={() => setMore((m) => m + 10)} />
              </Tooltip>
            ) : null}
            {more > 0 ? (
              <Tooltip label="Show fewer">
                <Button variant="tertiary" size="sm" iconOnly icon="NavArrowUp" ariaLabel="Show fewer parts" onClick={() => setMore(0)} />
              </Tooltip>
            ) : null}
          </Flow>
        ) : onAllFixes && needCount ? (
          <Button variant="tertiary" size="sm" onClick={onAllFixes}>{`All fixes · ${needCount} parts`}</Button>
        ) : null}
        {/* what is on, how many it leaves, a way off (second pass S7) */}
        <ResultsBar
          applied={[
            query.trim() && { key: 'q', label: `Search: ${query.trim()}`, removeLabel: 'Take the search off', onRemove: () => setQuery('') },
            filter !== 'all' && { key: 'f', label: 'Needs work', removeLabel: 'Take Needs work off', onRemove: () => onFilter('all') },
          ].filter(Boolean)}
          shown={shown.length}
          total={total}
          onClearAll={() => (setQuery(''), onFilter('all'))}
        />
      </Flow>
      {!shown.length ? (
        <NoResults
          noun="components"
          what={query.trim() ? `“${query.trim()}”${filter === 'needs' ? ' in Needs work' : ''}` : 'Needs work'}
          on={[
            query.trim() && { key: 'q', label: `search “${query.trim()}”`, would: model.parts.filter((p) => (filter === 'needs' ? !p.ready : true)).length, onRemove: () => setQuery('') },
            filter !== 'all' && { key: 'f', label: 'Needs work', would: model.parts.filter(match).length, onRemove: () => onFilter('all') },
          ].filter(Boolean)}
          onClearAll={() => (setQuery(''), onFilter('all'))}
        />
      ) : null}
      {/* grouped by her task: what needs work first, then the ready ones (second pass M22); both open, so every part is in view
          without a click (23 Nov: "how come i cant see all the components"; the grouping of d0d95e4 closed Ready, 70 parts) */}
      <Flow as="nav" aria-label={`Components, ${shown.length} parts`} gap={4} id="part-list">
        {kept.map(([name, list, rows]) =>
          !rows.length ? null : name ? (
            <Disclosure key={name} title={name} summary={String(list.length)} defaultOpen>
              <Flow gap={4}>{rows.map(row)}</Flow>
            </Disclosure>
          ) : (
            <Fragment key="all">{rows.map(row)}</Fragment>
          ),
        )}
      </Flow>
    </Flow>
  );
}

/* A detail view in the right panel: Back to the list it came from, then the thing it opened. */
function Back({ label, onBack }) {
  return (
    <Flow direction="row">
      <Button variant="tertiary" size="sm" icon="NavArrowLeft" leadingIcon onClick={onBack}>
        {label}
      </Button>
    </Flow>
  );
}

/* Words before a colon as a short row title, the rest as regular text (no whole sentence is bold). */
const splitHead = (t) => {
  const m = String(t ?? '').match(/^([^:]{2,32}):\s+([\s\S]+)$/);
  return m ? { area: m[1].trim(), rest: cap(m[2].trim()) } : { area: null, rest: String(t ?? '') };
};

/* Hand off, popped out over the stage (the approved studio, 22 Nov; the right panel, 26 Nov): Properties, Tokens, Code
   and Motion, each opening its detail with Back. */
function HandOff({ part, detail, docs, props, measured, picked, onPick, variant, label, open, setOpen }) {
  const anatomy = detail?.anatomy ?? [];
  // on the smallest phones, and for a long value (Motion's "150 · 250 · 900 ms"), a row's value goes under its words, so the
  // row and its arrow keep inside its card (25 Nov: the arrow stood past the card's edge at 1024)
  const tiny = useNarrow(420);
  const valued = (v) => (tiny || String(v).length > 12 ? { layout: 'stacked', description: v } : { layout: 'inline', ...val(v) });
  const back = <Back label="Hand off" onBack={() => setOpen(null)} />;
  const knobs = props.filter((p) => /\|/.test(p.values) || p.name === 'label');
  const code = `import ${part.name} from '@bella/components/${part.name}/${part.name}';${PLAY[part.name] ? `\n\n<${part.name}${variant ? ` variant="${variant}"` : ''}${Object.entries(SAMPLE_PROPS[part.name] ?? {}).map(([k, v]) => (v === true ? ` ${k}` : ` ${k}="${v}"`)).join('')}>${label || PLAY[part.name].children}</${part.name}>` : ''}`;
  if (open === 'props')
    return (
      <Card>
        <Flow gap={16}>
          {back}
          <SectionHead title="Properties" titleLevel={3} number={props.length} words={`from ${part.name}'s types`} />
          {knobs.length ? (
            <Flow as="ul" gap={0} aria-label="On the stage now">
              {knobs.map((p) => (
                <ListRow key={p.name} layout="inline" title={p.name} {...val(p.name === 'label' ? label || p.value || 'none' : p.value ?? 'not set')} />
              ))}
            </Flow>
          ) : null}
          <SectionHead title="Every property" titleLevel={4} size="card" />
          <Flow as="ul" gap={0} aria-label={`${part.name}'s properties`}>
            {props.filter((p) => !knobs.includes(p)).map((p) => (
              <ListRow key={p.name} layout="stacked" title={p.name} description={p.values} />
            ))}
          </Flow>
        </Flow>
      </Card>
    );
  if (open === 'tokens')
    return (
      <Card>
        <Flow gap={16}>
          {back}
          <SectionHead title="Tokens" titleLevel={3} number={part.doc.tokens.length} words="it reads" />
          {anatomy.length ? (
            <Flow as="ul" gap={0} aria-label={`${part.name}'s parts, measured on the stage`}>
              {anatomy.map((x) => (
                <ListRow key={x.key} layout="stacked" pin={<Pin number={String(x.n)} tone="red" variant="solid" />} title={x.title} description={measured[x.key]?.text ?? x.token ?? 'Not measured'} swatch={measured[x.key]?.colour ?? undefined} selected={x.key === picked} onClick={() => onPick(x.key)} />
              ))}
            </Flow>
          ) : null}
          <SectionHead title="Every token" titleLevel={4} size="card" />
          <Flow as="ul" gap={0} aria-label={`${part.name}'s tokens`}>
            {part.doc.tokens.map((t) => (
              <ListRow key={t} layout="inline" title={soft(t)} />
            ))}
          </Flow>
        </Flow>
      </Card>
    );
  if (open === 'code')
    return (
      <Card>
        <Flow gap={16}>
          {back}
          <SectionHead title="Code" titleLevel={3} />
          <CodeBlock code={code} language="jsx" copy />
        </Flow>
      </Card>
    );
  if (open === 'motion')
    return (
      <Card>
        <Flow gap={16}>
          {back}
          <SectionHead title="Motion" titleLevel={3} words="durations its tokens name" />
          <Flow as="ul" gap={0} aria-label="Motion tokens">
            {part.doc.tokens.filter((t) => /^--motion-/.test(t)).map((t) => (
              <ListRow key={t} layout="inline" title={soft(t)} />
            ))}
          </Flow>
        </Flow>
      </Card>
    );
  return (
    <Flow as="ul" gap={0} aria-label="Hand off">
      <ListRow title="Properties" {...valued(props.length || 'Not measured', !props.length)} {...(props.length ? { trailing: 'NavArrowRight', onClick: () => setOpen('props') } : {})} divider />
      <ListRow title="Tokens" {...valued(part.doc.tokens.length)} trailing="NavArrowRight" onClick={() => setOpen('tokens')} divider />
      <ListRow title="Code" {...valued('import', true)} trailing="NavArrowRight" onClick={() => setOpen('code')} divider />
      <ListRow title="Motion" {...valued(docs.motion.length ? `${docs.motion.join(' · ')} ms` : 'none')} {...(docs.motion.length ? { trailing: 'NavArrowRight', onClick: () => setOpen('motion') } : {})} divider />
    </Flow>
  );
}

/* Use it for: each job and the part for it; a don't line that names another part says what to use instead (FilterChip
   for filters). */
function UseItFor({ part, docs, model, onPart }) {
  const others = model.parts.filter((p) => p.name !== part.name);
  const instead = docs.dont
    .map((d) => ({ ...d, other: others.find((p) => new RegExp(`\\b${p.name}\\b`).test(`${d.title} ${d.value ?? ''}`)) }))
    .filter((d) => d.other && /^use\b/i.test(d.title));
  const forJob = (t) => cap(String(t).replace(/^(use (it )?)?for\s+/i, '').replace(/^use\s+/i, ''));
  if (!docs.use.length && !instead.length) return <TextStack body="Not written in its contract yet." />;
  return (
    <Flow as="ul" gap={0} aria-label="Use it for">
      {docs.use.map((u) => (
        <ListRow key={u} layout="stacked" title={u} divider />
      ))}
      {instead.map((d) => (
        <ListRow key={d.title} layout="inline" title={forJob(d.title)} valueLabel={d.other.name} trailing="NavArrowRight" onClick={() => onPart(d.other.id)} divider />
      ))}
    </Flow>
  );
}
const useCount = (part, docs, model) => docs.use.length + docs.dont.filter((d) => /^use\b/i.test(d.title) && model.parts.some((p) => p.name !== part.name && new RegExp(`\\b${p.name}\\b`).test(`${d.title} ${d.value ?? ''}`))).length;

/* Decisions: BELLA's commits that record a decision about the part, newest first, as dated steps. */
function Decisions({ part, docs }) {
  if (!docs.decisions.length) return <TextStack body={`No commit in BELLA's history records a decision about ${part.name}.`} />;
  return (
    <Flow gap={0} as="ol" aria-label={`${part.name}'s decisions, newest first`}>
      {docs.decisions.map((r) => {
        const { area, rest } = splitHead(r.title);
        return (
          <Fragment key={r.id}>
            <StepDay>{day(r.date)}</StepDay>
            <Step title={area ?? 'Decision'} detail={rest} kind="decision" state="done" />
          </Fragment>
        );
      })}
    </Flow>
  );
}

/* Do and Don't as pictures (her review, 24 Nov: "pictures, not a list of words"). A rule BELLA's contract names is drawn
   with real BELLA parts where it can be drawn (DRAWN, keyed by part and the rule's first words): the wrong use beside the
   right one. A rule with no drawing yet shows the part used right, with the rule as the picture's caption; the count
   of drawn rules is said, never hidden. */
const DRAWN = {
  Button: {
    'render more than one primary': {
      dont: () => <Flow direction="row" gap={8} wrap><Button variant="primary">Save</Button><Button variant="primary">Export</Button></Flow>,
      do: () => <Flow direction="row" gap={8} wrap><Button variant="primary">Save</Button><Button variant="secondary">Export</Button></Flow>,
      caption: 'One primary per view',
    },
    'use for filters, toggles, or sort': {
      dont: () => <Flow direction="row" gap={8} wrap><Button variant="secondary">Open</Button><Button variant="secondary">Done</Button></Flow>,
      do: () => <Flow direction="row" gap={8} wrap><FilterChip selected onClick={noop}>Open</FilterChip><FilterChip selected={false} onClick={noop}>Done</FilterChip></Flow>,
      caption: 'Filters are FilterChips',
    },
  },
  Card: {
    'nest cards inside cards': {
      dont: () => <Card><Card><TextStack body="A card in a card." /></Card></Card>,
      do: () => <Card><TextStack body="One card, its content flat." /></Card>,
      caption: 'No card inside a card',
    },
  },
  FilterChip: {
    'use for mutually exclusive views': {
      dont: () => <Flow direction="row" gap={8} wrap><FilterChip selected onClick={noop}>Day</FilterChip><FilterChip selected={false} onClick={noop}>Week</FilterChip></Flow>,
      do: () => <SegmentedControl label="Range" value="day" onChange={noop} options={[{ value: 'day', label: 'Day' }, { value: 'week', label: 'Week' }]} />,
      caption: 'One of many views is a SegmentedControl',
    },
  },
};
function DoDont({ part, dont, variant, label }) {
  const recipes = DRAWN[part.name] ?? {};
  const drawnFor = (d) => Object.entries(recipes).find(([k]) => d.title.toLowerCase().startsWith(k))?.[1] ?? null;
  const drawn = dont.map((d) => ({ d, r: drawnFor(d) })).filter((x) => x.r);
  const words = dont.filter((d) => !drawnFor(d));
  if (!dont.length) return <TextStack body="No don'ts in its contract." />;
  return (
    <Flow gap={16}>
      {drawn.map(({ d, r }) => (
        <Flow key={d.title} gap={8}>
          <TextStack title={r.caption} />
          <Flow direction="row" gap={16} equal wrap>
            <VariantTile label={`Don't: ${d.title.toLowerCase()}`}><Flow inert="" aria-hidden="true" align="center">{r.dont()}</Flow></VariantTile>
            <VariantTile label="Do"><Flow inert="" aria-hidden="true" align="center">{r.do()}</Flow></VariantTile>
          </Flow>
        </Flow>
      ))}
      {words.length ? (
        <Flow gap={8}>
          <TextStack title={drawn.length ? 'Also, not drawn yet' : 'Not drawn yet'} subtitle={`${words.length} of ${dont.length} rules have no picture yet; the part used right, with each rule under it.`} />
          <VariantTile label="Do"><Flow inert="" aria-hidden="true" align="center"><LivePart part={part} variant={variant} label={label} state="default" /></Flow></VariantTile>
          <Flow as="ul" gap={4} bullets aria-label="Don't, in words">
            {words.map((d) => <li key={d.title}>{d.value ? `${d.title}: ${d.value}` : d.title}</li>)}
          </Flow>
        </Flow>
      ) : null}
    </Flow>
  );
}

/* Checks: one ListRow per check we run, each opening what it found and why it matters. */
function ChecksPanel({ part, rows, open, setOpen, onStory }) {
  const row = rows.find((r) => `check:${r.id}` === open);
  if (row)
    return (
      <Card>
        <Flow gap={16}>
          <Back label="All checks" onBack={() => setOpen(null)} />
          <SectionHead title={row.title} titleLevel={3} number={row.count ?? undefined} words={row.count ? undefined : row.value} description={row.source ?? undefined} />
          <Flow as="ul" gap={4} aria-label={`${row.title}: what it found`}>
            {row.items.map((x) => (
              <ListRow key={x.title} layout={String(x.value ?? '').length > 24 ? 'stacked' : 'inline'} {...(String(x.value ?? '').length > 24 ? { description: x.value } : val(x.value))} title={x.title} rightTag={x.fails ? <StatusDot tone="danger" label="Fails" /> : undefined} />
            ))}
          </Flow>
          {row.id === 'story' || row.id === 'docs' ? (
            <Flow direction="row" justify="end">
              <Button variant="secondary" icon="Storybook" leadingIcon onClick={() => onStory(row.id)}>{row.id === 'story' ? 'Open story' : 'Open doc page'}</Button>
            </Flow>
          ) : null}
          {row.why ? (
            <Disclosure title="Why this?">
              <TextStack title={row.why.rule} subtitle={row.why.source} />
            </Disclosure>
          ) : null}
        </Flow>
      </Card>
    );
  const measured = rows.filter((r) => r.tone !== 'neutral');
  return (
    <Card>
      <Flow gap={8}>
        {/* HOLE (BELLA gap): the rings per group (Figma, Code, A11y) wait on a BELLA progress ring part. */}
        <SectionHead title="Checks" titleLevel={3} number={measured.filter((r) => r.tone === 'success').length} words={[`of ${rows.length} pass`, measured.some((r) => r.tone !== 'success') ? `${measured.filter((r) => r.tone !== 'success').length} to fix` : null, rows.length - measured.length ? `${rows.length - measured.length} not measured` : null].filter(Boolean).join(' · ')} />
        <Flow as="ul" gap={4} aria-label={`${part.name}'s checks`}>
          {rows.map((r) => (
            // when it last ran, from the check's own source (/checks, the spec's build, /figma-lint, /gaps); none stored: Not
            // measured. A line under the name at reading size (ListRow's subValue is 14, under BELLA's 16 floor)
              <ListRow layout="inline" key={r.id} title={r.title} description={r.ran ? `Ran ${day(r.ran)}, ${new Date(r.ran).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}` : 'Not measured'} valueLabel={<StatusDot tone={r.tone} label={r.value ?? 'Not measured'} />} trailing="NavArrowRight" onClick={() => setOpen(`check:${r.id}`)} />
          ))}
        </Flow>
      </Flow>
    </Card>
  );
}

/* Fix: the suggested fixes, where they go, and ONE primary that opens the plan first (never runs). */
function FixPanel({ part, fixes, chosen, setChosen, target, setTarget, onSend, model, onPart, open, setOpen, figmaSays, onConnect }) {
  const usedIn = part.doc.usedIn.filter((n) => model.parts.some((p) => p.name === n));
  if (open === 'reach')
    return (
      <Card>
        <Flow gap={16}>
          <Back label="Fix" onBack={() => setOpen(null)} />
          <SectionHead title="Reaches" titleLevel={3} number={usedIn.length} words={`parts made with ${part.name}`} />
          <Flow as="ul" gap={4} aria-label={`Parts made with ${part.name}`}>
            {usedIn.map((n) => (
              <ListRow layout="inline" key={n} title={n} trailing="NavArrowRight" onClick={() => onPart(model.parts.find((p) => p.name === n).id)} />
            ))}
          </Flow>
        </Flow>
      </Card>
    );
  const quiet = figmaSays ? (
    <Flow direction="row" gap={8} align="center" wrap>
      <TextStack subtitle={figmaSays} />
      <Button variant="tertiary" size="sm" icon="Figma" leadingIcon onClick={onConnect}>
        Connect Figma
      </Button>
    </Flow>
  ) : null;
  if (!fixes.length)
    return (
      <>
        {quiet}
        <EmptyState size="lane" {...markOf('✅')} title="Nothing to fix" line={`Every check ${part.name} answers to passes or isn't measured yet.`} />
      </>
    );
  const n = fixes.filter((f) => chosen.includes(f.id)).length;
  return (
    <>
      {quiet}
      <Card footerAction={<Button variant="primary" disabled={!n} onClick={onSend}>See the plan</Button>}>
        <Flow gap={24}>
        <Flow gap={8}>
          <SectionHead title="Fixes" titleLevel={3} number={n} words={`of ${fixes.length} picked`} />
          <Flow as="ul" gap={4} aria-label="Fixes">
            {fixes.map((f) => {
              const on = chosen.includes(f.id);
              return (
                <ListRow
                  key={f.id}
                  layout="stacked" selected={on}
                  title={f.area}
                  description={<><Marker>{f.say}</Marker>{`: ${f.plain}`}</>}
                  switch={<FilterChip selected={on} ariaLabel={`Include: ${f.say}`} onClick={() => setChosen(on ? chosen.filter((x) => x !== f.id) : [...chosen, f.id])}>{on ? 'Included' : 'Include'}</FilterChip>}
                />
              );
            })}
          </Flow>
        </Flow>
        <Flow gap={8}>
          <SectionHead title="Send to" titleLevel={3} description={n ? `${n} ${n === 1 ? 'fix' : 'fixes'} picked. See the plan opens it to read first; nothing changes until you approve it.` : 'Pick a fix to see its plan.'} />
          <SegmentedControl label="Send to" value={target} onChange={setTarget} options={[{ value: 'code', label: 'Code' }, { value: 'figma', label: 'Figma' }, { value: 'both', label: 'Both' }]} />
          <ListRow layout="inline" title="Reaches" {...val(usedIn.length ? `${usedIn.length} ${usedIn.length === 1 ? 'part' : 'parts'}` : 'only itself')} {...(usedIn.length ? { trailing: 'NavArrowRight', onClick: () => setOpen('reach') } : {})} />
        </Flow>
        </Flow>
      </Card>
    </>
  );
}

/* History: an overview of what changed, each record one click away. A record's area is its short title and
   its sentence reads as regular text with the keyword marker on the key words, never the part's name. */
function HistoryPanel({ part, detail, names, open, setOpen }) {
  const rec = detail?.history.find((r) => `rec:${r.id}` === open);
  if (rec) {
    const { area, rest } = splitHead(rec.title);
    return (
      <Card>
        <Flow gap={16}>
          <Back label="All records" onBack={() => setOpen(null)} />
          <TextStack subtitle={`${day(rec.date)} · ${cap(rec.type ?? 'change')}`} title={area ?? cap(rec.type ?? 'Change')} body={<Keyed text={rest} names={names} />} />
          <Flow as="ul" gap={0} aria-label="The record">
            <ListRow layout="stacked" title="Why" description={rec.whyAll ?? rec.why ?? 'The commit gives no reason.'} />
            {rec.types.length ? <ListRow layout="inline" title="Kind" {...val(rec.types.join(' · '))} /> : null}
            {/* the one action here that leaves CHIP: it says where it goes, with GitHub's mark and the ↗ that means "leaves" */}
            <ListRow layout="inline" iconWell={<IconWell icon="GitHub" tone="neutral" size="sm" />} title="Open the commit in GitHub" value={rec.id} trailing="ArrowUpRight" onClick={() => window.open(`https://github.com/emcdanie/bella/commit/${rec.id}`, '_blank', 'noopener')} />
          </Flow>
        </Flow>
      </Card>
    );
  }
  const list = detail?.history ?? [];
  return (
    <Card>
      <Flow gap={8}>
        <SectionHead title="Changes" titleLevel={3} number={list.length} words={list.length === 1 ? 'record' : 'records'} />
        {list.length ? (
          <Flow as="ul" gap={0} aria-label={`${part.name}'s records, newest first`}>
            {/* the mock's rows: the record's words in regular weight, the key words marked (never the area
                before a colon or a part name), its day, ↗ */}
            {list.map((r) => (
              <ListRow key={r.id} layout="inline" title={<Keyed text={r.title} names={names} />} value={day(r.date)} trailing="NavArrowRight" onClick={() => setOpen(`rec:${r.id}`)} />
            ))}
          </Flow>
        ) : (
          <EmptyState size="lane" {...markOf('📜')} title="No records yet" line={`BELLA has no commits that touch ${part.name}.`} />
        )}
      </Flow>
    </Card>
  );
}

/* Add file key / Connect Figma: the shared steps (templates/FigmaSetup.jsx), the same form the Connectors "Set up
   figma-rest" drawer opens, so there is one way in. */
function FigmaKeyDrawer({ open, onClose, onSaved }) {
  return (
    <Drawer open={open} onClose={onClose} side="right" size="sm" label="Connect Figma" subtitle="CHIP reads your BELLA library in Figma to compare it with the code. Read-only.">
      <FigmaSetup onChanged={onSaved} />
    </Drawer>
  );
}

/** The side menu's slot under System (templates/Screen.jsx), or null while the menu is hidden or in its drawer: the part
 *  list goes there (approved A, 23 Nov), so the page has no second list column. */
function useMenuSub() {
  const find = () => document.querySelector('[data-chip-menu-sub]');
  const [el, setEl] = useState(find);
  useEffect(() => {
    const look = () => setEl((was) => (was && was.isConnected ? was : find()));
    look();
    const mo = new MutationObserver(look);
    mo.observe(document.body, { childList: true, subtree: true });
    return () => mo.disconnect();
  }, []);
  return el;
}

/* One line in a section (the approved panel's rows: 44 tall, 16, one line): BELLA TreeItem's status row, the name, the
   value in Geist Mono and the state dot at the right end (dotEnd), the picked one in the selection blue. The dot's word is
   its accessible name, so the state is never only a colour. */
function PanelRow({ title, value, tone = 'neutral', word, selected, onClick, divider = true }) {
  return (
    <li>
      <TreeItem kind="status" dotEnd label={title} count={value == null || value === '' ? undefined : String(value)} tone={tone} word={word} current={selected} onClick={onClick} showDivider={divider} />
    </li>
  );
}

/* A section's one-line summary: a state dot (spoken by its word) and a count, or a few words. */
function Said({ tone, word, children }) {
  return (
    <>
      {tone ? <StatusDot tone={tone} label={word} showLabel={false} showWash={false} /> : null}
      {children}
    </>
  );
}

export default function ComponentsContent({ model, filter = 'all', onFilter, partId, onPart, onCheckAgain }) {
  const phone = useNarrow();
  // the list lives in the side menu under System; while the menu is hidden or in its drawer, a Components button opens it
  // in a drawer of its own
  const menuSub = useMenuSub();
  const listOut = !menuSub;
  const [listOpen, setListOpen] = useState(false);
  // a view can be shared by its address: #/system/components/<id>/<section>?variant=… (her reading, 22 Nov; the open
  // section in the path since 26 Nov, the old tab links open the section that holds them)
  const [shared] = useState(() => new URLSearchParams(window.location.hash.split('?')[1] ?? ''));
  // view=fixes: every fix across the parts that need work (her review, 24 Nov: "See all fixes" in CHIP, never one part)
  const [view, setView] = useState(() => (shared.get('view') === 'fixes' ? 'fixes' : null));
  // the sections open in the panel (several at once, NN/g), and the one the address names: the one opened last
  const [section, setSectionNow] = useState(() => (onComponents() ? sectionFromHash() : DEFAULT_SECTION));
  const [openSet, setOpenSet] = useState(() => new Set([onComponents() ? sectionFromHash() : DEFAULT_SECTION]));
  // a section she opens is a step Back undoes (a new address); one the address set (Back, Forward, a link) is not
  const sectionPicked = useRef(false);
  const toggle = (id, on) => {
    setOpenSet((was) => {
      const next = new Set(was);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
    if (on) {
      sectionPicked.current = true;
      setSectionNow(id);
    }
  };
  useEffect(() => {
    const on = () => {
      if (!onComponents()) return;
      const id = sectionFromHash();
      setSectionNow(id);
      setOpenSet((was) => (was.has(id) ? was : new Set([...was, id])));
      // an old Fix link opens Quality's fixes over the stage, and its address becomes the Quality section's
      if (fixFromHash()) {
        setPop('quality');
        window.history.replaceState(null, '', window.location.hash.replace(/\/fix(?=[?]|$)/, '/quality'));
      }
    };
    window.addEventListener('hashchange', on);
    window.addEventListener('popstate', on);
    return () => {
      window.removeEventListener('hashchange', on);
      window.removeEventListener('popstate', on);
    };
  }, []);
  // Pop out: one section over the stage in the drawer template; the panel stays. An old Fix link opens Quality's fixes.
  const [pop, setPop] = useState(() => (onComponents() && fixFromHash() ? 'quality' : null));
  const [sharedVariant, setSharedVariant] = useState(() => shared.get('variant'));
  const [open, setOpen] = useState(null);
  const [query, setQuery] = useState(() => (shared.get('q') ?? '').slice(0, 80));
  const [askOpen, setAskOpen] = useState(false);
  const [askText, setAskText] = useState('');
  const [picked, setPicked] = useState(null);
  // the row picked in the panel: an anatomy piece ('anat:<key>') outlines it on the part; an accessibility fact
  // ('a11y:<id>') shows the part in that fact's view (Focus, Contrast, Target, Reader), as Dev Mode changes the canvas
  const [row, setRow] = useState(null);
  const [keyOpen, setKeyOpen] = useState(false);
  const [storyOpen, setStoryOpen] = useState(null); // 'story' | 'docs': the part's story shown inside CHIP
  const [figma, readFigma] = useFigma();
  const [touch, setTouch] = useState(null);
  const [measured, setMeasured] = useState({});
  const [variant, setVariant] = useState(null);
  const [shown, setShown] = useState('default');
  const [chosen, setChosen] = useState([]);
  const [target, setTarget] = useState('both');
  const [zoom, setZoom] = useState(null);
  const [scaleNow, setScaleNow] = useState(1);
  const scaleRef = useRef(1);
  scaleRef.current = scaleNow;
  // the stage's own light or dark (the tool column's toggle): null follows the app's theme
  const [stageDark, setStageDark] = useState(null);
  // the tool column's Mark up opens the one Mark up toolbar (templates/MarkUp.jsx) and shows whether it is open
  const [markOn, setMarkOn] = useState(false);
  useEffect(() => {
    const on = (e) => setMarkOn(Boolean(e.detail?.open));
    window.addEventListener('chip:markup-state', on);
    return () => window.removeEventListener('chip:markup-state', on);
  }, []);
  // the phone sheet: open over the page under the stage (A · Bottom sheet, 25 Nov); closed, a line at the foot opens it
  const [sheet, setSheet] = useState('md');
  // where the sheet's top stands: under the stage, its pins, their names and its tools, so the whole part is in view above
  // it (the approved phone picture), measured as the page stands at its top
  const [sheetTop, setSheetTop] = useState(null);
  useLayoutEffect(() => {
    if (!phone) return undefined;
    const read = () => {
      const el = document.getElementById('phone-stage');
      if (!el) return;
      let box = el.parentElement;
      while (box && !/(auto|scroll)/.test(getComputedStyle(box).overflowY)) box = box.parentElement;
      const top = Math.round(el.getBoundingClientRect().bottom + (box?.scrollTop ?? window.scrollY) + 16);
      setSheetTop((was) => (was === top ? was : top));
    };
    read();
    const ro = new ResizeObserver(read);
    const el = document.getElementById('phone-stage');
    if (el) ro.observe(el);
    window.addEventListener('resize', read);
    return () => (ro.disconnect(), window.removeEventListener('resize', read));
  });
  const asker = useAsk();
  const answer = asker.answer;
  const [asked, setAsked] = useState(null);
  const [said, setSaid] = useState(null);
  useEffect(() => {
    const st = answer?.status;
    if (st && st !== 'thinking' && asked) setSaid(st === 'error' || st === 'stopped' ? { tone: 'danger', text: 'BELLA couldn’t answer that just now.' } : { tone: 'success', text: `BELLA answered: ${asked.q}` });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [answer?.status]);
  const parts = model?.parts ?? [];
  const want = String(partId ?? '').toLowerCase();
  const part = parts.find((p) => p.id.toLowerCase() === want || p.name.toLowerCase() === want) ?? parts.find((p) => p.name === 'Button') ?? parts[0] ?? null;
  // a part opens with the section its address names (Accessibility for a new pick, 26 Nov). Set while drawing, so the old
  // part's sections never show on the new part.
  const [sectionFor, setSectionFor] = useState(part?.id);
  if (part && part.id !== sectionFor) {
    setSectionFor(part.id);
    const id = onComponents() ? sectionFromHash() : DEFAULT_SECTION;
    setSectionNow(id);
    setOpenSet(new Set([id]));
  }
  const detail = usePartDetail(part);
  const studio = useStudio(part);
  const q = useQuality({ part, detail, studio, touch });
  const variants = part && PLAY[part.name] ? part.variants : [];
  const label = part ? SAMPLE_LABEL[part.name] ?? '' : '';
  useEffect(() => {
    // a shared address's variant is used once, when its part has loaded
    if (part) setSharedVariant(null);
    setVariant(sharedVariant && variants.includes(sharedVariant) ? sharedVariant : variants[0] ?? null);
    setShown('default');
    setOpen(null);
    setRow(null);
    setZoom(null);
    setMeasured({});
    asker.clear();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [part?.id]);
  useEffect(() => {
    setPicked(detail?.anatomy.find((x) => x.status === 'finding')?.key ?? detail?.anatomy[0]?.key ?? null);
  }, [part?.id, detail]);
  // the address follows the view: the open section in the path, filter, search, variant and the fixes view as its query;
  // an old address (#/components/Button?tab=access, a tab name) is replaced by its new form, a section she opens adds one
  useEffect(() => {
    if (!part || !onComponents()) return;
    const qs = new URLSearchParams();
    if (filter !== 'all') qs.set('filter', filter);
    if (query.trim()) qs.set('q', query.trim());
    if (variant) qs.set('variant', variant);
    if (view) qs.set('view', view);
    const next = partHash(part.id, section, qs.toString());
    const push = sectionPicked.current;
    sectionPicked.current = false;
    if (window.location.hash === next) return;
    if (push) window.history.pushState(null, '', next);
    else window.history.replaceState(null, '', next);
  }, [part?.id, variant, section, filter, query, view]); // eslint-disable-line react-hooks/exhaustive-deps
  const checks = part ? checksWithTouch(part, touch) : [];
  // the Story and Docs rows open the part's real story inside CHIP (StoryDrawer), never Storybook in another tab
  const links = {};
  const weakestPair = detail?.anatomy.filter((x) => x.contrast).sort((x, y) => x.contrast.ratio - y.contrast.ratio)[0];
  const rows = part ? studioChecks({ part, checks, drift: studio.drift, lint: studio.lint, gate: studio.gate, gaps: studio.gaps?.gaps, gapsAt: studio.gaps?.at, links, weakest: weakestPair ? `${weakestPair.title} ${ratio(weakestPair.contrast.ratio)}` : null }) : [];
  const fixes = part ? studioFixes({ part, rows, findings: (detail?.anatomy ?? []).filter((x) => x.status === 'finding') }) : [];
  const fixKey = fixes.map((f) => f.id).join('|');
  useEffect(() => setChosen(fixes.map((f) => f.id)), [fixKey]); // eslint-disable-line react-hooks/exhaustive-deps
  // the default target is where the fix applies: a Figma-parity fix is Figma's (the code is the decided design), other
  // fixes are code, a mix is both
  useEffect(() => setTarget(defaultTarget(fixes)), [fixKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const docs = part ? studioDocs(part, detail) : null;
  const props = studioProps(studio.spec, { variant, label });
  const names = useMemo(() => parts.map((p) => p.name), [parts]);
  if (!model) return <Loading title="Reading BELLA" sources={[{ url: '/data/bella.json', label: 'the parts' }, { url: '/gaps', label: 'their checks' }]} />;
  if (!part) return <EmptyState size="lane" {...markOf('🤷‍♀️')} title="Nothing matches" line="No part fits that filter. Try All." />;

  const ask = (text) => {
    setAsked({ q: text });
    const local = dataAnswer(text, part, studio.gaps, parts.length);
    if (local) return asker.setLocal({ q: text, ...local });
    return asker.ask(`About BELLA's ${part.name}: ${text}`, 'components', undefined, text);
  };
  // one search: a component's name opens it; anything else is a question for BELLA
  const onSearch = (text) => {
    const t = text.trim();
    if (!t) return;
    const ql = t.toLowerCase();
    const hits = parts.filter((p) => p.name.toLowerCase().includes(ql));
    const exact = parts.find((p) => p.name.toLowerCase() === ql);
    const one = exact ?? (hits.length === 1 ? hits[0] : null);
    if (one) {
      pick(one.id);
      setQuery('');
    } else ask(t);
  };
  const pick = (id) => {
    setView(null);
    onPart(id);
    setListOpen(false);
  };
  const fixCheck = answer?.fix;
  const fix = fixCheck ? () => handOff({ id: fixCheck.id, title: fixCheck.title, missing: [part.name], action: VERB[fixCheck.id] }).catch((e) => !e.shown && setSaid({ tone: 'danger', text: `Not sent: ${e.message}.` })) : undefined;
  const thread = answer ? (
    <Card>
      <AskAnswer answer={answer} onRetry={answer?.fix ? undefined : (provider) => asker.retry(provider)} onStop={asker.stop} onFollow={(f) => ask(f)} onFix={fix} followUps={answer?.followUps ?? []} composer={<FollowUp part={part} onAsk={(t) => ask(t)} />} />
    </Card>
  ) : null;
  // See the plan opens the plan first (templates/RunPlan.jsx): nothing runs until the plan is approved there
  const send = (ids = chosen) => {
    const picked2 = fixes.filter((f) => ids.includes(f.id));
    const where = { code: 'the code', figma: 'Figma', both: 'Figma and the code' }[target];
    const steps = picked2.map((f) => ({ id: f.id, title: f.say, line: f.plain }));
    // a parity step carries Drift's direction whatever the target: it never changes code to match old Figma
    const rules = picked2.some((f) => f.id.startsWith('parity-')) ? FIGMA_RULES : [];
    const brief = [`Fix BELLA's ${part.name} in ${where}. Steps:`, ...picked2.map((f, i) => `${i + 1}. ${f.verb} ${f.key}: ${f.line}`), ...rules, 'Change only what each step names. Ask before changing a token.'].join('\n');
    planRun({ title: `Fix ${part.name}`, from: 'Components', brief, steps, subtitle: `Plan ready · to ${where}, from CHIP’s checks`, summary: `${part.name} · ${picked2.length} ${picked2.length === 1 ? 'fix' : 'fixes'}` }).catch((e) => !e.shown && setSaid({ tone: 'danger', text: `Not sent: ${e.message}.` }));
  };
  const failing = rows.filter((r) => r.tone === 'danger');
  // what Figma is missing, in words (23 Nov: "it should work"): shown once with the fixes as a quiet line; everywhere else the
  // last Figma data and its age, never an alert on every page
  const figmaSays = !detail?.figmaBlind || !figma ? null : !figma.key ? 'Figma file key needed to read the BELLA library' : !figma.token ? `Figma token needed to read ${figma.lastRead?.name ?? 'the BELLA library'}` : 'Figma did not answer on the last read';
  const figmaAge = detail?.figmaBlind && figma ? (figma.lastRead?.at ? `Figma data from ${day(figma.lastRead.at)}` : 'Figma not read yet') : null;
  const checkedAt = studio.gaps?.at ? new Date(studio.gaps.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : model.checked;
  const toFix = failing.reduce((n, r) => n + (r.count ?? 1), 0) + (detail?.anatomy ?? []).filter((x) => x.status === 'finding').length;
  const status = !detail || !studio.ready
    ? { tone: 'neutral', text: 'Reading its checks' }
    : toFix
        ? { tone: 'attention', text: `Needs work · ${toFix} to fix` }
        : { tone: 'success', text: rows.some((r) => r.tone === 'neutral') ? 'No findings · some not measured' : 'No findings' };
  // every part CHIP draws by hand wears its states (Card: Default, Hover, Focus); a story-drawn part lists them in words
  const states = PLAY[part.name] || SPECIMENS[part.name] ? part.states : [];
  const anatomy = isSampled(part.name) ? [] : detail?.anatomy ?? [];

  // ---- what each section says on its one line, and holds ----
  const facts = (q?.facts ?? []).filter((f) => !f.na);
  const factPass = facts.filter((f) => f.state === 'ok').length;
  const factTone = !facts.length ? null : facts.every((f) => f.state === 'ok') ? 'success' : facts.some((f) => f.state === 'fail') ? 'danger' : facts.some((f) => f.state === 'gap') ? 'attention' : 'neutral';
  const factValue = (f) => (f.value == null ? null : f.targetUnit === ':1' ? ratio(f.value) : f.unit === 'px' ? `${f.value}px` : String(f.value));
  const view4 = (f) => (f.modes ?? []).find((m) => ['focus', 'contrast', 'target', 'reader'].includes(m)) ?? null;
  const pickedFact = row?.startsWith('a11y:') ? facts.find((f) => `a11y:${f.id}` === row) : null;
  // a fact about one piece outlines that piece on the part (the mock: Focus ring picked, the real ring outlined with its
  // value); Target and Reader, and a part with no such piece, keep their own view of the part
  const FACT_PIECE = { focus: 'ring', contrast: 'content' };
  const factPiece = pickedFact && FACT_PIECE[view4(pickedFact)] ? anatomy.find((x) => x.kind === FACT_PIECE[view4(pickedFact)]) ?? null : null;
  const a11yMode = pickedFact && !factPiece ? view4(pickedFact) : null;
  const pickedPiece = row?.startsWith('anat:') ? anatomy.find((x) => `anat:${x.key}` === row) : factPiece;
  // the outline's tag: the piece's name, its measured value, its token and, where it has one, its contrast
  const shortValue = (x) => {
    const m = measured[x.key];
    if (!m?.text) return null;
    const w = x.kind === 'ring' ? /^(\d+) ring/.exec(m.text)?.[1] : null;
    if (x.kind === 'ring') return w ? `${w}px` : null;
    if (x.kind === 'fill') return m.colour;
    return x.kind === 'box' || x.kind === 'content' ? m.text.split(' · ')[0] : null;
  };
  const tokenShort = (t) => (t ? t.replace(/^--(color-)?/, '').replace(/-/g, '/') : null);
  const outlineOf = (x, f) => ({
    key: x.key,
    ring: x.kind === 'ring',
    // on a phone, and on a stage too narrow for the whole tag, its short form: name and value ("Focus ring · 4px", her pick
    // A); the rest is in the panel's row
    label: (phone ? [f?.name ?? x.title, shortValue(x)] : [f?.name ?? x.title, shortValue(x), tokenShort(x.token), f?.targetUnit === ':1' && f.value != null ? ratio(f.value) : x.contrast ? ratio(x.contrast.ratio) : null]).filter(Boolean).join(' · '),
    short: [f?.name ?? x.title, shortValue(x)].filter(Boolean).join(' · '),
    name: f?.name ?? x.title,
  });
  const checkPass = rows.filter((r) => r.tone === 'success').length;
  const checkTone = !rows.length ? null : failing.length ? 'danger' : rows.some((r) => r.tone === 'attention') ? 'attention' : rows.every((r) => r.tone === 'success') ? 'success' : 'neutral';
  const history = detail?.history ?? [];
  const latest = history[0];
  const pickRow = (id, key) => {
    setRow(row === id ? null : id);
    if (key) setPicked(key);
  };
  const summary = {
    properties: [variant ? cap(variant) : null, shown !== 'default' ? cap(shown) : 'Rest'].filter(Boolean).join(' · '),
    accessibility: facts.length ? <Said tone={factTone} word={factTone === 'success' ? 'Passes' : 'Needs work'}>{`${factPass} of ${facts.length}`}</Said> : 'Reading',
    anatomy: String(anatomy.length || part.doc.tokens.length),
    quality: fixes.length ? <Said tone="attention" word="Needs work">{`${fixes.length} to fix`}</Said> : <Said tone="success" word="Healthy">None to fix</Said>,
    checks: rows.length ? <Said tone={checkTone} word={checkTone === 'success' ? 'Healthy' : checkTone === 'danger' ? 'Failing' : 'Needs work'}>{`${checkPass} of ${rows.length}`}</Said> : 'Reading',
    'use-it-for': String(useCount(part, docs, model)),
    'do-and-dont': String(docs.dont.length),
    'hand-off': '4',
    contract: 'from BELLA',
    changes: latest ? day(latest.date) : 'None',
    decisions: String(docs.decisions.length),
  };
  const notes = docs.a11y;
  const body = {
    properties: (
      <Flow gap={8} inset>
        {variants.length > 1 ? <Select label="Variant" value={variant} onChange={setVariant} options={variants.map((v) => ({ value: v, label: cap(v) }))} /> : null}
        {states.length ? <Select label="State" value={shown} onChange={setShown} options={states.map((x) => ({ value: x.id, label: x.label }))} /> : null}
        {props.length ? (
          <TextStack subtitle={props.filter((x) => (/\|/.test(x.values) || x.name === 'label') && x.name !== 'variant').map((x) => `${x.name}: ${x.name === 'label' ? label || x.value || 'none' : x.value ?? 'not set'}`).join(' · ')} />
        ) : !variants.length && !states.length ? <TextStack body="Not measured: its types were not read." /> : null}
      </Flow>
    ),
    accessibility: (
      <Flow as="ul" gap={0} aria-label="Accessibility: pick one to see it on the part">
        {facts.map((f, i) => (
          <PanelRow key={f.id} title={f.name} value={factValue(f)} tone={FACT_TONE[f.state]} word={f.word ?? FACT_WORD[f.state]} selected={row === `a11y:${f.id}`} onClick={() => pickRow(`a11y:${f.id}`)} divider={i < facts.length - 1 || notes.length > 0} />
        ))}
        {notes.length ? <PanelRow title="Notes" value={notes.length} onClick={() => setPop('accessibility')} divider={false} /> : null}
      </Flow>
    ),
    anatomy: anatomy.length ? (
      <Flow as="ul" gap={0} aria-label="Anatomy: pick a piece to outline it on the part">
        {anatomy.map((x) => (
          <PanelRow key={x.key} title={x.title} tone={x.status === 'finding' ? 'attention' : 'success'} word={x.status === 'finding' ? 'Finding' : 'Passes'} selected={row === `anat:${x.key}`} onClick={() => pickRow(`anat:${x.key}`, x.key)} />
        ))}
        <PanelRow title="Every token" value={part.doc.tokens.length} onClick={() => setPop('anatomy')} divider={false} />
      </Flow>
    ) : (
      <Flow as="ul" gap={0} aria-label="Tokens">
        <PanelRow title="Every token" value={part.doc.tokens.length} onClick={() => setPop('anatomy')} divider={false} />
      </Flow>
    ),
    quality: fixes.length ? (
      <Flow as="ul" gap={0} aria-label="What to fix: each opens the fixes">
        {fixes.map((f, i) => (
          // TreeItem's item row (no icon, its needs-work dot at the end): the status row keeps its label to 60% for a value
          // beside it, so a fix wrapped after three words (2 Dec 2026); a fix has no value, so its words take the row
          <li key={f.id}>
            <TreeItem kind="item" showIcon={false} needsWork label={f.say} onClick={() => setPop('quality')} showDivider={i < fixes.length - 1} />
          </li>
        ))}
      </Flow>
    ) : (
      <Flow as="ul" gap={0} aria-label="Quality">
        <PanelRow title="Score" tone="success" word="Nothing to fix" onClick={() => setPop('quality')} divider={false} />
      </Flow>
    ),
    checks: (
      <Flow as="ul" gap={0} aria-label={`${part.name}'s checks`}>
        {rows.map((r, i) => (
          <PanelRow key={r.id} title={r.title} tone={r.tone} word={r.value ?? 'Not measured'} onClick={() => (setOpen(`check:${r.id}`), setPop('checks'))} divider={i < rows.length - 1} />
        ))}
      </Flow>
    ),
    'use-it-for': <UseItFor part={part} docs={docs} model={model} onPart={pick} />,
    'do-and-dont': <Flow inset><DoDont part={part} dont={docs.dont} variant={variant} label={label} /></Flow>,
    'hand-off': <HandOff part={part} detail={detail} docs={docs} props={props} measured={measured} picked={picked} onPick={setPicked} variant={variant} label={label} open={null} setOpen={(o) => (setOpen(o), setPop('hand-off'))} />,
    contract: <Flow inset><ContractCard key={part.name} name={part.name} bare /></Flow>,
    changes: history.length ? (
      <Flow as="ul" gap={0} aria-label={`${part.name}'s records, newest first`}>
        {history.slice(0, 5).map((r) => (
          <ListRow key={r.id} layout="stacked" title={day(r.date)} description={<Keyed text={r.title} names={names} />} onClick={() => (setOpen(`rec:${r.id}`), setPop('changes'))} divider />
        ))}
      </Flow>
    ) : (
      <TextStack body={`BELLA has no commits that touch ${part.name}.`} />
    ),
    decisions: <Flow inset><Decisions part={part} docs={docs} /></Flow>,
  };

  // the panel's head: the part's name and state, when it was checked, Open story and Ask BELLA (the mock's head). On a phone
  // the sheet's own title and status line carry the name and state, and the actions follow the sections
  const listButton = listOut ? <Button variant="secondary" size="md" icon="SidebarExpand" leadingIcon ariaExpanded={listOpen} onClick={() => setListOpen(true)}>Components</Button> : null;
  const head = (
    <Flow gap={8}>
      {phone ? null : <Heading tier="subsection" as="h2">{part.name}</Heading>}
      {phone ? null : <StatusDot tone={status.tone} label={status.text} showWash={false} />}
      <Flow direction="row" gap={4} align="center" grow="first">
        <TextStack subtitle={[model.version, figmaAge, checkedAt ? `checked ${checkedAt}` : null].filter(Boolean).join(' · ')} />
        <Button variant="tertiary" size="sm" iconOnly icon="RefreshDouble" ariaLabel="Check again" onClick={onCheckAgain} />
      </Flow>
      <Flow direction="row" gap={8} wrap>
        <Button variant="secondary" size="sm" icon="Storybook" leadingIcon onClick={() => setStoryOpen('story')}>Open story</Button>
        <Button variant="secondary" size="sm" ariaExpanded={askOpen} onClick={() => setAskOpen(!askOpen)}>Ask BELLA</Button>
        {phone ? listButton : null}
      </Flow>
      {askOpen ? <Input label="Ask BELLA" value={askText} onChange={setAskText} onSend={(t) => (onSearch(t), setAskText(''))} sendLabel="Ask" suggestion={detail ? questions(part, detail)[0] : undefined} /> : null}
      {thread}
    </Flow>
  );
  const sections = (
    <Flow gap={8} role="group" aria-label={`${part.name}: sections`}>
      {SECTIONS.map((x) => (
        <Disclosure
          key={x.id}
          id={`section-${x.id}`}
          outlined
          title={x.title}
          summary={summary[x.id]}
          open={openSet.has(x.id)}
          onToggle={(on) => toggle(x.id, on)}
          action={POPS.has(x.id) ? <Button variant="tertiary" size="md" iconOnly icon="Expand" ariaLabel={`Pop out ${x.title}`} onClick={() => setPop(x.id)} /> : undefined}
        >
          {body[x.id]}
        </Disclosure>
      ))}
    </Flow>
  );
  const panelBody = !detail || !studio.ready ? <EmptyState size="lane" {...markOf('⏳')} title={`Reading ${part.name}`} line="Fetching its checks, history and contrast pairs." /> : sections;

  // what the stage shows, in its top-left corner (the mock's "Primary · md · rest"): variant, size, state
  // the size by its name: a part whose default size is its md says md (Button: default and md are the one 44 size); a
  // part with no size prop says none
  const sizeProp = props.find((x) => x.name === 'size');
  const sizeValues = String(sizeProp?.values ?? '').match(/'([^']+)'/g)?.map((v) => v.slice(1, -1)) ?? [];
  const sizeNow = !sizeProp ? null : sizeProp.value && sizeProp.value !== 'default' ? sizeProp.value : sizeValues.includes('md') ? 'md' : null;
  const captionBits = [variant ? cap(variant) : null, sizeNow, shown === 'default' ? 'rest' : (states.find((x) => x.id === shown)?.label ?? shown).toLowerCase()].filter(Boolean);
  // the first word (what is shown, "Primary") in ink, the rest subtle, as the mock
  const caption = captionBits.length ? (
    <>
      <strong>{captionBits[0]}</strong>
      {captionBits.slice(1).map((b) => ` · ${b}`).join('')}
    </>
  ) : null;
  const appDark = document.documentElement.getAttribute('data-theme') === 'chip-dark';
  const dark = stageDark ?? appDark;
  // a pinch or a trackpad pinch on the stage zooms it, from the size drawn, following the fingers (no steps)
  const zoomBy = (f) => setZoom((z) => Math.max(25, Math.min(400, (z ?? scaleRef.current * 100) * f)));
  // a phone: light or dark and Fit on the stage itself, top right (her pick A, 25 Nov); zoom in and out by pinch and
  // trackpad, Mark up from the page row's pencil, so the sheet carries no tool row
  const stageTools = (
    <>
      <Tooltip label="Light or dark">
        <Button variant="secondary" iconOnly icon={dark ? 'HalfMoon' : 'SunLight'} ariaLabel="Light or dark" ariaPressed={dark} onClick={() => setStageDark(!dark === appDark ? null : !dark)} />
      </Tooltip>
      <Tooltip label="Fit">
        <Button variant="secondary" iconOnly icon="Expand" ariaLabel="Fit" onClick={() => setZoom(null)} />
      </Tooltip>
    </>
  );
  // the stage: the part's anatomy with its labels, or (an accessibility row picked) the part in that fact's view
  const stage = a11yMode && q ? (
    <A11yStage part={part} mode={a11yMode} facts={q.facts} variant={variant} label={label} renderPart={() => <LivePart part={part} variant={variant} label={label} state="default" bare />} sampled={isSampled(part.name)} onTouch={setTouch} />
  ) : (
    <StudioStage
      part={part}
      detail={detail}
      variant={variant}
      label={label}
      shown={shown}
      // one pick, shown the same in the legend chip, the pin and the tag (1 Dec: the chip said Shadow while the tag said Fill)
      picked={pickedPiece?.key ?? picked}
      compact={phone}
      onPick={(k) => {
        setPicked(k);
        setRow(`anat:${k}`);
        toggle('anatomy', true);
      }}
      onMeasured={setMeasured}
      onTouch={setTouch}
      zoom={zoom}
      onScale={setScaleNow}
      outline={pickedPiece ? outlineOf(pickedPiece, factPiece ? pickedFact : null) : null}
      caption={caption}
      tools={phone ? stageTools : null}
      onZoomBy={zoomBy}
    />
  );
  const tools = a11yMode || phone ? null : (
    <ToolColumn
      label={`${part.name}: view`}
      tools="stage"
      orientation={phone ? 'horizontal' : 'vertical'}
      // the readout sits inside the column (tools="stage"), on a phone in the row between Zoom in and Zoom out
      showZoom
      zoom={Math.round(scaleNow * 100)}
      onZoomChange={setZoom}
      onFit={() => setZoom(null)}
      dark={dark}
      onDarkChange={(d) => setStageDark(d === appDark ? null : d)}
      markUp={markOn}
      onMarkUpChange={(on) => window.dispatchEvent(new CustomEvent('chip:markup', { detail: { open: on } }))}
    />
  );
  // the part in the look the toggle picked: BELLA's Chip theme set on the stage alone (a theme scope, not a restyle)
  // always the same box, so the stage keeps its size whichever look is on; the theme attribute only once she picks one
  const themed = (node) => <Flow fill data-theme={stageDark == null ? undefined : dark ? 'chip-dark' : 'chip-light'} style={{ alignSelf: 'stretch' }}>{node}</Flow>;
  const strip = states.length ? (
    <Strip
      title={`${part.name} · states`}
      label="state"
      items={states}
      current={shown}
      onPick={setShown}
      render={(st, on, go) => <StateThumb part={part} variant={variant} label={label} state={st} selected={on} onPick={go} />}
    />
  ) : part.stateNames.length ? (
    // never other components (her bug, 22 Nov): a part whose states cannot be drawn lists the states its contract names
    <Strip
      title={`${part.name} · states`}
      label="state"
      items={part.stateNames.map((n) => ({ id: n, label: n }))}
      current={null}
      onPick={noop}
      render={(st) => (
        <VariantTile label={st.label}>
          <TextStack subtitle="Drawn in its story, not here yet" />
        </VariantTile>
      )}
    />
  ) : (
    // a part with no states of its own says so (23 Nov, on Card: "not sure Card has states"), never a blank strip
    <Flow gap={8} role="group" aria-label={`${part.name} · states: none of its own`} data-states-empty="">
      <SectionHead title={`${part.name} · states`} titleLevel={3} />
      <EmptyState size="lane" {...markOf('🤷‍♀️')} title="No states of its own" line={`${part.name} has no hover, focus or pressed state; it takes its children's.`} />
    </Flow>
  );
  // the centre: the tools fixed beside the stage, the stage taking the spare room, the states strip below. On a phone the
  // stage comes first, all of it, with its legend, then the strip (also the Properties section's State)
  const centre = phone ? (
    <Flow gap={16}>
      {/* the stage's own tools sit on it, top right (her pick A), so the sheet's rows start right under its state line */}
      <Flow gap={8} id="phone-stage">
        {themed(stage)}
      </Flow>
      {strip}
    </Flow>
  ) : (
    <Flow gap={16} grow="last">
      {listOut ? <Flow direction="row">{listButton}</Flow> : null}
      <Flow gap={16} grow="first">
        <Flow direction="row" gap={8} grow="last" align="start">
          {tools ?? <span />}
          {themed(stage)}
        </Flow>
        {strip}
      </Flow>
    </Flow>
  );

  const popTitle = SECTIONS.find((x) => x.id === pop)?.title;
  const popBody = {
    properties: <HandOff part={part} detail={detail} docs={docs} props={props} measured={measured} picked={picked} onPick={setPicked} variant={variant} label={label} open="props" setOpen={noop} />,
    accessibility: (
      <Flow gap={16} inset>
        <QualityPanel q={q} part={part} mode="all" pick={pickedFact?.id ?? null} view="facts" />
        <Card>
          <Flow gap={8}>
            <SectionHead title="Notes" titleLevel={3} number={notes.length} words="from its contract" />
            <Flow as="ul" gap={0} aria-label="Accessibility, measured">
              {touch ? <ListRow layout="inline" title="Touch target" description={`${touch.w} × ${touch.h} px`} valueLabel={<StatusDot tone={touch.w >= 44 && touch.h >= 44 ? 'success' : 'danger'} label={touch.w >= 44 && touch.h >= 44 ? 'Clears 44' : 'Under 44'} />} divider /> : null}
              {part.states.length ? <ListRow layout="stacked" title="States" description={part.states.map((x) => x.label).join(' · ')} divider /> : null}
            </Flow>
            {notes.length ? (
              <Flow as="ul" gap={8} bullets aria-label="Accessibility notes">
                {notes.map((x) => (
                  <li key={x.title}>
                    <TextStack body={x.value ? `${x.title}: ${x.value}` : x.title} />
                  </li>
                ))}
              </Flow>
            ) : (
              <TextStack body="No accessibility notes in its contract." />
            )}
          </Flow>
        </Card>
      </Flow>
    ),
    anatomy: (
      <Flow gap={16} inset>
        {pickedPiece?.status === 'finding' ? <PartCard a={{ ...pickedPiece, detail: measured[pickedPiece.key]?.text ?? pickedPiece.token }} touch={touch} value={null} onFix={() => send([`finding-${pickedPiece.key}`])} /> : null}
        <HandOff part={part} detail={detail} docs={docs} props={props} measured={measured} picked={picked} onPick={(k) => (setPicked(k), setRow(`anat:${k}`))} variant={variant} label={label} open="tokens" setOpen={noop} />
      </Flow>
    ),
    quality: (
      <Flow gap={24} inset>
        <FixPanel part={part} fixes={fixes} chosen={chosen} setChosen={setChosen} target={target} setTarget={setTarget} onSend={() => send()} model={model} onPart={pick} open={open} setOpen={setOpen} figmaSays={figmaSays} onConnect={() => setKeyOpen(true)} />
        <QualityPanel q={q} part={part} mode="all" pick={null} view="score" />
      </Flow>
    ),
    checks: <Flow inset><ChecksPanel part={part} rows={rows} open={open} setOpen={setOpen} onStory={setStoryOpen} /></Flow>,
    'do-and-dont': <Flow inset><DoDont part={part} dont={docs.dont} variant={variant} label={label} /></Flow>,
    'hand-off': <Flow inset><HandOff part={part} detail={detail} docs={docs} props={props} measured={measured} picked={picked} onPick={setPicked} variant={variant} label={label} open={open} setOpen={setOpen} /></Flow>,
    contract: <Flow inset><ContractCard key={part.name} name={part.name} /></Flow>,
    changes: <Flow inset><HistoryPanel part={part} detail={detail} names={names} open={open} setOpen={setOpen} /></Flow>,
  };
  const popOut = (
    <Drawer open={Boolean(pop)} onClose={() => (setPop(null), setOpen(null))} side="right" size="lg" label={pop ? `${popTitle} · ${part.name}` : part.name}>
      {pop ? popBody[pop] : null}
    </Drawer>
  );

  if (view === 'fixes')
    return (
      <>
        <AllFixes model={model} onBack={() => setView(null)} />
        {menuSub ? createPortal(list(), menuSub) : null}
      </>
    );
  function list() {
    return <PartList model={model} query={query} setQuery={setQuery} filter={filter} current={part.id} onPick={pick} onFilter={onFilter} inMenu={!listOut} onAllFixes={() => (setView('fixes'), setListOpen(false))} />;
  }
  return (
    <>
      {storyOpen ? <StoryDrawer name={part.name} view={storyOpen} onClose={() => setStoryOpen(null)} /> : null}
      <FigmaKeyDrawer open={keyOpen} onClose={() => setKeyOpen(false)} onSaved={() => (readFigma(), onCheckAgain?.())} />
      {said ? (
        <Toasts>
          <Toast tone={said.tone} onClose={() => setSaid(null)}>
            {said.text}
          </Toast>
        </Toasts>
      ) : null}
      {phone ? (
        // a phone: the stage first, all of it in view, and the same panel as a half-height sheet over it (her pick A, 25
        // Nov: one pattern at every width, the Apple Maps sheet); Full makes it the whole screen, Close leaves one line
        <Flow gap={16}>
          {centre}
          {sheet ? null : (
            <ListRowGroup ariaLabel={`${part.name}: details`}>
              <ListRow layout="inline" title={part.name} statusDot={<StatusDot tone={status.tone} label={status.text} showLabel={false} />} description={status.text} trailing="NavArrowUp" onClick={() => setSheet('md')} />
            </ListRowGroup>
          )}
          {/* the sheet hangs off the document, not the page's scroll box, so the page under it still scrolls to its end */}
          {createPortal(
          <Drawer
            open={Boolean(sheet)}
            onClose={() => setSheet(null)}
            side="bottom"
            size="md"
            sheetTop={sheetTop ?? undefined}
            // as the approved picture: grabber, state line, sections (BELLA Drawer compactHead). The grabber closes the sheet
            // and the part's row at the foot opens it again; no Full, since the sheet's body scrolls to every section
            compactHead
            label={part.name}
            status={<StatusDot tone={status.tone} label={status.text} />}
          >
            <Flow gap={24} inset>
              {panelBody}
              {head}
            </Flow>
          </Drawer>,
          document.body,
          )}
          {/* room under the stage as tall as the open sheet, so every part of the stage can be scrolled above it */}
          {sheet ? <div aria-hidden="true" style={{ blockSize: sheetTop == null ? '50dvh' : `clamp(25dvh, calc(100dvh - ${sheetTop}px), calc(100dvh - var(--spacing-48)))` }} /> : null}
        </Flow>
      ) : (
        // the studio fills the window under the tabs; the stage column and the panel scroll on their own. fit="rest"
        // measures where the studio starts; fitKey has it measured again when what sits inside changes, never a remount
        // (that reloaded the story frame two or three times per part, 23 Nov)
        <Flow fit="rest" span={12} id="studio" fitKey={`${part.id}-${Boolean(detail)}-${studio.ready}-${Boolean(a11yMode)}`}>
          <Flow span={12} direction="row" gap={24} grow="first">
            {centre}
            <Flow panel as="aside" gap={16} aria-label={`${part.name}: inspect`}>
              {head}
              {panelBody}
            </Flow>
          </Flow>
        </Flow>
      )}
      {popOut}
      {menuSub ? createPortal(list(), menuSub) : null}
      {listOut ? (
        <Drawer open={listOpen} onClose={() => setListOpen(false)} label="Components" side={phone ? 'bottom' : 'left'}>
          <Flow inset>{list()}</Flow>
        </Drawer>
      ) : null}
    </>
  );
}
