// Everything waiting for her look is in Needs you (Elleta, 24 Nov 2026, 10:40): the before and after pictures the builders
// make today in screens/2026-11-24-review-fixes/<area>/ become one decision card per area, read live from the folders (a new
// or changed picture shows on the next load), and the A/B pages still waiting on her pick are listed beside them. Her
// answers go to the review server's POST /answers, as the review pages' own decide.js sends them; an area she answered stays
// answered until a picture in it changes after her answer.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { PROGRESS_DIR, REVIEW_URL } from './lanes.mjs';

export const SCREENS_DIR = dirname(PROGRESS_DIR);
export const FIXES_DIR = '2026-11-24-review-fixes';
/* The A/B pages waiting on her pick (coordinator, 24 Nov 10:40); a hash opens the page at that section. */
export const WAITING_PAGES = ['2026-11-24-phone-shell/', '2026-11-24-tools-row/', '2026-11-23-components-gap/#nav', '2026-11-24-prop-decisions/', '2026-11-23-old-pages/'];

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
  // where an after has its marked twin, the card shows the marked one (every change outlined, 25 Nov), never both
  const twin = (p) => p.path.replace(IMG, '');
  const markedOf = new Set(pics.filter((p) => p.marked).map((p) => twin(p).replace(/[-_]marked$/i, '')));
  const afters = pics.filter((p) => p.role === 'after' && (p.marked || !markedOf.has(twin(p))));
  const shown = afters.length ? afters : pics.filter((p) => p.role === 'other');
  // one topic per thing she looks at, each with its widths; a before of the same topic and width sits behind it
  const topics = new Map();
  for (const p of shown) {
    const t = topics.get(p.topic) ?? { topic: p.topic, views: [] };
    const before = pics.find((b) => b.role === 'before' && b.topic === p.topic && b.width === p.width) ?? pics.find((b) => b.role === 'before' && b.topic === p.topic) ?? null;
    // each picture's own time, so the card can say which version she is looking at (her app review, 24 Nov 15:20)
    t.views.push({ width: p.width, src: p.src, at: new Date(p.mtime).toISOString(), before: before?.src ?? null, beforeAt: before ? new Date(before.mtime).toISOString() : null });
    topics.set(p.topic, t);
  }
  for (const t of topics.values()) t.views.sort((a, b) => (b.width ?? 0) - (a.width ?? 0));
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
  const changedAt = files.length ? Math.max(...files.map((f) => f.mtime)) : null;
  return {
    id: `fixes-${slug}`,
    slug,
    title: plainName(slug),
    url: base,
    page: existsSync(page) ? `${base}index.html` : null,
    line: lede ?? (topics.size ? `What changed: ${[...topics.keys()].join(', ')}` : 'No pictures yet'),
    bullets,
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
  if (!existsSync(file)) return null;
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

/** GET /needs/reviews: the review-fix areas and the waiting A/B pages, read now. */
export function reviewsWaiting({ screens = SCREENS_DIR, review = REVIEW_URL, now = Date.now() } = {}) {
  let answers = [];
  try {
    answers = JSON.parse(readFileSync(join(screens, 'progress', 'answers.json'), 'utf8'));
  } catch {}
  const fixesDir = join(screens, FIXES_DIR);
  const areas = [];
  if (existsSync(fixesDir)) {
    for (const slug of readdirSync(fixesDir).sort()) {
      const dir = join(fixesDir, slug);
      if (!statSync(dir).isDirectory() || WITHDRAWN.has(slug)) continue;
      const base = new URL(`../${FIXES_DIR}/${slug}/`, review).href;
      const area = readArea(dir, slug, base);
      if (!area.pictures) continue;
      // her answer on the card's own page, else (answers-from) any answer sent from the fuller page it summarises
      const said = lastAnswer(answers, new URL(base).pathname) ?? (area.answersFrom ? lastAnswer(answers, area.answersFrom) : null);
      // answered stays answered until a picture changes after her answer
      const stale = said?.sent && area.changedAt && Date.parse(area.changedAt) > Date.parse(said.sent);
      areas.push({ ...area, answered: said && !stale ? said : null, changedSinceAnswer: !!stale });
    }
  }
  const pages = WAITING_PAGES.map((rel) => readPage(screens, rel, review, answers)).filter(Boolean);
  return { areas, pages, reached: existsSync(fixesDir), at: new Date(now).toISOString() };
}
