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
  const fixedOf = (el) => {
    for (let p = el; p && p !== document.body; p = p.parentElement) {
      const pos = getComputedStyle(p).position;
      if (pos === 'fixed' || pos === 'sticky') return true;
      if (p.tagName === 'DIALOG' && p.open) return true;
    }
    return false;
  };
  const scrollsX = (p, s) => /auto|scroll/.test(s.overflowX) && p.scrollWidth > p.clientWidth + 1;
  const scrollsY = (p, s) => /auto|scroll/.test(s.overflowY) && p.scrollHeight > p.clientHeight + 1;
  // what of a box is seen: cut by every ancestor that hides overflow, except along an axis that ancestor scrolls (content
  // under a scroll is reached by scrolling, not cut); a fixed layer is also cut by the window
  const seenOf = (el, fixed) => {
    const r = el.getBoundingClientRect();
    const o = { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
    let hScroll = false;
    for (let p = el.parentElement; p && p !== document.documentElement; p = p.parentElement) {
      const s = getComputedStyle(p);
      if (s.overflowX === 'visible' && s.overflowY === 'visible') continue;
      const q = p.getBoundingClientRect();
      const sx = scrollsX(p, s), sy = scrollsY(p, s);
      if (sx) hScroll = true;
      if (!sx && s.overflowX !== 'visible') (o.left = Math.max(o.left, q.left)), (o.right = Math.min(o.right, q.right));
      if (!sy && s.overflowY !== 'visible') (o.top = Math.max(o.top, q.top)), (o.bottom = Math.min(o.bottom, q.bottom));
    }
    if (fixed) (o.left = Math.max(o.left, 0)), (o.right = Math.min(o.right, W)), (o.top = Math.max(o.top, 0)), (o.bottom = Math.min(o.bottom, H));
    return { seen: o.right - o.left > 1 && o.bottom - o.top > 1 ? o : null, hScroll };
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
