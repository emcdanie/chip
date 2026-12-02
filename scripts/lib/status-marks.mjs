// One status mark: BELLA's StatusDot and its word (her review, 24 Nov, CHIP CLAUDE.md READ FIRST). Shared by the
// commit guard (source lines) and the drawer checks (what a drawer draws, in every state the check opens).
// 25 Nov: the guard only knew statusBar, StatusSquare, StatusPill and glyphs, and no check looked inside a drawer,
// so every plan drawer's Step showed its state as an outlined Tag ("Done", "Now", "Left") and nothing failed.

// Words that say where a thing is. A Tag holding one is a state mark (the dot and the word say it instead).
export const STATE_WORDS = [
  'done', 'now', 'left', 'next', 'running', 'working', 'failed', 'failing', 'passed', 'passing', 'healthy', 'needs work',
  'waiting', 'waiting on you', 'queued', 'paused', 'stopped', 'merged', 'made', 'kept', 'landed', 'shipped', 'blocked',
  'ok', 'fail', 'pass', 'error', 'ready', 'in progress', 'not started', 'skipped', 'pending', 'current', 'complete', 'completed',
];
const STATE_RE = new RegExp(`^(?:${STATE_WORDS.map((w) => w.replace(/ /g, '\\s+')).join('|')})$`, 'i');
export const isStateWord = (text) => STATE_RE.test(String(text ?? '').replace(/[·.:!]+$/, '').trim());

// Glyphs that are shapes, not words: diamonds and squares.
export const GLYPHS = /[◆◇◈■□▪▫◼◻⬥⬦⬛⬜]/;

/* ---------- source lines (the commit guard) ---------- */
// A source line that draws a state mark other than StatusDot. Returns the reason, or null.
//   Step's tag slot given a Tag or StatusPill (Step draws the word as a StatusDot itself since 25 Nov: pass the word)
//   a Tag with a dot (showDot): a second dot that is not the status dot
//   a Tag whose tone follows a state (tone={x === 'done' ? ...}, tone={STATUS_TONE[...]}, tone={ok ? ...}); a Lane Tag
//   in its lane colour (LANE_TAG) names a place on the board, not a state, and passes
//   a Tag whose literal text is a state word (<Tag ...>Done</Tag>)
export function sourceMark(line) {
  if (/<Step\b/.test(line) && /\btag=\{[^}]*?<(?:Tag|StatusPill)\b/.test(line)) return "a Tag in Step's tag slot: pass the word, Step draws the status dot";
  const tags = [...line.matchAll(/<Tag\b([^>]*)>([^<{]*)/g)];
  for (const [, attrs, text] of tags) {
    if (/\bshowDot\b(?!=\{false\})/.test(attrs)) return 'a Tag with a dot: use StatusDot and its word';
    const tone = /\btone=\{([^}]*)\}/.exec(attrs)?.[1] ?? '';
    if (/\b(?:status|state|st|ok|pass|passed|fail|failed|done|level)\b|_TONE\b|[^?]\?[^?.]/.test(tone) && !/count/.test(tone)) return 'a Tag whose colour follows a state: use StatusDot and its word';
    if (!/\bcount=/.test(attrs) && isStateWord(text)) return `a Tag that says a state ("${text.trim()}"): use StatusDot and its word`;
  }
  return null;
}

/* ---------- what a drawer draws (run in the page; no imports, no closures) ---------- */
// Collects, inside `root` (default: the open BELLA Drawer), every element that could be a state mark, as plain data
// for judgeMarks. Pass it to page.evaluate as is.
export function collectMarks(rootSel) {
  const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; };
  const root = rootSel
    ? document.querySelector(rootSel)
    : [...document.querySelectorAll('dialog[open][data-bella-component="drawer"]')].filter(vis).at(-1);
  if (!root) return null;
  const comp = (e) => e.closest('[data-bella-component]')?.getAttribute('data-bella-component') ?? null;
  const inside = (e) => [...new Set([...(function* up(x) { while (x && x !== root) { const c = x.getAttribute?.('data-bella-component'); if (c) yield c; x = x.parentElement; } })(e)])];
  const text = (e) => (e.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 60);
  const px = (v) => parseFloat(v) || 0;
  const clear = (c) => !c || c === 'transparent' || /rgba\([^)]*,\s*0\)$/.test(c);
  const out = [];
  for (const e of root.querySelectorAll('*')) {
    if (!vis(e) || e.closest('svg')) continue;
    const own = e.getAttribute('data-bella-component');
    const r = e.getBoundingClientRect();
    const cs = getComputedStyle(e);
    const base = { component: own ?? comp(e.parentElement ?? e), within: inside(e.parentElement ?? e), text: text(e), w: Math.round(r.width), h: Math.round(r.height) };
    if (own === 'tag') out.push({ ...base, kind: 'tag', component: 'tag', inStep: Boolean(e.closest('[data-bella-component="step"]')), hasDot: [...e.children].some((c) => !text(c) && c.getAttribute('aria-hidden') === 'true') });
    else if (own === 'status-pill' || own === 'status-square') out.push({ ...base, kind: own });
    const glyph = [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join('');
    if (/[◆◇◈■□▪▫◼◻⬥⬦⬛⬜]/.test(glyph)) out.push({ ...base, kind: 'glyph', text: glyph.trim().slice(0, 20) });
    // a coloured bar down the left edge of a box with content: a border, an inset shadow, or a ::before strip
    const bl = px(cs.borderLeftWidth);
    const others = Math.max(px(cs.borderTopWidth), px(cs.borderRightWidth), px(cs.borderBottomWidth));
    if (bl >= 2 && bl > others && !clear(cs.borderLeftColor) && cs.borderLeftStyle !== 'none' && r.width >= 48 && r.height >= 24 && text(e)) out.push({ ...base, kind: 'left-bar', how: `border-left ${bl}px` });
    const sh = /inset\s+(\d+(?:\.\d+)?)px\s+0(?:px)?\s+0(?:px)?\s+0(?:px)?|(?:rgba?\([^)]*\)|#\w+)\s+(\d+(?:\.\d+)?)px\s+0(?:px)?\s+0(?:px)?\s+0(?:px)?\s+inset/.exec(cs.boxShadow);
    const sx = sh ? px(sh[1] ?? sh[2]) : 0;
    if (sx >= 2 && r.width >= 48 && r.height >= 24 && text(e)) out.push({ ...base, kind: 'left-bar', how: `inset shadow ${sx}px` });
    const be = getComputedStyle(e, '::before');
    if (be.content && be.content !== 'none' && !clear(be.backgroundColor) && px(be.width) >= 2 && px(be.width) <= 8 && px(be.height) >= 12 && (be.left === '0px' || be.insetInlineStart === '0px') && r.width >= 48 && text(e)) out.push({ ...base, kind: 'left-bar', how: `::before ${px(be.width)}px` });
    // a small solid shape with no words: a square, or a square turned into a diamond
    if (!text(e) && !e.children.length && r.width >= 6 && r.width <= 16 && Math.abs(r.width - r.height) <= 1 && !clear(cs.backgroundColor)) {
      const round = px(cs.borderTopLeftRadius) >= r.width / 3 || /%/.test(cs.borderTopLeftRadius) && px(cs.borderTopLeftRadius) >= 33;
      const turned = /matrix\(0?\.7\d*, 0?\.7\d*|rotate\(45deg\)/.test(cs.transform);
      if (!round || turned) out.push({ ...base, kind: turned ? 'diamond' : 'square' });
    }
  }
  return out;
}

// Parts whose own lines and shapes are not state marks: map lines, charts and their ticks, swatches, colour bars that
// name a group (the branch-row look, 23 Nov: colour names the group, state is the dot and the word), the focus ring.
export const NOT_A_MARK = ['map-line', 'branch', 'branch-group', 'progress', 'progress-target', 'bar-chart', 'line-chart', 'sparkline', 'gap-chart', 'share-bars', 'system-health', 'swatch', 'variant-tile', 'icon', 'icon-well', 'avatar', 'avatar-stack', 'status-dot', 'pin', 'leader', 'stage', 'code-block', 'typing-dots', 'easing-curve', 'spacing-step', 'radius-tile', 'type-specimen'];

// The verdict on collected marks: one line per mark that is not BELLA's StatusDot and its word.
export function judgeMarks(marks) {
  const fails = [];
  for (const m of marks ?? []) {
    const exempt = [m.component, ...(m.within ?? [])].some((c) => NOT_A_MARK.includes(c));
    if (m.kind === 'tag') {
      if (m.inStep) fails.push(`a Tag in a Step ("${m.text}"): the step's state is a StatusDot and its word`);
      else if (m.hasDot) fails.push(`a Tag with a dot ("${m.text}"): use StatusDot and its word`);
      else if (isStateWord(m.text)) fails.push(`a Tag that says a state ("${m.text}"): use StatusDot and its word`);
    } else if (m.kind === 'status-pill' || m.kind === 'status-square') fails.push(`a ${m.kind === 'status-pill' ? 'StatusPill' : 'StatusSquare'} ("${m.text}"): use StatusDot and its word`);
    else if (m.kind === 'glyph') fails.push(`a shape glyph "${m.text}": use StatusDot and its word`);
    else if (exempt) continue;
    else if (m.kind === 'left-bar') fails.push(`a coloured left bar (${m.how}) on "${m.text}": use StatusDot and its word`);
    else if (m.kind === 'square' || m.kind === 'diamond') fails.push(`a ${m.kind} mark (${m.w}x${m.h}) in ${m.component ?? 'the drawer'}: use StatusDot and its word`);
  }
  return fails;
}
