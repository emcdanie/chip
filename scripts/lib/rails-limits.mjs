// The two rules behind the section-length and toast-position checks, as plain functions so node:test can prove them
// without a browser.
//
// "Sections are short by default" (CLAUDE.md, Lists and tables, 25 Nov): a section or component block never runs past
// one screen at 1440 (and at 320) before its first fold, and leaves no empty space under its last content bigger than the
// gap between groups. The rule names no pixel number, so the limits used are: height at most the window's height
// (1440 x 900 and 320 x 720), and dead space at most 24px, the card rule's number (card-align-check rule b).
// "Notifications sit at the top" (same file, Navigation, 25 Nov): toasts at the top centre on every page, never at the
// bottom, never in a corner, never over the content they refer to.

export const VIEWPORTS = [{ width: 1440, height: 900 }, { width: 320, height: 720 }];
export const DEAD_SPACE_MAX = 24;

/** Judge one measured section. Returns the failures (empty when it passes). */
export function judgeSection({ height, deadBelow }, viewport) {
  const out = [];
  if (height > viewport.height) out.push(`runs ${Math.round(height)}px, past one screen (${viewport.height}px at ${viewport.width}); use a compact table, an accordion or Show 10 more`);
  if (deadBelow > DEAD_SPACE_MAX) out.push(`${Math.round(deadBelow)}px empty under its last content (limit ${DEAD_SPACE_MAX}px)`);
  return out;
}

const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

/** Placement of every toast or notification box a stylesheet defines: { selector, vertical, horizontal }. */
export function cssToastPlacements(css) {
  const out = [];
  for (const [, selector, body] of stripComments(css).matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (!/toast|notification/i.test(selector) || !/position\s*:\s*(fixed|absolute)/.test(body)) continue;
    const has = (re) => re.test(body);
    const bottom = has(/(^|[;\s])(bottom|inset-block-end)\s*:/);
    const top = has(/(^|[;\s])(top|inset-block-start)\s*:/);
    const left = has(/(^|[;\s])(left|inset-inline-start)\s*:\s*(?!50%)\S/);
    const right = has(/(^|[;\s])(right|inset-inline-end)\s*:/);
    const centred = has(/(left|inset-inline-start)\s*:\s*50%/) && has(/translateX\(\s*-50%\s*\)/) || has(/margin(-inline)?\s*:\s*[^;]*auto/);
    out.push({
      selector: selector.trim(),
      vertical: bottom ? 'bottom' : top ? 'top' : 'unset',
      horizontal: left || right ? 'corner' : centred ? 'centre' : 'unset',
    });
  }
  return out;
}

/** Inline placements: an element whose className names a toast and whose style puts it at the bottom or in a corner. */
export function jsxToastPlacements(jsx) {
  const out = [];
  for (const [line] of stripComments(jsx).matchAll(/^.*className=["'{`][^\n]*toast[^\n]*style=\{\{[^\n]*$/gim)) {
    if (/\b(bottom|insetBlockEnd)\s*:/.test(line)) out.push({ selector: line.trim().slice(0, 80), vertical: 'bottom', horizontal: 'unset' });
    else if (/\b(left|right|insetInlineEnd)\s*:/.test(line)) out.push({ selector: line.trim().slice(0, 80), vertical: 'unset', horizontal: 'corner' });
  }
  return out;
}

/** Failures for a list of placements (her rule, 25 Nov: toasts are centred; top centre from 768, bottom centre on a
 * phone). A selector scoped to the phone ([data-place='phone']) must sit at the bottom, centred; every other one at
 * the top, centred; and the phone placement must exist, so a phone toast is never left at the top by accident. */
export function judgeToastPlacements(placements) {
  const out = [];
  const isPhone = (p) => /\[data-place=['"]?phone['"]?\]/.test(p.selector);
  for (const p of placements) {
    const want = isPhone(p) ? 'bottom' : 'top';
    const where = isPhone(p) ? 'on a phone toasts sit at the bottom centre' : 'from 768 toasts sit at the top centre';
    if (p.vertical !== want) out.push(`${p.selector}: ${p.vertical === 'unset' ? `no ${want} placement` : `placed at the ${p.vertical}`}; ${where}`);
    if (p.horizontal === 'corner') out.push(`${p.selector}: placed in a corner; ${where}`);
  }
  if (placements.some((p) => !isPhone(p)) && !placements.some(isPhone)) out.push("no phone placement ([data-place='phone']): on a phone toasts sit at the bottom centre");
  return out;
}

/** Browser half: a measured toast rect against the window, the work area's centre and an open drawer. */
export function judgeToastRect({ rect, viewport, drawer, drawerParts }) {
  const out = [];
  const phone = viewport.width < 768;
  const hit = (r) => r && rect.left < r.right && rect.right > r.left && rect.top < r.bottom && rect.bottom > r.top;
  if (!phone && rect.top > viewport.height * 0.25) out.push(`toast top is ${Math.round(rect.top)}px down a ${viewport.height}px window; from 768 it belongs at the top`);
  if (phone && rect.bottom < viewport.height * 0.75) out.push(`toast foot is ${Math.round(rect.bottom)}px down a ${viewport.height}px window; on a phone it belongs at the bottom`);
  // centred on the window, or on the free space beside an open drawer
  const covers = drawer && drawer.right - drawer.left >= viewport.width * 0.9;
  const [l, r] = drawer && !covers && !phone ? (drawer.left > viewport.width - drawer.right ? [0, drawer.left] : [drawer.right, viewport.width]) : [0, viewport.width];
  const mid = rect.left + rect.width / 2;
  if (Math.abs(mid - (l + r) / 2) > (r - l) * 0.3) out.push('toast is not centred');
  if (rect.left < 0 || rect.right > viewport.width) out.push('toast runs off the window');
  // a drawer that leaves room is never covered; one that covers the screen (a phone) keeps its title row and buttons clear
  if (drawer && !covers && hit(drawer)) out.push('toast overlaps the open drawer');
  if (drawer && covers) for (const [name, part] of Object.entries(drawerParts ?? {})) if (hit(part)) out.push(`toast covers the drawer's ${name}`);
  return out;
}
