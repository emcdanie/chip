// Rule (f) of the responsive check (25 Nov 2026: at 768 and 685 the Needs you footer's helper line was squeezed to one
// letter a line and the check passed 120 of 120): a piece of text fails when its box is narrower than its longest word,
// or when it wraps to three or more lines of three characters or fewer. squeezedText is pure, so it is tested without a
// browser (server/test/text-rules.test.mjs); textSource() is what the page runs, at every width the check runs.

/** The finding for one piece of text, or null (3% and 2px allowed for canvas and layout measuring a word apart). lines: its drawn line count; boxWidth: its box's width; longestWordWidth:
 *  the drawn width of its longest word of four letters or more (0 when it has none). */
export function squeezedText({ label, text, lines, boxWidth, longestWordWidth }) {
  const chars = String(text ?? '').replace(/\s+/g, '').length;
  if (lines >= 3 && chars / lines <= 3) return `f) ${label} wraps letter by letter: ${chars} characters on ${lines} lines`;
  if (longestWordWidth > 0 && boxWidth * 1.03 + 2 < longestWordWidth) return `f) ${label} is ${Math.round(boxWidth)}px wide, narrower than its longest word (${Math.round(longestWordWidth)}px)`;
  return null;
}

/** Runs in the page: every drawn piece of text, measured; returns the findings. */
export function collectText() {
  const out = [];
  const ctx = document.createElement('canvas').getContext('2d');
  const label = (el) => `${el.tagName.toLowerCase()} "${(el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 28)}"`;
  const visible = (el) => {
    const s = getComputedStyle(el);
    if (s.visibility === 'hidden' || s.display === 'none' || parseFloat(s.opacity) === 0) return false;
    const r = el.getBoundingClientRect();
    // a squeezed box can report no width at all while its letters spill down (685 wide, 25 Nov): only its height counts
    return r.height > 2 && r.bottom > 0 && r.top < innerHeight;
  };
  // the inside of a closed <details> is not drawn, though the browser still reports boxes for it (the audit charts behind
  // Details at 320 read as wrapped while shut)
  const closed = (el) => { for (let d = el.closest('details'); d; d = d.parentElement?.closest('details')) if (!d.open && !el.closest('summary')) return true; return false; };
  for (const el of document.querySelectorAll('body *')) {
    if (closed(el)) continue;
    if (el.children.length || !el.textContent.trim() || el.closest('script,style,svg,[aria-hidden="true"]') || !visible(el)) continue;
    const s = getComputedStyle(el);
    // screen-reader-only text (1px, clipped) is never drawn
    if (/inset\(50%\)/.test(s.clipPath) || (s.position === 'absolute' && el.getBoundingClientRect().height <= 2)) continue;
    const range = document.createRange();
    range.selectNodeContents(el);
    const tops = new Set([...range.getClientRects()].filter((q) => q.width > 0).map((q) => Math.round(q.top)));
    ctx.font = `${s.fontStyle} ${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
    // headings set tighter tracking: measure the word as drawn
    ctx.letterSpacing = s.letterSpacing === 'normal' ? '0px' : s.letterSpacing;
    const words = el.textContent.match(/[A-Za-z]{4,}/g) ?? [];
    const longest = words.reduce((m, w) => Math.max(m, ctx.measureText(w).width), 0);
    const box = el.getBoundingClientRect().width - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight);
    const f = SQUEEZED({ label: label(el), text: el.textContent, lines: tops.size, boxWidth: box, longestWordWidth: longest });
    if (f) out.push(f);
    if (out.length > 12) break;
  }
  return out;
}

export const textSource = () => `(${collectText.toString().replace('SQUEEZED', `(${squeezedText.toString()})`)})()`;
