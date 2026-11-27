// The Needs you view's data: a review page from the progress board (:3123) read into cards, and the
// answers written back in the shape the board's own pages send (decide.js and markup.js), to the
// same POST /answers. No store of its own (Elleta, 23 Nov 2026: a card opens its review page inside CHIP).

/* one plain line: the first sentence, cut at 160 */
const oneLine = (t) => {
  const first = (t ?? '').split(/(?<=[.?!])\s/)[0];
  return first.length > 160 ? `${first.slice(0, 157).trimEnd()}…` : first;
};
const textOf = (el) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();

/* The id decide.js gives a card, so an answer lands on the same card whichever page sent it. */
export const cardId = (src, title) =>
  'c' + [...`${src}|${title}`].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7).toString(36);

/* The options decide.js offers: the "A ·" terms, else by the kind tag. */
function optionsOf(sec, kind) {
  const dts = [...sec.querySelectorAll('dt')];
  const lettered = dts.map((d) => ({ label: textOf(d), why: textOf(d.nextElementSibling) })).filter((o) => /^[A-E] ·/.test(o.label));
  if (lettered.length) return lettered;
  const plain = /thumbs/i.test(kind) ? [] : /yes\s*\/\s*no/i.test(kind) ? ['Yes', 'No'] : /built|no part change/i.test(kind) ? ['Looks right', 'Change it'] : ['Yes', 'No'];
  return plain.map((label) => ({ label, why: '' }));
}

const termValue = (sec, re) => {
  const dt = [...sec.querySelectorAll('dt')].find((d) => re.test(textOf(d)));
  return dt ? textOf(dt.nextElementSibling) : null;
};

/**
 * Reads a review page's HTML into { title, lede, cards }. A card is a section.part that is not already
 * decided; a page with none becomes one card (its pictures and a Yes / No).
 */
export function parseReview(html, pageUrl) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const src = new URL(pageUrl).pathname;
  const title = textOf(doc.querySelector('h1')) || textOf(doc.querySelector('title')) || src;
  const lede = textOf(doc.querySelector('.lede, main > p'));
  const shotsOf = (root) =>
    [...root.querySelectorAll('img')].map((img) => ({
      src: new URL(img.getAttribute('src'), pageUrl).href,
      alt: img.getAttribute('alt') ?? '',
      caption: textOf(img.closest('figure')?.querySelector('figcaption')) || img.getAttribute('alt') || '',
    }));
  // a card whose own section holds no picture shows the page's pictures (Workbench layout has five img tags, none inside a section)
  const pageShots = shotsOf(doc);
  const sections = [...doc.querySelectorAll('section.part')].filter((s) => s.dataset.decided !== 'true' && s.querySelector('h2'));
  const cards = sections.map((sec) => {
    const h = sec.querySelector('h2');
    const name = [...h.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join('').trim() || textOf(h);
    const kind = textOf(h.querySelector('.kind'));
    const options = optionsOf(sec, kind);
    const pickLetter = (termValue(sec, /my pick/i) ?? '').match(/^([A-E])\b/)?.[1] ?? null;
    return {
      id: cardId(sec.dataset.src || src, name),
      from: sec.dataset.src || src,
      title: name,
      line: oneLine(textOf(sec.querySelector('p.decide, p'))),
      shots: shotsOf(sec).length ? shotsOf(sec) : pageShots,
      options: options.map((o) => ({ ...o, pick: !!pickLetter && o.label.startsWith(`${pickLetter} `) })),
      change: termValue(sec, /^change\b/i),
    };
  });
  if (!cards.length) cards.push({ id: cardId(src, title), from: src, title, line: oneLine(lede), shots: shotsOf(doc), options: [{ label: 'Yes', why: '' }, { label: 'No', why: '' }], change: null });
  return { title, lede, src, cards };
}

/** A card whose link is a picture, not a page: the picture and a Yes / No. */
export const isPicture = (href) => /\.(png|jpe?g|gif|webp)$/i.test(new URL(href).pathname);
export function picturePage(href, title) {
  const src = new URL(href).pathname;
  return { title, lede: '', src, cards: [{ id: cardId(src, title), from: src, title, line: '', shots: [{ src: href, alt: title, caption: title }], options: [{ label: 'Yes', why: '' }, { label: 'No', why: '' }], change: null }] };
}

/** What POST /answers takes for one page's decisions, as decide.js sends it. */
export function decisionBody(page, state) {
  const { A = {}, T = {}, N = {} } = state;
  return {
    page: page.title,
    url: page.src,
    cards: page.cards.map((c) => ({ from: c.from, title: c.title, answer: A[c.id] ?? null, thumb: T[c.id] ?? null, note: (N[c.id] ?? '').trim() || null })),
  };
}

/** What POST /answers takes for one page's pins, as markup.js sends it. */
export function markupBody(page, pins, viewport) {
  return {
    type: 'markup',
    page: page.title,
    url: page.src,
    viewport,
    notes: pins.map((p, i) => ({ n: i + 1, note: p.note.trim(), on: p.on, section: p.section, x: p.x, y: p.y })),
  };
}

/** How many answers a page holds: an option, a thumb or a comment per card, and each pin with a note. */
export function countAnswers(state = {}) {
  const { A = {}, T = {}, N = {}, pins = [] } = state;
  const cards = new Set([...Object.keys(A), ...Object.keys(T), ...Object.keys(N).filter((k) => (N[k] ?? '').trim())]);
  return cards.size + pins.filter((p) => p.note.trim()).length;
}

/** The address the review page's server takes answers at: the same server the page came from. */
export const answersUrl = (pageUrl) => new URL('/answers', pageUrl).href;

/* Her answers on review-fix cards (Accept, Change, A or B, Yes or No), kept on her machine until one Send all (25 Nov: "an
   answered card leaves the queue at once"). id -> { answer, note, pins }. Every change tells the menu's count at once. */
const FIX_KEEP = 'chip:needs-you:fixes';
export const DRAFTS_EVENT = 'chip:needs-drafts';
const REVIEW_KEEP = 'chip:needs-you';
const read = (k) => {
  try {
    return JSON.parse(localStorage.getItem(k) || '{}');
  } catch {
    return {};
  }
};
export const KEEPS = { reviews: REVIEW_KEEP, reviewSent: `${REVIEW_KEEP}:sent`, fixes: FIX_KEEP, fixSent: `${FIX_KEEP}-sent` };
/** Everything kept on her machine for Needs you: review-page drafts, fix drafts, and what was sent (so a sent card stays out
 *  of the queue until the board reads her answer back). */
export const readDrafts = () => ({ reviews: read(KEEPS.reviews), reviewSent: read(KEEPS.reviewSent), fixes: read(KEEPS.fixes), fixSent: read(KEEPS.fixSent) });
export function writeDraft(key, value) {
  try {
    localStorage.setItem(KEEPS[key], JSON.stringify(value));
  } catch {
    /* a private window keeps nothing: the answers still send */
  }
  try {
    window.dispatchEvent(new Event(DRAFTS_EVENT));
  } catch {}
}
const pathOf = (href) => {
  try {
    return new URL(href, 'http://x').pathname;
  } catch {
    return null;
  }
};
/** A card she has answered (not sent yet, or sent and not read back yet): it leaves the queue at once. */
export function isAnsweredHere(card, st = readDrafts()) {
  // a run's question is answered the same way as a review card: marked, then sent in one message
  if (card.kind === 'fixes' || card.kind === 'question') return !!st.fixes[card.id]?.answer || (card.id in st.fixSent && st.fixSent[card.id] === (card.fixes?.changedAt ?? null));
  if (card.open?.kind !== 'page') return false;
  const src = pathOf(card.open.href);
  return !!st.reviews[src]?.done || st.reviewSent[src] === card.line;
}
/** The queue: the cards that still wait on her answer. The menu's count and the review view read this one list. */
export const waitingOnHer = (cards, st = readDrafts()) => (cards ?? []).filter((c) => !isAnsweredHere(c, st));

/** A review-fix card's answer as one card of the Send all message (decide.js's card shape, from = the area's page path, so
 *  GET /needs/reviews reads it back with lastAnswer). */
export function fixCardBody(area, draft) {
  const path = pathOf(area.url);
  const said = (draft.pins ?? []).filter((p) => (p.note ?? '').trim());
  const where = (p) => [p.topic, p.width ? String(p.width) : null, p.side === 'before' ? 'before' : null].filter(Boolean).join(' · ');
  const note = [(draft.note ?? '').trim() || null, ...said.map((p, i) => `pin ${i + 1}${where(p) ? ` (${where(p)})` : ''}: ${p.note.trim()}`)].filter(Boolean).join(' · ') || null;
  const question = area.choice?.kind === 'look' ? null : area.choice?.question;
  return {
    from: path,
    title: question || area.title,
    answer: draft.answer ?? null,
    thumb: null,
    note,
    pins: said.length ? said.map((p, i) => ({ n: i + 1, note: p.note.trim(), x: p.x, y: p.y, picture: p.shot, topic: p.topic, width: p.width ?? null, side: p.side })) : undefined,
  };
}

/** What she has marked and not sent: review pages with any answer, and review-fix cards with an answer, a comment or a
 *  noted pin. The unsent bar, Send all and the leave guard all read this one count (25 Nov: her Sessions Accept never
 *  reached the board, marked and never sent). */
export function markedCountOf(cards, st = readDrafts()) {
  const pages = Object.values(st.reviews ?? {}).filter((s) => countAnswers(s) > 0).length;
  const fixes = (cards ?? []).filter((c) => {
    const d = c.kind === 'fixes' || c.kind === 'question' ? st.fixes?.[c.id] : null;
    return d && (d.answer || (d.note ?? '').trim() || (d.pins ?? []).some((p) => (p.note ?? '').trim()));
  }).length;
  return pages + fixes;
}

const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
/** Her pile as steps (25 Nov, after Vitaly Friedman's progress patterns: say where you are and what is left): done is every
 *  card she has answered here, marked or sent; the line says what is still unsent. */
export function pileProgress({ total, waiting, marked }) {
  const done = Math.max(0, total - waiting);
  const line = `${done} of ${total}${marked ? ` · ${marked} marked, not sent` : ''}`;
  return { done, total, marked, line, fill: total ? Math.round((100 * done) / total) : 0, summary: `${plural(done, 'card')} of ${total} answered${marked ? `, ${marked} marked and not sent yet` : ''}.` };
}

/** Leaving with answers marked and not sent asks first (25 Nov): null when nothing is unsent or the address stays on the
 *  review view (#/work?filter=needs), else what to ask. */
export function leaveAsk(marked, to) {
  if (!marked) return null;
  let hash = String(to ?? '');
  try {
    hash = new URL(hash, 'http://x/').hash || hash;
  } catch {}
  const [path, q = ''] = hash.replace(/^#?\/?/, '').split('?');
  if (path.replace(/\/$/, '') === 'work' && new URLSearchParams(q).get('filter') === 'needs') return null;
  return { n: marked, title: `Send ${plural(marked, 'answer')} first?`, line: `${plural(marked, 'answer')} marked here ${marked === 1 ? 'has' : 'have'} not been sent. Leaving keeps them as drafts on this machine.` };
}

/** The three sets of the review view's one chip row: what waits on her, what she accepted or picked, what she asked to change. */
export const SETS = [
  { id: 'waiting', label: 'Needs your answer' },
  { id: 'answered', label: 'Answered' },
  { id: 'change', label: 'Change asked' },
];
export const isChangeAsked = (said) => /change/i.test(String(said ?? ''));

/** An answer button's words (25 Nov, CHIP rule "A and B are named, everywhere she picks"): the option's name from the page's
 *  dt, never a bare letter: "A · Bottom sheet · my pick". Shortened to whole words to fit; on a phone the first word only.
 *  The accessible name always carries the whole name. option: { letter, text } or a dt label "A · Bottom sheet". */
export function optionButton(option, { pick = false, narrow = false, max = 26 } = {}) {
  const m = String(option.label ?? '').match(/^([A-E])\s*·\s*(.+)$/);
  const letter = option.letter ?? m?.[1] ?? String(option.label ?? '');
  const text = String(option.text ?? m?.[2] ?? '').trim().replace(/[.:]$/, '');
  const full = !text || text === letter ? letter : `${letter} · ${text}`;
  const ariaLabel = `${full}${pick ? ', my pick' : ''}`;
  if (!text || text === letter) return { label: pick && !narrow ? `${letter} · my pick` : letter, ariaLabel };
  const words = text.split(/\s+/);
  let short = words[0];
  if (!narrow) for (const w of words.slice(1)) if (`${short} ${w}`.length <= max) short = `${short} ${w}`; else break;
  return { label: `${letter} · ${short}${pick && !narrow ? ' · my pick' : ''}`, ariaLabel };
}

/** What an empty Needs you shows (26 Nov): with nothing waiting, answers marked here and not sent keep the Send all bar
 *  in view and are not yet "done"; only with none marked is the pile cleared. null while cards still wait. */
export function emptyView({ waiting, marked }) {
  if (waiting > 0) return null;
  return marked > 0 ? { unsent: true, bar: true, cleared: false } : { unsent: false, bar: false, cleared: true };
}

/** An empty Needs you celebrates (CHIP rule, 26 Nov): one confetti burst when HER action leaves nothing waiting and
 *  nothing marked-and-unsent, which is after Send all, not at the last answer while it is still a draft; never on load or
 *  a refresh at none, never when the pile empties some other way, never under reduced motion; once per clearing, so a
 *  new card answered and sent again cheers again. see({ waiting, marked }, { byHer, reduced }) -> fire the burst now. */
export function cheersTracker() {
  let prev = null; // null until the first look: a load at none has nothing to celebrate
  return {
    see({ waiting = 0, marked = 0 } = {}, { byHer = false, reduced = false } = {}) {
      const left = waiting + marked;
      const fire = prev != null && prev >= 1 && left === 0 && byHer && !reduced;
      prev = left;
      return fire;
    },
  };
}

/** A run's card in the review view (click test 26 Nov: a failed run offered only "Open it"): its Yes and No, why in one
 *  line and what to do, from the board's own decision (workModel.js decisionOf), so both places ask the same thing.
 *  Null for a run with nothing to decide. Accept is only ever the answer of a run whose gate passed. */
export function runAnswers(card, d) {
  if (card?.kind !== 'run' || !['Your Accept', 'Failed', 'Sign in'].includes(card.status) || !d?.yes || !d.no) return null;
  const passed = card.status === 'Your Accept';
  const cap = (t) => `${t[0].toUpperCase()}${t.slice(1)}`;
  return {
    // a phone's footer is one row at 320: the short words, the full ones as the buttons' names
    yes: { ...d.yes, short: passed ? 'Keep' : d.yes.call.again ? 'Run again' : 'See why' },
    no: { ...d.no, short: passed ? 'Undo' : 'Close' },
    why: d.why,
    todo: passed ? null : card.todo ?? null,
    // one line for the footer: what each answer does
    helper: passed ? 'Keep holds the change; undo deletes it.' : `${cap(d.yes.does.split(',')[0])}; close deletes nothing.`,
  };
}
