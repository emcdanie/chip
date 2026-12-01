// The accessibility views on the Quality tab's stage (Elleta, 22 Nov: "i want to see the touch target visually", "i think
// that the accessibility is too hidden"). Each view draws what the fact is about on the live part, measured as drawn:
//   Target    the part's real box as a see-through pink highlight, its size on the tag, the 44 px minimum dashed inside
//   Focus     the real focus ring (the part wears BELLA's own focus rules), with its width, offset and ratio
//   Contrast  the two colours the label sits on, as swatches, with the ratio
//   Reader    the role, name and state as a screen reader says them
// The drawing is the part's own measured size, scaled by one factor (CSS zoom) so a 110 by 44 button is big enough to
// read; every label is BELLA's Tag at reading size and sits outside the zoom. Nothing is typed: sizes, colours and the
// ring come from the part as drawn, the numbers from qualityModel's facts.
//
// Target is BELLA's AnatomyHighlight in its pink tone, with the 44 minimum dashed inside (1 Dec 2026).
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import Stage from '@bella/components/Stage/Stage';
import Tag from '@bella/components/Tag/Tag';
import TextStack from '@bella/components/TextStack/TextStack';
import StatusDot from '@bella/components/StatusDot/StatusDot';
import Swatch from '@bella/components/Swatch/Swatch';
import ListRow, { ListRowGroup } from '@bella/components/ListRow/ListRow';
import Flow from '../templates/Flow.jsx';
import { forceAttr, installForcedStates } from '../forcedStates.js';

const PAD = 24; // room each side of the part
const PADY = 48; // room above the part for the touch target's tag on its edge (32 tall; 64 on two lines, PADY2)
const PADY2 = 80;
const MIN = 44;
const TAG = 300; // the touch target's tag, about 300 wide: the drawing is at least that wide, so the tag stays inside it
const SPAD = 48; // a story part's frame: room for the tag above it

/** The wcag ratio of two #rrggbb colours. */
const lum = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const ratioOf = (a, b) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
const hexOf = (c) => {
  const m = String(c).match(/rgba?\(([^)]+)\)/);
  if (!m) return null;
  const [r, g, b, al = 1] = m[1].split(/[ ,/]+/).filter(Boolean).map(Number);
  return al === 0 ? null : `#${[r, g, b].map((x) => Math.round(x).toString(16).padStart(2, '0')).join('')}`;
};
/** The colour a part's label sits on: its own fill (first gradient layer, else the colour), else the nearest parent's. */
const styleOf = (e, pseudo) => (e.ownerDocument?.defaultView ?? window).getComputedStyle(e, pseudo);
const fillOf = (el) => {
  for (let e = el; e; e = e.parentElement) {
    const cs = styleOf(e);
    const layer = (cs.backgroundImage.match(/rgba?\([^)]*\)/g) ?? []).map(hexOf).find(Boolean);
    const h = layer ?? hexOf(cs.backgroundColor);
    if (h) return h;
  }
  return null;
};
/** The name a screen reader says: aria-label, else its words once (a part that repeats them for a reader is read once). */
const nameOf = (el) => {
  const t = (el.getAttribute('aria-label') || el.textContent || '').replace(/\s+/g, ' ').trim();
  const twice = t.match(/^(.+?)\s?\1$/);
  return twice ? twice[1] : t;
};
const num = (v) => Math.round((parseFloat(v) || 0) * 10) / 10;

/** A part drawn from its story sits in BELLA's Storybook frame (same origin, /storybook/): the part there, or null until
 *  the story has drawn. Lets the Target, Focus, Contrast and Reader views and the touch target measure the real part
 *  instead of the frame's controls (b326835 measured the width switch, so BarChart "passed" at 53 by 44). */
export function storyPart(container) {
  const f = container?.querySelector('[data-story-sample] iframe');
  if (!f) return null;
  try {
    const root = f.contentDocument?.querySelector('#storybook-root');
    return root?.querySelector('[data-bella-component]') ?? root?.firstElementChild ?? null;
  } catch {
    return null;
  }
}
/** Calls back when a story frame inside the container loads and again while its story draws. */
export function onStoryDrawn(container, cb) {
  const f = container?.querySelector('[data-story-sample] iframe');
  if (!f) return () => {};
  f.addEventListener('load', cb);
  const t = [600, 1500, 3000].map((ms) => setTimeout(cb, ms));
  return () => (f.removeEventListener('load', cb), t.forEach(clearTimeout));
}
/** The element a touch target is read from: the part itself when it is the control, else its first control. */
export const controlOf = (el) => (!el ? null : el.matches('button, a[href], input, select, textarea, [role="button"], [role="tab"], [role="switch"], [role="checkbox"]') ? el : el.querySelector('button, a[href], input, select, textarea, [role="button"], [role="tab"], [role="switch"], [role="checkbox"]'));
/** A control's touch target, unscaled: its own box or its hit area (::before, ::after), whichever is larger. */
export function touchOf(el) {
  if (!el) return null;
  const px = (v) => (/px$/.test(v) ? parseFloat(v) : 0);
  const hit = ['::before', '::after'].map((p) => styleOf(el, p)).filter((c) => c.position === 'absolute');
  return { w: Math.round(Math.max(el.offsetWidth, ...hit.map((c) => px(c.width)))), h: Math.round(Math.max(el.offsetHeight, ...hit.map((c) => px(c.height)))) };
}

/** The part drawn at one factor, measured as drawn: its real size, its colours, its ring. */
function usePartMeasure(id, k, deps, sampled, onTouch) {
  const [m, setM] = useState(null);
  useLayoutEffect(() => {
    const holder = document.getElementById(id);
    const read = () => {
      // a story part: its own control when it has one (what the Touch target fact measures), so drawing and words agree
      const found = sampled ? storyPart(holder) : null;
      const el = sampled ? controlOf(found) ?? found : holder?.querySelector('[data-bella-component]');
      if (!el) return;
      if (sampled) onTouch?.(touchOf(controlOf(el))); // the story part's own control, so its Touch target fact is measured
      const r = el.getBoundingClientRect();
      const cs = styleOf(el);
      // a story part: where it sits in the holder (the frame's place plus the part's place inside the frame), unscaled
      const frame = sampled ? holder.querySelector('[data-story-sample] iframe').getBoundingClientRect() : null;
      const h0 = holder.getBoundingClientRect();
      // text colour: the first element with its own words, else the part
      const t = [el, ...el.querySelectorAll('*')].find((x) => [...x.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) ?? el;
      const fg = hexOf(styleOf(t).color);
      const bg = fillOf(t);
      const next = {
        w: num(r.width / k),
        h: num(r.height / k),
        fg,
        bg,
        ring: { w: num(cs.getPropertyValue('--focus-ring-width')), o: num(cs.getPropertyValue('--focus-ring-offset')) },
        tag: el.tagName.toLowerCase(),
        disabled: el.hasAttribute('disabled') || el.getAttribute('aria-disabled') === 'true',
        busy: el.getAttribute('aria-busy') === 'true',
        name: nameOf(el),
        role: el.getAttribute('role'),
        x: frame ? num(frame.left - h0.left + r.left) : null,
        y: frame ? num(frame.top - h0.top + r.top) : null,
      };
      setM((was) => (JSON.stringify(was) === JSON.stringify(next) ? was : next));
    };
    const t = [setTimeout(read, 0), setTimeout(read, 300), setTimeout(read, 800)];
    const off = sampled ? onStoryDrawn(holder, read) : () => {};
    return () => (t.forEach(clearTimeout), off());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, k, ...deps]);
  return m;
}

const at = (x, y, extra = {}) => ({ position: 'absolute', insetInlineStart: x, insetBlockStart: y, ...extra });

/** The touch target as BELLA's highlight in its pink accent (1 Dec 2026: "the touch target in pink and the overlay style"):
 *  a see-through pink over the part's real box, its tag on the edge saying the measured size, and the 44 by 44 minimum
 *  dashed inside. No measuring lines or size tags: the size and whether it clears 44 are said in words under the stage. */
// It is drawn by the Stage itself (Stage outline, tone pink), placed from the stage's centre: the part's box (x, y its
// top-left in the holder) against the holder's centre, the holder being the stage's one centred child.
function targetOutline({ w, h, k, x, y, holderW, holderH, fit = false }) {
  const W = w * k;
  const H = h * k;
  return { tone: 'pink', label: `Touch target · ${Math.round(w)} × ${Math.round(h)} px`, x: x + W / 2 - holderW / 2, y: y + H / 2 - holderH / 2, width: W, height: H, minimum: { width: MIN * k, height: MIN * k }, fitTag: fit };
}

/** One view of the part on its stage: the live part at one factor with the view's own drawing and words. */
export default function A11yStage({ part, mode, facts, variant, label, renderPart, sampled = false, onTouch }) {
  const id = useId();
  const [k, setK] = useState(1);
  const [room, setRoom] = useState(null); // the stage's inner width, so the drawing never runs past it
  const holder = useRef(null);
  useEffect(() => installForcedStates(), []);
  useLayoutEffect(() => {
    const el = holder.current?.closest('[data-bella-component="stage"]') ?? holder.current?.parentElement;
    if (!el) return undefined;
    const read = () => setRoom(Math.floor(el.clientWidth));
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const m = usePartMeasure(id, sampled ? 1 : k, [part.id, variant, label, mode, room], sampled, onTouch);
  // a story part's frame is its own document: it gets BELLA's forced states too, so Focus shows the real ring
  useEffect(() => {
    if (!sampled) return undefined;
    const holder = document.getElementById(id);
    return onStoryDrawn(holder, () => {
      const doc = holder?.querySelector('[data-story-sample] iframe')?.contentDocument;
      if (doc?.head) installForcedStates(doc);
    });
  }, [sampled, id, part.id]);
  // one factor so the part reads: its box about 240 wide, never under half or over three times its size
  useEffect(() => {
    if (!m || sampled) return;
    // about 240 wide, never past the room the stage has (its sides keep PAD each for the dimension labels)
    const fit = room ? (room - 2 * PAD - 16) / Math.max(m.w, MIN) : 3;
    const next = Math.min(3, Math.max(0.4, Math.round(Math.min(240 / Math.max(m.w, MIN), fit) * 10) / 10));
    setK((was) => (was === next ? was : next));
  }, [m?.w, m?.h, room]); // eslint-disable-line react-hooks/exhaustive-deps
  // the focus view wears BELLA's own focus rules on the part
  useLayoutEffect(() => {
    const found = sampled ? storyPart(document.getElementById(id)) : null;
    const el = sampled ? controlOf(found) ?? found : document.getElementById(id)?.querySelector('[data-bella-component]');
    if (!el) return;
    for (const a of ['data-force-hover', 'data-force-focus', 'data-force-active']) el.removeAttribute(a);
    const f = mode === 'focus' ? forceAttr('focus') : null;
    if (f) el.setAttribute(f[0], f[1]);
  });
  const fact = (key) => facts?.find((f) => f.id === key);
  const kk = sampled ? 1 : k;
  const W = (m?.w ?? MIN) * kk;
  const H = (m?.h ?? MIN) * kk;
  // a story part is drawn by its frame at the stage's width (no zoom), so the holder takes the room and the frame's height
  const wide = sampled ? Math.max(0, (room ?? 0) - 16) : Math.max(W, MIN * k, mode === 'target' ? Math.min(TAG, Math.max(0, (room ?? TAG) - 2 * PAD - 16)) : 0) + PAD * 2;
  // a stage too narrow for the whole tag beside the part: the tag wraps to the part's width, with room for two lines
  const fit = mode === 'target' && (room ?? TAG) - 2 * PAD - 16 < TAG;
  const top = fit ? PADY2 : PADY;
  const tall = sampled ? undefined : Math.max(H, MIN * k) + top + PADY;
  const target = mode !== 'target' || !m ? null : sampled ? (m.x != null && holder.current ? targetOutline({ w: m.w, h: m.h, k: 1, x: SPAD + m.x, y: SPAD + m.y, holderW: holder.current.offsetWidth, holderH: holder.current.offsetHeight, fit }) : null) : targetOutline({ w: m.w, h: m.h, k, x: PAD + (wide - 2 * PAD - W) / 2, y: top, holderW: wide, holderH: tall, fit });
  const ratio = m?.fg && m?.bg ? ratioOf(m.fg, m.bg) : null;
  const need = fact('contrast')?.target ?? 7;
  const f = fact('focus');
  return (
    <Flow gap={8} grow="first">
      <Stage label={`${part.name}: ${mode} view`} surface="card" markers={[]} scale={1} outline={target}>
        {sampled ? (
          <div ref={holder} style={{ position: 'relative', boxSizing: 'border-box', inlineSize: wide, padding: SPAD }}>
            <div id={id} style={{ position: 'relative' }}>{renderPart()}</div>
          </div>
        ) : (
          <div ref={holder} style={{ position: 'relative', inlineSize: wide, blockSize: tall }}>
            <div id={id} style={at(PAD + (wide - 2 * PAD - W) / 2, top, { inlineSize: W, blockSize: H, display: 'grid', placeItems: 'center' })}>
              <div style={{ zoom: k }}>{renderPart()}</div>
            </div>
          </div>
        )}
      </Stage>
      {sampled && !m ? <Tag variant="outline">Measuring the part in its story</Tag> : null}
      {mode === 'target' && m ? (
        <Flow direction="row" gap={8} align="center" wrap>
          <StatusDot tone={m.w < MIN || m.h < MIN ? 'danger' : 'success'} label={m.w < MIN || m.h < MIN ? 'Under' : 'Clears'} />
          <TextStack body={`${Math.round(m.w)} × ${Math.round(m.h)} px; the ${MIN} × ${MIN} minimum is dashed`} />
        </Flow>
      ) : null}
      {mode === 'focus' && m ? (
        <Flow direction="row" gap={8} wrap align="center">
          <Tag variant="outline">{m.ring.w ? `Ring ${m.ring.w} px wide` : 'Ring from BELLA'}</Tag>
          {m.ring.w ? <Tag variant="outline">{`${m.ring.o} px off the edge`}</Tag> : null}
          {f?.value ? <StatusDot tone={f.state === 'ok' ? 'success' : 'danger'} label={f.state === 'ok' ? 'Passes' : 'Too low'} /> : null}
          {f?.value ? <Tag tone="count">{`${Number(f.value).toFixed(2)}:1 of ${f.target}:1`}</Tag> : null}
        </Flow>
      ) : null}
      {mode === 'contrast' && m ? (
        <Flow direction="row" gap={16} wrap align="center">
          {m.fg ? <Swatch color={m.fg} name="Label" hex={m.fg} ratio={ratio ? `${ratio.toFixed(2)}:1` : undefined} /> : null}
          {m.bg ? <Swatch color={m.bg} name="Behind it" hex={m.bg} ratio={ratio ? `${ratio.toFixed(2)}:1` : undefined} /> : null}
          {ratio ? <Tag variant="line" tone={ratio >= need ? 'success' : 'danger'} showDot>{`${ratio.toFixed(2)}:1, needs ${need}:1`}</Tag> : <Tag variant="outline">Not measured: the part has no fill to read</Tag>}
        </Flow>
      ) : null}
      {/* words in the word slot (valueLabel, Lexend): Geist Mono is for numbers only (25 Nov: the role, name and state read
          as stray mono labels) */}
      {mode === 'reader' && m ? (
        <ListRowGroup ariaLabel="What a screen reader says">
          <ListRow layout="inline" title="Role" valueLabel={m.role ?? fact('role')?.value ?? m.tag} showDivider />
          <ListRow layout="inline" title="Name" valueLabel={m.name || 'None'} showDivider />
          <ListRow layout="inline" title="State" valueLabel={[m.disabled ? 'dimmed' : 'available', m.busy ? 'busy' : null].filter(Boolean).join(', ')} />
        </ListRowGroup>
      ) : null}
    </Flow>
  );
}
