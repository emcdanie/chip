// Everything waiting for her look is in Needs you (Elleta, 24 Nov 2026, 10:40): the before and after pictures the builders
// make today in screens/2026-11-24-review-fixes/<area>/ become one decision card per area, read live from the folders (a new
// or changed picture shows on the next load), and the A/B pages still waiting on her pick are listed beside them. Her
// answers go to CHIP's POST /answers (lib/review-serve.mjs), as the review pages' own decide.js sends them; an area she answered stays
// answered until a picture in it changes after her answer.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { PROGRESS_DIR, REVIEW_URL } from './lanes.mjs';

export const SCREENS_DIR = dirname(PROGRESS_DIR);
export const FIXES_DIR = '2026-11-24-review-fixes';
/* A/B pages outside the review-fix folders that wait on her pick; a hash opens the page at that section. Empty since 25 Nov:
   the five listed here were answered or superseded and still fed 38 open questions into every count, so a question now
   lives as a folder in FIXES_DIR (read with its choice by readArea), and a page listed here that holds ROUTED.txt is out. */
export const WAITING_PAGES = [];

// a page's address as answers name it: "/x/index.html" and "/x/" are the same page
const pathOf = (u) => {
  if (!u) return null;
  try {
    return new URL(u, 'http://x').pathname.replace(/\/index\.html$/, '/');
  } catch {
    return null;
  }
};

/* Folders whose question was withdrawn (25 Nov: the one-card-per-row card): never offered as a card again. */
export const WITHDRAWN = new Set(['needs-you-one-card-per-row']);

const IMG = /\.(png|jpe?g|webp|gif)$/i;
const ROLE = [
  ['after', /(^|[-_/])(after|now|built)(?=[-_/.]|$)/i],
  ['before', /(^|[-_/])(before|as-is|old)(?=[-_/.]|$)/i],
];
/** A picture's live marks, from the mark script's sidecar (scripts/mark-changes.py, contract chip-marks/1): the image size
 *  in pixels and each numbered box {x, y, w, h} in those pixels with its note, or null when there is no usable sidecar
 *  (the card then shows the baked picture as before). A sidecar with no marks says "No visible change". */
export function marksOf(file) {
  let rec;
  try {
    rec = JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
  const W = Number(rec?.image?.width ?? rec?.width), H = Number(rec?.image?.height ?? rec?.height);
  if (!(W > 0 && H > 0) || !Array.isArray(rec?.marks)) return null;
  const items = [];
  for (const [i, m] of rec.marks.entries()) {
    const b = Array.isArray(m?.box) ? m.box.map(Number) : [];
    if (b.length !== 4 || !b.every(Number.isFinite)) continue;
    const x = Math.max(0, Math.min(b[0], b[2])), y = Math.max(0, Math.min(b[1], b[3]));
    const w = Math.min(W, Math.max(b[0], b[2])) - x, h = Math.min(H, Math.max(b[1], b[3])) - y;
    if (w <= 0 || h <= 0) continue;
    items.push({ n: Number(m.n) || i + 1, box: { x, y, w, h }, note: String(m.note ?? '').trim() || 'changed region', kind: m.kind ?? 'changed' });
  }
  return { image: { width: W, height: H }, items, line: items.length ? `${items.length} change${items.length === 1 ? '' : 's'} marked` : 'No visible change' };
}

/** The pictures a review page shows, in its own order: each <img src> as a path in the folder (no query, no ./, never
 *  a -marked twin, which stands for its plain picture). */
export const imgOrder = (html) =>
  [...String(html ?? '').matchAll(/<img[^>]+src="([^"]+)"/g)].map((m) => decodeURI(m[1].split(/[?#]/)[0]).replace(/^\.\//, '').replace(/[-_]marked(?=\.\w+$)/i, ''));

/** A folder's name in her words: "needs-you" -> "Needs you", "status-marks" -> "Status marks". */
export const plainName = (slug) => String(slug).replace(/[-_]+/g, ' ').replace(/^\w/, (c) => c.toUpperCase());

/** One picture's place in a pair: its role (after, before, other), its width and the topic it shows. */
export function pictureOf(path) {
  // a picture with its changes outlined (scripts/mark-changes.py, 25 Nov: <after>-marked.png) is the same view as its plain after
  const marked = /[-_]marked$/i.test(path.replace(IMG, ''));
  const name = path.replace(IMG, '').replace(/[-_]marked$/i, '');
  const role = ROLE.find(([, re]) => re.test(name))?.[0] ?? 'other';
  const width = Number(name.match(/(?:^|[-_/])(\d{3,4})(?:px)?(?=[-_/]|$)/)?.[1]) || null;
  const topic =
    name
      .replace(/(^|[-_/])(after|now|built|before|as-is|old)(?=[-_/]|$)/gi, '$1')
      .replace(/(^|[-_/])\d{3,4}(px)?(?=[-_/]|$)/g, '$1')
      .replace(/(^|[-_/])(chip-)?(light|dark)(?=[-_/]|$)/g, '$1')
      .replace(/[-_/]+/g, ' ')
      .trim() || 'page';
  return marked ? { path, role, width, topic, marked } : { path, role, width, topic };
}

/** Up to five bullets ("- ..." or "* ..." lines) from a what-changed.md, or [] when there is none. **word** marks a key word. */
export function readBullets(file, max = 5) {
  let text;
  try {
    text = readFileSync(file, 'utf8');
  } catch {
    return [];
  }
  return text
    .split('\n')
    .map((l) => l.match(/^\s*[-*]\s+(.+?)\s*$/)?.[1])
    .filter(Boolean)
    .slice(0, max);
}

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', middot: '·', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', mdash: '—', ndash: '–', hellip: '…' };
/** Text of an HTML fragment: tags dropped, entities read, spaces folded. */
export const textOfHtml = (h) =>
  String(h ?? '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) => (e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : (ENT[e.toLowerCase()] ?? m)))
    .replace(/\s+/g, ' ')
    .replace(/\s+([.,;:?!)])/g, '$1')
    .trim();

/**
 * What a review page asks, as decide.js reads it, so the Needs you card can answer it in place (25 Nov: A/B choices on the
 * card itself). The first <section class="part"> that asks something decides: "A ·", "B ·" terms make it an A/B (kind ab)
 * with "My pick" naming the letter and why; a "yes / no" kind tag or a "My pick: Yes" term makes it a yes / no; anything
 * else, or no page, is a look (Accept / Change, as before). question is the h2 without its kind tag.
 */
export function readChoice(html) {
  const look = { kind: 'look', question: null, why: null, options: [], pick: null };
  if (!html) return look;
  for (const m of String(html).matchAll(/<section class="part"([^>]*)>([\s\S]*?)<\/section>/g)) {
    if (/data-decided="true"/.test(m[1])) continue;
    const sec = m[2];
    const h2 = sec.match(/<h2[^>]*>([\s\S]*?)<\/h2>/)?.[1];
    if (h2 == null) continue;
    const kindTag = textOfHtml(h2.match(/<span class="kind"[^>]*>([\s\S]*?)<\/span>/)?.[1] ?? '');
    const question = textOfHtml(h2.replace(/<span class="kind"[^>]*>[\s\S]*?<\/span>/g, '')) || null;
    const terms = [...sec.matchAll(/<dt[^>]*>([\s\S]*?)<\/dt>\s*(?:<dd[^>]*>([\s\S]*?)<\/dd>)?/g)].map((t) => ({ dt: textOfHtml(t[1]), dd: textOfHtml(t[2] ?? '') }));
    const options = terms
      .map((t) => ({ m: t.dt.match(/^([A-E]) · (.+)$/), why: t.dd, label: t.dt }))
      .filter((t) => t.m)
      .map((t) => ({ letter: t.m[1], label: t.label, text: t.m[2].trim(), why: t.why || null }));
    // the one-line why: the first sentence of the card's first paragraph or bullet
    const lead = textOfHtml(sec.match(/<(?:p|li)[^>]*>([\s\S]*?)<\/(?:p|li)>/)?.[1] ?? '').replace(/^[^:]{1,24}:\s+/, '');
    const reason = lead ? lead.split(/(?<=[.?!])\s/)[0] : null;
    const mp = terms.find((t) => /^my pick\b/i.test(t.dt));
    // "My pick" + "A · why", or "My pick: Yes" + why
    const said = mp ? (mp.dt.replace(/^my pick\s*:?\s*/i, '') || mp.dd) : '';
    const why = mp ? (mp.dt.replace(/^my pick\s*:?\s*/i, '') ? mp.dd : mp.dd.replace(/^([A-E]|Yes|No)\b\s*[·:,-]?\s*/i, '')) || null : null;
    if (options.length >= 2) {
      const letter = said.match(/^([A-E])\b/)?.[1] ?? null;
      return { kind: 'ab', question, why: reason, options, pick: letter && options.some((o) => o.letter === letter) ? { letter, why } : null };
    }
    const yn = said.match(/^(Yes|No)\b/i)?.[1];
    if (/yes\s*\/\s*no/i.test(kindTag) || yn) {
      const letter = yn ? yn[0].toUpperCase() + yn.slice(1).toLowerCase() : null;
      return { kind: 'yesno', question, why: reason, options: [{ letter: 'Yes', label: 'Yes', text: 'Yes', why: null }, { letter: 'No', label: 'No', text: 'No', why: null }], pick: letter ? { letter, why } : null };
    }
  }
  return look;
}

/** An area folder as one card: its pictures paired before and after by topic and width, its newest change, its page line. */
export function readArea(dir, slug, base) {
  const files = [];
  for (const f of readdirSync(dir)) {
    const full = join(dir, f);
    let st;
    try {
      st = statSync(full);
    } catch {
      continue;
    }
    if (st.isDirectory()) {
      for (const g of readdirSync(full)) if (IMG.test(g)) files.push({ path: `${f}/${g}`, mtime: statSync(join(full, g)).mtimeMs });
    } else if (IMG.test(f)) files.push({ path: f, mtime: st.mtimeMs });
  }
  const pics = files.map((f) => ({ ...pictureOf(f.path), mtime: f.mtime, src: `${base}${encodeURI(f.path)}` }));
  // where an after has its marked twin, the card shows one of them, never both: the plain after with the live marks laid
  // over it when the twin's sidecar holds them (25 Nov: pins she can hover, not text baked into the image), else the
  // baked marked picture as before
  const twin = (p) => p.path.replace(IMG, '');
  const plainOf = (p) => twin(p).replace(/[-_]marked$/i, '');
  const marksFor = new Map();
  for (const p of pics.filter((q) => q.role === 'after')) {
    const key = plainOf(p);
    if (!marksFor.has(key)) marksFor.set(key, marksOf(join(dir, `${key}-marked.json`)));
  }
  const plainAfter = new Set(pics.filter((p) => p.role === 'after' && !p.marked).map(plainOf));
  const markedOf = new Set(pics.filter((p) => p.marked).map(plainOf));
  const afters = pics.filter((p) => {
    if (p.role !== 'after') return false;
    const key = plainOf(p);
    const live = marksFor.get(key)?.items.length && plainAfter.has(key);
    if (live) return !p.marked;
    return p.marked || !markedOf.has(key);
  });
  const shown = afters.length ? afters : pics.filter((p) => p.role === 'other');
  // one topic per thing she looks at, each with its widths; a before of the same topic and width sits behind it
  const topics = new Map();
  for (const p of shown) {
    const t = topics.get(p.topic) ?? { topic: p.topic, views: [] };
    const before = pics.find((b) => b.role === 'before' && b.topic === p.topic && b.width === p.width) ?? pics.find((b) => b.role === 'before' && b.topic === p.topic) ?? null;
    // each picture's own time, so the card can say which version she is looking at (her app review, 24 Nov 15:20)
    const view = { width: p.width, src: p.src, at: new Date(p.mtime).toISOString(), before: before?.src ?? null, beforeAt: before ? new Date(before.mtime).toISOString() : null };
    const marks = p.role === 'after' ? marksFor.get(plainOf(p)) : null;
    if (marks) {
      const baked = pics.find((q) => q.marked && plainOf(q) === plainOf(p));
      // baked: the picture already has the marks drawn in (written over the after with --replace, or no plain after kept)
      view.marks = { ...marks, baked: !!p.marked };
      if (baked && !p.marked) view.fallback = baked.src;
    }
    t.views.push(view);
    topics.set(p.topic, t);
  }
  for (const t of topics.values()) t.views.sort((a, b) => (b.width ?? 0) - (a.width ?? 0));
  // the pictures in the page's own order (25 Nov: an A/B card opened on the accordion picture, alphabetically first, not
  // on its A/B picture): a topic whose picture comes first in index.html's img order shows first; the rest keep file order
  const page0 = join(dir, 'index.html');
  const order = existsSync(page0) ? imgOrder(readFileSync(page0, 'utf8')) : [];
  const rank = (t) => {
    const at = t.views.flatMap((v) => [v.src, v.before]).filter(Boolean).map((src) => order.indexOf(decodeURI(src.slice(base.length)).replace(/[-_]marked(?=\.\w+$)/i, ''))).filter((i) => i >= 0);
    return at.length ? Math.min(...at) : Infinity;
  };
  const ordered = [...topics.values()].map((t, i) => ({ t, i, r: rank(t) })).sort((a, b) => a.r - b.r || a.i - b.i).map((x) => x.t);
  topics.clear();
  for (const t of ordered) topics.set(t.topic, t);
  let lede = null;
  let choice = readChoice(null);
  let answersFrom = null;
  const page = join(dir, 'index.html');
  if (existsSync(page)) {
    const html = readFileSync(page, 'utf8');
    lede = (html.match(/<h1[^>]*>([^<]+)/)?.[1] ?? '').trim() || null;
    choice = readChoice(html);
    // a card that summarises a fuller page where she answers (25 Nov): <meta name="answers-from" content="/screens/x/">
    answersFrom = pathOf(html.match(/<meta[^>]+name="answers-from"[^>]+content="([^"]+)"/)?.[1] ?? html.match(/<meta[^>]+content="([^"]+)"[^>]+name="answers-from"/)?.[1] ?? null);
  }
  // what changed, in plain words: up to five "- " bullets from the folder's what-changed.md (24 Nov: "What changed: motion,
  // shape and space…" was file keywords, not what changed); without the file, the line below stands
  const bullets = readBullets(join(dir, 'what-changed.md'));
  // a card that comes back after her Change says so (25 Nov: "it keeps showing me the same things over and over"): the
  // builder's what-changed.md opens with "Round 2" (any heading marks allowed)
  let round = 1;
  let roundLine = null;
  try {
    const first = readFileSync(join(dir, 'what-changed.md'), 'utf8').split('\n').find((l) => l.trim());
    round = Number(first?.match(/^[#\s*_-]*round\s+(\d+)\b/i)?.[1]) || 1;
    // the builder's own line, her note already in plain, spelled words: the card quotes this, never answers.json
    if (round > 1) roundLine = first.replace(/^[#\s*_-]+/, '').replace(/\*\*/g, '').trim();
  } catch {}
  const changedAt = files.length ? Math.max(...files.map((f) => f.mtime)) : null;
  return {
    id: `fixes-${slug}`,
    slug,
    title: plainName(slug),
    // her words for the card: the page's h1 line (a look card's title when it asks no question)
    heading: lede,
    url: base,
    page: existsSync(page) ? `${base}index.html` : null,
    line: lede ?? (topics.size ? `What changed: ${[...topics.keys()].join(', ')}` : 'No pictures yet'),
    bullets,
    round,
    roundLine,
    topics: [...topics.values()],
    pictures: files.length,
    // what the page asks (ab | yesno | look), its options and the pick, so the card answers it in place
    choice,
    answersFrom,
    changedAt: changedAt ? new Date(changedAt).toISOString() : null,
  };
}

/** Her last answer to one page (answers.json, cards shape), with when she sent it. A card is matched by its own from address
 *  when it has one (Needs you's Send all posts several pages' answers in one message), else by the message's url. */
export function lastAnswer(answers, path) {
  let out = null;
  for (const e of Array.isArray(answers) ? answers : []) {
    const a = e?.answers;
    if (!a?.cards) continue;
    const at = a.url ? pathOf(a.url) : null;
    const hit = a.cards.find((c) => (c?.answer || c?.note) && (c.from ? pathOf(c.from) : at) === path) ?? (at === path ? a.cards.find((c) => c?.answer || c?.note) : null);
    if (hit) out = { answer: hit.answer ?? null, note: hit.note ?? null, sent: e.sent ?? null };
  }
  return out;
}

/** A waiting A/B page: its title and how many of its questions she has not answered yet. */
export function readPage(dir, rel, base, answers) {
  const [folder, hash] = rel.split('#');
  const file = join(dir, folder, 'index.html');
  // answered in chat and routed: never a page that waits on her
  if (!existsSync(file) || existsSync(join(dir, folder, ROUTED_FILE))) return null;
  const html = readFileSync(file, 'utf8');
  const title = (html.match(/<h1[^>]*>([^<]+)/)?.[1] ?? plainName(folder.replace(/^\d{4}-\d{2}-\d{2}-/, '').replace(/\/$/, ''))).trim();
  const parts = [...html.matchAll(/<section class="part"[^>]*>\s*<h2[^>]*>([^<]+)/g)].map((m) => m[1].trim());
  const path = new URL(`../${folder}`, base).pathname;
  const answered = new Set();
  // matched by each card's own from address, else the message's url (one Send all carries several pages)
  for (const e of Array.isArray(answers) ? answers : []) {
    const a = e?.answers;
    if (!a?.cards) continue;
    const at = pathOf(a.url ?? '/');
    for (const c of a.cards) if (c?.answer && (c.from ? pathOf(c.from) : at) === path) answered.add(String(c.title).trim());
  }
  const open = parts.filter((t) => !answered.has(t)).length;
  const img = html.match(/<img[^>]+src="([^"]+)"/)?.[1] ?? null;
  return { id: `page-${folder.replace(/\W+/g, '-').replace(/-$/, '')}`, title, url: new URL(`../${folder}${hash ? `#${hash}` : ''}`, base).href, img: img ? new URL(img, new URL(`../${folder}`, base)).href : null, questions: parts.length || 1, open: parts.length ? open : 1 };
}

// Routing, not answering (25 Nov): a folder holding ROUTED.txt was answered in chat and routed by the coordinator. It is
// never an answer written in her name: the card leaves the queue and every count, and is listed apart as "Answered in chat".
export const ROUTED_FILE = 'ROUTED.txt';
export const ROUTED_LABEL = 'Answered in chat';
// the plan pages whose routed lists name decisions already taken (coordinator, 25 Nov): file under screens, section id
export const ROUTED_PAGES = [{ page: '2026-11-25-audit-plan/index.html', section: 'answers-1055' }];

const isChange = (said) => !!said && (/change/i.test(String(said.answer ?? '')) || (!said.answer && !!said.note));
const STOP = new Set(['a', 'an', 'the', 'and', 'of', 'on', 'in', 'into', 'to', 'for', 'with', 'your', 'my', 'it']);
/** The words that name a decision, for matching names across folders, pages and answers: lower case, no stop words, no
 *  plural s, no numbers. */
export const nameWords = (text) =>
  [...new Set(String(text ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').split(' ').filter((w) => w && !STOP.has(w) && !/^\d+$/.test(w)).map((w) => (w.length > 3 ? w.replace(/s$/, '') : w)))].sort().join(' ');
/** A folder's stem: the decision it asks about, without the round words builders add (sessions-1520, foundations-redo,
 *  sessions-calmer, connectors-2). */
export const slugStem = (slug) => {
  let s = String(slug).toLowerCase();
  for (let prev = ''; prev !== s; ) (prev = s), (s = s.replace(/[-_](\d+|v\d+|redo|again|refined|calmer|built|new|round-?\d+)$/, ''));
  return s;
};
/** The decisions a plan page's routed list names: each item of its rows marked "routed", as name words. */
export function routedOnPage(html, section) {
  const m = String(html ?? '').match(new RegExp(`<section[^>]*id="${section}"[^>]*>([\\s\\S]*?)</section>`));
  if (!m) return [];
  const out = [];
  for (const li of m[1].matchAll(/<li[^>]*>([\s\S]*?)<\/li>/g)) {
    if (!/<span class="eff">\s*routed\s*<\/span>/i.test(li[1])) continue;
    const text = textOfHtml(li[1].replace(/<span class="eff">[\s\S]*?<\/span>/g, '')).replace(/^[^:]*:\s*/, '').replace(/\([^)]*\)/g, '');
    for (const item of text.split(/,\s*|\s+and\s+/)) if (nameWords(item)) out.push({ name: item.trim(), words: nameWords(item) });
  }
  return out;
}
const hashOf = (file) => {
  try {
    return createHash('sha1').update(readFileSync(file)).digest('hex');
  } catch {
    return null;
  }
};

/**
 * What is wrong with the queue (25 Nov, "it keeps showing me the same things over and over"), by folder: two open cards for
 * the same decision (same question, or the same folder stem), an open card for a decision she already answered or that
 * was routed (a ROUTED.txt folder, a plan page's routed list), and a round 2 whose picture is the same as round 1.
 */
export function queueProblems({ open = [], decided = [], routedNames = [], sameAsLastRound = [] }) {
  const out = [];
  const q = (a) => nameWords(a.choice?.question ?? '') || null;
  for (let i = 0; i < open.length; i++)
    for (let j = i + 1; j < open.length; j++) {
      const a = open[i], b = open[j];
      if (slugStem(a.slug) === slugStem(b.slug)) out.push({ slug: b.slug, kind: 'duplicate', why: `asks the same as ${a.slug} (same folder stem ${slugStem(a.slug)})` });
      else if (q(a) && q(a) === q(b)) out.push({ slug: b.slug, kind: 'duplicate', why: `asks the same question as ${a.slug}` });
    }
  for (const a of open) {
    // a round 2 (its Round line, with a picture that differs from round 1: the same picture never reaches open) is the
    // answer to a decision already taken, which the rule allows
    if (a.round >= 2) continue;
    const d = decided.find((x) => x.slug !== a.slug && (slugStem(x.slug) === slugStem(a.slug) || (x.question && q(a) && nameWords(x.question) === q(a))));
    if (d) out.push({ slug: a.slug, kind: 'decided', why: `${d.how === 'routed' ? 'routed' : 'answered'} already as ${d.slug}` });
    const r = routedNames.find((n) => n.words === nameWords(plainName(a.slug)) || n.words === nameWords(plainName(slugStem(a.slug))));
    if (r) out.push({ slug: a.slug, kind: 'decided', why: `routed already on the plan page ("${r.name}")` });
  }
  for (const a of sameAsLastRound) out.push({ slug: a.slug, kind: 'same-picture', why: `round ${a.round} shows the same picture as the round she asked to change` });
  return out;
}

/** GET /needs/reviews: the review-fix areas and the waiting A/B pages, read now. */
export function reviewsWaiting({ screens = SCREENS_DIR, review = REVIEW_URL, now = Date.now(), remember = true, waiting } = {}) {
  let answers = [];
  try {
    answers = JSON.parse(readFileSync(join(screens, 'progress', 'answers.json'), 'utf8'));
  } catch {}
  // the pictures she asked to change, by folder, so a round 2 can be told apart from the same picture shown again
  const roundsFile = join(screens, 'progress', 'rounds.json');
  let rounds = {};
  try {
    rounds = JSON.parse(readFileSync(roundsFile, 'utf8'));
  } catch {}
  let roundsChanged = false;
  const fixesDir = join(screens, FIXES_DIR);
  const areas = [];
  const routed = [];
  const decided = [];
  const sameAsLastRound = [];
  if (existsSync(fixesDir)) {
    for (const slug of readdirSync(fixesDir).sort()) {
      const dir = join(fixesDir, slug);
      if (!statSync(dir).isDirectory() || WITHDRAWN.has(slug)) continue;
      const base = new URL(`../${FIXES_DIR}/${slug}/`, review).href;
      if (existsSync(join(dir, ROUTED_FILE))) {
        let text = '';
        try {
          text = readFileSync(join(dir, ROUTED_FILE), 'utf8').trim().split('\n')[0];
        } catch {}
        routed.push({ id: `fixes-${slug}`, slug, title: plainName(slug), label: ROUTED_LABEL, text });
        decided.push({ slug, how: 'routed' });
        continue;
      }
      const area = readArea(dir, slug, base);
      if (!area.pictures) continue;
      // her answer on the card's own page, else (answers-from) any answer sent from the fuller page it summarises
      const said = lastAnswer(answers, new URL(base).pathname) ?? (area.answersFrom ? lastAnswer(answers, area.answersFrom) : null);
      // answered stays answered until a picture changes after her answer
      const stale = said?.sent && area.changedAt && Date.parse(area.changedAt) > Date.parse(said.sent);
      const afterFiles = area.topics.flatMap((t) => t.views.map((v) => join(dir, decodeURI(v.src.slice(base.length)))));
      if (said && !stale) {
        decided.push({ slug, how: 'answered', question: area.choice?.question ?? null });
        // round 1 as she saw it when she asked for a change
        if (isChange(said) && rounds[slug]?.sent !== said.sent) {
          rounds[slug] = { sent: said.sent, hashes: afterFiles.map(hashOf).filter(Boolean) };
          roundsChanged = true;
        }
        areas.push({ ...area, answered: said, changedSinceAnswer: false });
        continue;
      }
      const back = (stale && isChange(said)) || area.round >= 2;
      if (back) {
        area.round = Math.max(2, area.round);
        // her note is never quoted raw from answers.json (her typos stay out of sight): the builder's what-changed.md line
        // says it in plain, spelled words; without one, no quote at all
        area.line = area.roundLine ?? `Round ${area.round}, after your Change`;
        const before = rounds[slug]?.hashes ?? [];
        const nowHashes = afterFiles.map(hashOf).filter(Boolean);
        if (before.length && nowHashes.length && nowHashes.every((h) => before.includes(h))) {
          sameAsLastRound.push({ slug, round: area.round });
          continue;
        }
      }
      areas.push({ ...area, answered: null, changedSinceAnswer: !!stale });
    }
  }
  // folders moved out of the queue with a ROUTED.txt (screens/<date>-routed/<slug>/) still count as decided
  for (const top of existsSync(screens) ? readdirSync(screens) : []) {
    if (top === FIXES_DIR || !/routed/i.test(top)) continue;
    let subs = [];
    try {
      subs = readdirSync(join(screens, top));
    } catch {}
    for (const slug of subs) if (existsSync(join(screens, top, slug, ROUTED_FILE))) decided.push({ slug, how: 'routed' });
  }
  const routedNames = ROUTED_PAGES.flatMap(({ page, section }) => {
    try {
      return routedOnPage(readFileSync(join(screens, page), 'utf8'), section);
    } catch {
      return [];
    }
  });
  if (remember && roundsChanged) {
    try {
      writeFileSync(roundsFile, JSON.stringify(rounds, null, 1));
    } catch {}
  }
  const open = areas.filter((a) => !a.answered);
  const problems = queueProblems({ open, decided, routedNames, sameAsLastRound });
  const pages = (waiting ?? WAITING_PAGES).map((rel) => readPage(screens, rel, review, answers)).filter(Boolean);
  return { areas, pages, routed, problems, reached: existsSync(fixesDir), at: new Date(now).toISOString() };
}
