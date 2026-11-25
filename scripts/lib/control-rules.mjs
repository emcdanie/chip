// Rule (e) of the responsive check (25 Nov 2026, her words: "This toolbar is not working on responsive. I thought we were
// doing screen size checks"): a control (button, link, field, anything focusable) fails when it
//   - sits outside the window: past its left or right edge where nothing scrolls sideways, or, in a fixed or sticky
//     layer (a toolbar, a footer, a drawer), past its top or bottom edge,
//   - is cut: a box that hides overflow (and does not scroll that way) shows less than its whole self,
//   - covers a picture: it is drawn over an image, canvas or video, unless it is made to sit on the picture (a pin, marked
//     data-on-picture).
// controlFindings is pure, so it is tested without a browser (server/test/control-rules.test.mjs); collectControls runs in
// the page and hands it the boxes. Both are passed into the page as source, so neither may use anything outside itself.

/** The findings for one view: controls as collectControls returns them, W and H the window. */
export function controlFindings({ W, H, controls }) {
  const out = [];
  const px = (n) => Math.round(n);
  for (const c of controls) {
    const r = c.rect;
    const before = out.length;
    if (!c.hScroll) {
      if (r.right > W + 1) out.push(`e) ${c.label} sits ${px(r.right - W)}px past the window's right edge`);
      else if (r.left < -1) out.push(`e) ${c.label} sits ${px(-r.left)}px past the window's left edge`);
    }
    if (c.fixed) {
      if (r.bottom > H + 1) out.push(`e) ${c.label} sits ${px(r.bottom - H)}px below the window`);
      else if (r.top < -1) out.push(`e) ${c.label} sits ${px(-r.top)}px above the window`);
      else if (!c.seen) out.push(`e) ${c.label} is hidden by the box around it`);
    }
    if (c.seen && out.length === before) {
      const cutW = r.right - r.left - (c.seen.right - c.seen.left);
      const cutH = r.bottom - r.top - (c.seen.bottom - c.seen.top);
      if (cutW > 2 || cutH > 2) out.push(`e) ${c.label} is cut by ${px(Math.max(cutW, 0))} x ${px(Math.max(cutH, 0))}px`);
    }
    for (const p of c.over ?? []) if (p.onTop && p.dx > 4 && p.dy > 4 && !c.onPicture) out.push(`e) ${c.label} covers ${p.label} by ${px(p.dx)} x ${px(p.dy)}px`);
  }
  return out;
}

/** What of a box is seen through the boxes around it (inside out); pure, so it is tested without a browser. */
export function seenThrough(rect, chain, win = null) {
  const o = { ...rect };
  let reachX = false;
  let reachY = false;
  for (const a of chain) {
    if (a.scrollsX) reachX = true;
    else if (a.clipX && !reachX) (o.left = Math.max(o.left, a.rect.left)), (o.right = Math.min(o.right, a.rect.right));
    if (a.scrollsY) reachY = true;
    else if (a.clipY && !reachY) (o.top = Math.max(o.top, a.rect.top)), (o.bottom = Math.min(o.bottom, a.rect.bottom));
  }
  if (win) (o.left = Math.max(o.left, 0)), (o.right = Math.min(o.right, win.W)), (o.top = Math.max(o.top, 0)), (o.bottom = Math.min(o.bottom, win.H));
  return { seen: o.right - o.left > 1 && o.bottom - o.top > 1 ? o : null, hScroll: reachX };
}

/** Whether a control must be on screen, from its own box out (each { position, openDialog }): only a fixed layer or an open
 *  dialog; sticky is page content reached by scrolling. Pure, so it is tested without a browser. */
export function mustShow(steps) {
  return steps.some((s) => s.position === 'fixed' || s.openDialog);
}

/** Runs in the page: every visible control with its box, what of it is seen, its layer and the pictures it is drawn over. */
export function collectControls() {
  const W = innerWidth;
  const H = innerHeight;
  const sel = 'button, a[href], input:not([type="hidden"]), select, textarea, summary, [role="button"], [role="tab"], [role="slider"], [role="switch"], [role="checkbox"], [role="menuitem"], [tabindex]:not([tabindex="-1"])';
  const visible = (el) => {
    const s = getComputedStyle(el);
    if (s.visibility === 'hidden' || s.display === 'none' || parseFloat(s.opacity) === 0) return false;
    const r = el.getBoundingClientRect();
    // a screen-reader-only control (1px, clipped) is not drawn
    return r.width > 4 && r.height > 4 && !(s.clip && s.clip !== 'auto' && /rect\(0/.test(s.clip));
  };
  const hidden = (el) => el.closest('[aria-hidden="true"], [inert], details:not([open]) > :not(summary)');
  const label = (el) => `${el.tagName.toLowerCase()} "${(el.getAttribute('aria-label') || el.textContent || el.getAttribute('title') || '').trim().replace(/\s+/g, ' ').slice(0, 28)}"`;
  // a control that must be on screen: in a fixed layer or an open dialog. A sticky header lower down the page is reached by
  // scrolling (25 Nov: the audit table's sort buttons), so it counts as page content. Mirrors mustShow below.
  const fixedOf = (el) => {
    const steps = [];
    for (let p = el; p && p !== document.body; p = p.parentElement) steps.push({ position: getComputedStyle(p).position, openDialog: p.tagName === 'DIALOG' && p.open });
    return MUST_SHOW(steps);
  };
  // what of a box is seen, through the boxes around it from the inside out (each { rect, clipX, clipY, scrollsX, scrollsY }):
  // a box that hides overflow cuts it; once a box scrolls in an axis, the control is reachable by scrolling there, so
  // nothing further out cuts it in that axis (25 Nov: the Work board's cards below a lane's own scroll fold, inside a board
  // that hides its overflow, are scrolled to, not cut). A fixed layer is also cut by the window. Mirrors seenThrough below.
  const seenThrough = SEEN_THROUGH;
  const scrollsX = (p, s) => /auto|scroll/.test(s.overflowX) && p.scrollWidth > p.clientWidth + 1;
  const scrollsY = (p, s) => /auto|scroll/.test(s.overflowY) && p.scrollHeight > p.clientHeight + 1;
  // what of a box is seen: cut by every ancestor that hides overflow, except along an axis that ancestor scrolls (content
  // under a scroll is reached by scrolling, not cut); a fixed layer is also cut by the window
  const seenOf = (el, fixed) => {
    const r = el.getBoundingClientRect();
    const chain = [];
    for (let p = el.parentElement; p && p !== document.documentElement; p = p.parentElement) {
      const s = getComputedStyle(p);
      if (s.overflowX === 'visible' && s.overflowY === 'visible') continue;
      const q = p.getBoundingClientRect();
      chain.push({ rect: { left: q.left, right: q.right, top: q.top, bottom: q.bottom }, clipX: s.overflowX !== 'visible', clipY: s.overflowY !== 'visible', scrollsX: scrollsX(p, s), scrollsY: scrollsY(p, s) });
    }
    return seenThrough({ left: r.left, right: r.right, top: r.top, bottom: r.bottom }, chain, fixed ? { W, H } : null);
  };
  // the part of a picture that is drawn: cut by every box around it that hides or scrolls its overflow (a zoomed picture
  // in its stage is only the stage's window)
  const drawnOf = (el) => {
    const r = el.getBoundingClientRect();
    const o = { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
    for (let p = el.parentElement; p && p !== document.documentElement; p = p.parentElement) {
      const s = getComputedStyle(p);
      if (s.overflowX === 'visible' && s.overflowY === 'visible') continue;
      const q = p.getBoundingClientRect();
      (o.left = Math.max(o.left, q.left)), (o.right = Math.min(o.right, q.right)), (o.top = Math.max(o.top, q.top)), (o.bottom = Math.min(o.bottom, q.bottom));
    }
    return o;
  };
  const layerOf = (el) => {
    for (let p = el; p && p !== document.body; p = p.parentElement) {
      const pos = getComputedStyle(p).position;
      if (pos === 'fixed' || pos === 'sticky' || (p.tagName === 'DIALOG' && p.open)) return p;
    }
    return null;
  };
  const pictures = [...document.querySelectorAll('img, canvas, video, svg[role="img"]')]
    .filter((p) => visible(p) && !hidden(p))
    .map((p) => ({ el: p, r: drawnOf(p), layer: layerOf(p), label: `${p.tagName.toLowerCase()} "${(p.getAttribute('alt') || p.getAttribute('aria-label') || '').slice(0, 24)}"` }))
    .filter((p) => p.r.right - p.r.left >= 48 && p.r.bottom - p.r.top >= 48);
  const controls = [];
  for (const el of document.querySelectorAll(sel)) {
    if (!visible(el) || hidden(el)) continue;
    // a control inside another control is measured as part of it
    if (el.parentElement?.closest(sel)) continue;
    const fixed = fixedOf(el);
    const { seen, hScroll } = seenOf(el, fixed);
    const r = el.getBoundingClientRect();
    const rect = { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
    const over = [];
    if (seen) {
      const mine = layerOf(el);
      for (const p of pictures) {
        if (el.contains(p.el) || p.el.contains(el)) continue;
        // a header, footer or drawer is made to sit over the page scrolling under it: only a picture in its own layer counts
        if (mine && mine !== p.layer && !mine.contains(p.el)) continue;
        const dx = Math.min(seen.right, p.r.right) - Math.max(seen.left, p.r.left);
        const dy = Math.min(seen.bottom, p.r.bottom) - Math.max(seen.top, p.r.top);
        if (dx <= 4 || dy <= 4) continue;
        const cx = Math.max(seen.left, p.r.left) + dx / 2, cy = Math.max(seen.top, p.r.top) + dy / 2;
        if (cx < 0 || cy < 0 || cx > W || cy > H) continue;
        const hit = document.elementFromPoint(cx, cy);
        over.push({ label: p.label, dx, dy, onTop: !!hit && el.contains(hit) });
      }
    }
    controls.push({ label: label(el), rect, seen, fixed, hScroll, onPicture: !!el.closest('[data-on-picture]'), over });
    if (controls.length > 600) break;
  }
  return { W, H, controls };
}

/** The page-side source of rule (e): the collector with seenThrough set in, then the rule over what it collects. */
export const controlsSource = () => `(${controlFindings.toString()})((${collectControls.toString().replace('SEEN_THROUGH', `(${seenThrough.toString()})`).replace('MUST_SHOW', `(${mustShow.toString()})`)})())`;
