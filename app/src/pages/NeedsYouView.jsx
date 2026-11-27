// The Needs you view: a card that needs her opens its review page inside CHIP, over the board (Elleta, 23 Nov
// 2026, picked A: "i thought we were going to be able to select in needs you and mark up from the work board..
// also be able to select all and mark up in bulk"), laid out as her Workbench A (23 Nov, the same as Playground picks,
// templates/Workbench.jsx): the picture big in the middle with the tool column fixed beside it, one row under it (the
// choice, thumbs, one comment box, one Send for this card), the comments as a thin panel from the count, and every
// card that needs her as a strip of board cards along the bottom with Back and Next. Choose one or all for one pass of
// thumbs or a comment on every chosen card; one Send all posts every answer to the review server's own POST /answers
// (the shape decide.js and markup.js send), so nothing sends her out of CHIP.
// The side menu's Needs you opens here (25 Nov: "an answered card leaves the queue at once, and Needs you opens on the
// review view"): a review-fix card shows its pictures, and asks its own question in place: A or B (my pick marked), Yes or
// No, or Accept / Change for a look. Every answer is a draft on her machine, moves to the next card at once and drops the
// answered one into the Answered strip; Send all posts every draft as one message.
//
// BELLA parts: PicturePins (Stage, Pin, Card; the picture and its comment boxes), Workbench (ToolColumn, TaskCard,
// SectionHead), SegmentedControl (the options), Button (thumbs), FilterChip (choose, cards and pictures on a page),
// Input, Card, TextStack, Tag, EmptyState, Notification.
// BELLA GAPS (named for the coordinator, none drawn here): a checkbox for choosing cards (a FilterChip stands in); see
// PicturePins for the comment popover gap.
import { useEffect, useMemo, useRef, useState } from 'react';
import Button from '@bella/components/Button/Button';
import Card from '@bella/components/Card/Card';
import Disclosure from '@bella/components/Disclosure/Disclosure';
import EmptyState from '@bella/components/EmptyState/EmptyState';
import FilterChip from '@bella/components/FilterChip/FilterChip';
import Input from '@bella/components/Input/Input';
import ListRow from '@bella/components/ListRow/ListRow';
import Pin from '@bella/components/Pin/Pin';
import Progress from '@bella/components/Progress/Progress';
import Notification from '@bella/components/Notification/Notification';
import SectionHead from '@bella/components/SectionHead/SectionHead';
import SegmentedControl from '@bella/components/SegmentedControl/SegmentedControl';
import TextStack from '@bella/components/TextStack/TextStack';
import Flow from '../templates/Flow.jsx';
import SendBar from '../templates/SendBar.jsx';
import Workbench from '../templates/Workbench.jsx';
import { CommentBubble } from '../templates/Comment.jsx';
import PicturePins from '../templates/PicturePins.jsx';
import useNarrow from '../templates/useNarrow.js';
import Marker from '@bella/components/Marker/Marker';
import StatusDot from '@bella/components/StatusDot/StatusDot';
import { CardStrip } from '../templates/Workbench.jsx';
import { decisionOf, fixTitle } from './workModel.js';
import { useDecide } from './NeedsYouList.jsx';
import { githubAndTell } from './githubActions.js';
import { OWN_ANSWER, USE_RECOMMENDED, questionCard } from '../runRules.js';
import { SETS, cheersTracker, emptyView, optionButton, answersUrl, countAnswers, decisionBody, fixCardBody, isAnsweredHere, isChangeAsked, isPicture, leaveAsk, markedCountOf, markupBody, parseReview, picturePage, pileProgress, readDrafts, writeDraft, runAnswers } from './needsYouModel.js';
import { markOf } from '../templates/marks.js';
import { confetti } from '../templates/confetti.js';

// the cheers burst in CHIP's own colours: brand blue, the pink accent and the other Chip accents, read from tokens
const CHEERS = ['--color-background-brand', '--color-border-accent-1', '--color-background-accent-2', '--color-background-accent-3', '--color-background-accent-4'];

const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
// the review server, for an answer that has no review page of its own (a run's question)
const BOARD = 'http://localhost:3123';
// an option's short name on the segmented control: its letter ("A · Tools fixed" -> A), else its words

/* the picture: fits the room, a click drops a pin and its comment box, like Figma comments (PicturePins, shared with
   Playground); a comment here is kept for Send all */
function Picture({ card, shot, pins, onPins, page, zoom, onZoom, reserveBelow, toolsTarget }) {
  // a review whose pictures are drawn by its own script has no img to show: the page itself opens here, inside CHIP
  // (the storyboard's scene 5: Component quality view); only a card with no page at all says there is no picture
  if (!shot && page) return <iframe title={`${card.title}, the review page`} src={page} width="100%" height="560" loading="lazy" />;
  if (!shot) return <EmptyState size="lane" {...markOf('🖼')} title="No picture on this card" line="The decision is in the side pane." />;
  return (
    <PicturePins
      key={shot.src}
      src={shot.src}
      alt={shot.alt || shot.caption || card.title}
      pins={pins.filter((p) => p.shot === shot.src)}
      numberOf={(p) => (p.isNew ? pins.length + 1 : pins.indexOf(p) + 1)}
      commitLabel="Save"
      zoom={zoom}
      onZoomChange={onZoom}
      reserveBelow={reserveBelow}
      toolsTarget={toolsTarget}
      setPins={(next) =>
        onPins((all) => {
          const here = all.filter((p) => p.shot === shot.src);
          const out = (typeof next === 'function' ? next(here) : next).map((p) => (p.shot ? p : { ...p, shot: shot.src, on: shot.caption || card.title, section: card.title }));
          return [...all.filter((p) => p.shot !== shot.src), ...out];
        })
      }
    />
  );
}

const stamp = (t) => {
  const d = new Date(t);
  return `${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} ${d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`;
};
// what she said, as a strip card's status: "Picked A", "Said Yes", "Accepted", "Change asked"
const saidWord = (x) => (x === 'Change' ? 'Change asked' : x?.match(/^([A-E]) ·/) ? `Picked ${x[0]}` : /^(Yes|No)$/.test(x ?? '') ? `Said ${x}` : 'Accepted');

/* A review-fix area's pictures: the picture large on the card; what changed (chips), the width and before or after sit in
   its Details (25 Nov: "just show me what I need to accept or change"). */
function useFixView({ area, pins, onPins, zoom, onZoom, reserveBelow, toolsTarget, focusMark }) {
  const [t, setT] = useState(0);
  const [w, setW] = useState(0);
  const [side, setSide] = useState('after');
  useEffect(() => (setT(0), setW(0), setSide('after')), [area?.id]);
  if (!area) return { controls: null, picture: null, marks: null };
  const topic = area.topics[t] ?? area.topics[0];
  const view = topic?.views[Math.min(w, (topic?.views.length ?? 1) - 1)];
  const src = side === 'before' && view?.before ? view.before : view?.src;
  const at = side === 'before' ? view?.beforeAt : view?.at;
  // the changes measured on the after picture, laid over it live (25 Nov); the before has none
  const marks = side === 'after' && view?.marks?.items?.length ? view.marks : null;
  const controls = (
    <Flow gap={8}>
      <Flow direction="row" gap={8} wrap align="center">
        {area.topics.length > 1 ? (
          <Flow direction="row" gap={8} wrap role="group" aria-label="What changed">
            {area.topics.map((x, i) => (
              <FilterChip key={x.topic} selected={i === t} onClick={() => (setT(i), setW(0), setSide('after'))}>
                {x.topic}
              </FilterChip>
            ))}
          </Flow>
        ) : null}
        {topic?.views.length > 1 ? <SegmentedControl label="Width" value={String(w)} onChange={(v) => setW(Number(v))} options={topic.views.map((v, i) => ({ value: String(i), label: v.width ? `${v.width}` : `View ${i + 1}` }))} /> : null}
        {view?.before ? <SegmentedControl label="Before or after" value={side} onChange={setSide} options={[{ value: 'after', label: 'After' }, { value: 'before', label: 'Before' }]} /> : null}
      </Flow>
      {src ? <TextStack subtitle={`Showing: ${side === 'before' ? 'Before' : 'After'}${at ? `, ${stamp(at)}` : ''}${view?.width ? ` · ${view.width} wide` : ''}`} /> : null}
    </Flow>
  );
  const picture = src ? (
    <PicturePins
      key={src}
      src={src}
      alt={`${area.title}, ${topic?.topic}${view?.width ? ` at ${view.width}` : ''}, ${side === 'before' ? 'before' : 'after'} the fix`}
      pins={pins.filter((p) => p.shot === src)}
      numberOf={(p) => (p.isNew ? pins.length + 1 : pins.indexOf(p) + 1)}
      commitLabel="Keep"
      zoom={zoom}
      onZoomChange={onZoom}
      reserveBelow={reserveBelow}
      toolsTarget={toolsTarget}
      marks={marks}
      focusMark={focusMark}
      setPins={(next) =>
        onPins((all) => {
          const mine = all.filter((p) => p.shot === src);
          const out = (typeof next === 'function' ? next(mine) : next).map((p) => (p.shot ? p : { ...p, shot: src, topic: topic?.topic, width: view?.width, side }));
          return [...all.filter((p) => p.shot !== src), ...out];
        })
      }
    />
  ) : (
    <EmptyState size="lane" {...markOf('🖼')} title="No picture on this card" line={area.line} />
  );
  return { controls, picture, marks, line: side === 'after' ? view?.marks?.line ?? null : null };
}

/** cards: the cards that need her (the board's Now cards that need her); answered: the review-fix areas the board has read
 *  her answer for. startId: the card to open first. */
export default function NeedsYouView({ cards, answered = [], startId, onBack, backLabel = 'Work board', onOpenOther, onNotice }) {
  const [pages, setPages] = useState({}); // href -> { page } | { error }
  const [answers, setAnswers] = useState(() => readDrafts().reviews); // page path -> { A, T, N, pins, done }
  const [fixes, setFixes] = useState(() => readDrafts().fixes); // area card id -> { answer, note, pins }
  const [sentAt, setSentAt] = useState(() => readDrafts().reviewSent); // page path -> the card's line when sent
  const [fixSent, setFixSent] = useState(() => readDrafts().fixSent); // area card id -> its changedAt when sent
  const [picked, setPicked] = useState(() => new Set());
  const [shotAt, setShotAt] = useState({}); // card id -> picture index
  const [cardAt, setCardAt] = useState({}); // page path -> which of its cards shows
  const [sending, setSending] = useState(false);
  const [msg, setMsg] = useState(null);
  const [zoom, setZoom] = useState(null); // null = Fit; held here for the tool column
  const [openId, setOpenId] = useState(startId ?? null);
  const [toolsAt, setToolsAt] = useState(null); // the title row's slot the picture's zoom tools go into
  const phone = useNarrow(640);
  // the room kept under the picture: the pinned footer, and on a wide screen the strip's head and the top of its cards, so
  // the next cards are on the first screen at 1440 x 900 (25 Nov); on a phone the footer only
  const below = phone ? 136 : 264;
  const [set, setSet] = useState('waiting'); // the strip's set: Needs your answer, Answered, Change asked (one chip row)
  const [focusMark, setFocusMark] = useState(null); // { n, at }: a note chosen in the list zooms to its mark
  const [leaving, setLeaving] = useState(null); // what the leave guard asks, and where she was going
  useEffect(() => writeDraft('reviews', answers), [answers]);
  useEffect(() => writeDraft('fixes', fixes), [fixes]);
  useEffect(() => writeDraft('reviewSent', sentAt), [sentAt]);
  useEffect(() => writeDraft('fixSent', fixSent), [fixSent]);

  // one queue: what still waits on her answer; what she answered here (draft or sent) leaves it at once
  const st = { reviews: answers, fixes, reviewSent: sentAt, fixSent };
  const queue = cards.filter((c) => !isAnsweredHere(c, st));
  const marked = cards.filter((c) => isAnsweredHere(c, st));
  const sentIds = new Set(marked.map((c) => c.id));
  const done = [...marked, ...answered.filter((a) => !sentIds.has(a.id))];
  const current = [...queue, ...done].find((c) => c.id === openId) ?? queue[0] ?? null;
  // after an answer: the next card in the queue at once (the one after this, else the one before)
  const advance = (id) => {
    const i = queue.findIndex((c) => c.id === id);
    const next = queue[i + 1] ?? queue[i - 1] ?? null;
    setOpenId(next?.id ?? null);
  };

  const href = current?.open?.kind === 'page' ? current.open.href : null;
  // read this card's page, then the rest quietly so a Next is instant
  const links = cards.map((c) => (c.open?.kind === 'page' ? `${c.id}=${c.open.href}` : '')).join('\n'); // the board refreshes: only a changed list reads again
  useEffect(() => {
    const todo = [href, ...cards.map((c) => (c.open?.kind === 'page' ? c.open.href : null))].filter((h, i, all) => h && all.indexOf(h) === i && !pages[h]);
    let live = true;
    todo.forEach((h) =>
      (isPicture(h) ? Promise.resolve(null) : fetch(h).then((r) => (r.ok ? r.text() : Promise.reject(new Error(`${r.status}`)))))
        .then((html) => live && setPages((p) => ({ ...p, [h]: { page: html == null ? picturePage(h, cards.find((c) => c.open?.href === h)?.title ?? h) : parseReview(html, h) } })))
        .catch(() => live && setPages((p) => ({ ...p, [h]: { error: true } }))),
    );
    return () => {
      live = false;
    };
  }, [href, links, pages]); // eslint-disable-line react-hooks/exhaustive-deps

  const read = href ? pages[href] : null;
  const page = read?.page;
  const state = (page && answers[page.src]) || {};
  const setState = (next) => setAnswers((a) => ({ ...a, [page.src]: typeof next === 'function' ? next(a[page.src] ?? {}) : next }));
  const shownCard = page ? page.cards[Math.min(cardAt[page.src] ?? 0, page.cards.length - 1)] : null;
  const shots = shownCard?.shots ?? [];
  const shot = shots[Math.min(shotAt[shownCard?.id] ?? 0, shots.length - 1)];
  const area = current?.kind === 'fixes' ? current.fixes : null;
  const asked = current?.kind === 'question' ? current : null; // a run's question, answered here
  const [ghBusy, setGhBusy] = useState(false); // a GitHub card's Push / Accept / Update / Close while it runs
  const fix = ((area || asked) && fixes[current.id]) || {};
  const setFix = (patch) => setFixes((f) => ({ ...f, [current.id]: { ...(f[current.id] ?? {}), ...(typeof patch === 'function' ? patch(f[current.id] ?? {}) : patch) } }));
  const pins = area ? fix.pins ?? [] : state.pins ?? [];
  // a new card or picture opens fitted, with its comment field shut
  useEffect(() => setZoom(null), [current?.id, shownCard?.id, shot?.src]);
  const [noteOpen, setNoteOpen] = useState(false);
  useEffect(() => setNoteOpen(false), [current?.id]);

  const pageOf = (c) => (c.open?.kind === 'page' ? pages[c.open.href]?.page : null);
  const touched = useMemo(() => Object.entries(answers).filter(([, s]) => countAnswers(s) > 0), [answers]);
  const fixTouched = cards.filter((c) => (c.kind === 'fixes' || c.kind === 'question') && (fixes[c.id]?.answer || (fixes[c.id]?.note ?? '').trim() || (fixes[c.id]?.pins ?? []).some((p) => (p.note ?? '').trim())));
  // one count for the footer's steps, Send all and the leave guard (needsYouModel)
  const markedCount = markedCountOf(cards, st);
  const pile = pileProgress({ total: cards.length, waiting: queue.length, marked: markedCount });
  // getting to zero is a win (26 Nov): when her Send all leaves nothing waiting and nothing unsent, one burst of CHIP's
  // colours; never on load, never while answers are still drafts, never under reduced motion (needsYouModel)
  const cheers = useRef(null);
  if (!cheers.current) cheers.current = cheersTracker();
  const byHer = useRef(0); // when she last answered or sent here: a pile emptied seconds later is her doing
  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (cheers.current.see({ waiting: queue.length, marked: markedCount }, { byHer: Date.now() - byHer.current < 3000, reduced })) confetti({ count: 120, ms: 1600, tokens: CHEERS });
  }, [queue.length, markedCount]);
  // the cheers mark is ready before Send all, so the empty state never shows a blank while it loads
  useEffect(() => {
    if (!queue.length && markedCount) new Image().src = markOf('🍻').markSrc;
  }, [queue.length, markedCount]);

  // leaving with answers marked and not sent asks first (25 Nov: her Accept was marked and never sent): closing the tab
  // gets the browser's own question; going to another page in CHIP gets ours in the footer, with Send and Leave anyway
  const bypass = useRef(false);
  useEffect(() => {
    if (!markedCount) return undefined;
    const unload = (e) => {
      e.preventDefault();
      e.returnValue = '';
    };
    const nav = (e) => {
      if (bypass.current || e.navigationType === 'reload' || !e.cancelable) return;
      const ask = leaveAsk(markedCount, e.destination?.url);
      if (!ask) return;
      e.preventDefault();
      setLeaving({ ...ask, to: e.destination.url });
    };
    window.addEventListener('beforeunload', unload);
    window.navigation?.addEventListener('navigate', nav);
    return () => (window.removeEventListener('beforeunload', unload), window.navigation?.removeEventListener('navigate', nav));
  }, [markedCount]);
  const leave = (to) => {
    bypass.current = true;
    setLeaving(null);
    if (to === 'back') onBack();
    else window.location.href = to;
    setTimeout(() => (bypass.current = false), 500);
  };
  const back = () => {
    const ask = leaveAsk(markedCount, '#/work');
    if (ask) setLeaving({ ...ask, to: 'back' });
    else leave('back');
  };

  // one pass for the ones she chose: a thumb, or one comment, on every card of every chosen page
  const reviewCards = cards.filter((c) => c.open?.kind === 'page');
  const chosen = reviewCards.filter((c) => picked.has(c.id) && pageOf(c));
  const allIn = reviewCards.length > 0 && reviewCards.every((c) => picked.has(c.id));
  const bulkSet = (patch) => {
    byHer.current = Date.now();
    setAnswers((a) => {
      const out = { ...a };
      chosen.forEach((c) => {
        const p = pageOf(c);
        const s = out[p.src] ?? {};
        out[p.src] = { ...s, ...Object.fromEntries(Object.entries(patch).map(([m, v]) => [m, { ...s[m], ...Object.fromEntries(p.cards.map((k) => [k.id, v])) }])), ...(patch.T ? { done: true } : {}) };
      });
      return out;
    });
  };
  const [bulkNote, setBulkNote] = useState('');
  const bulk = chosen.length ? (
    <Card>
      <Flow gap={12} role="group" aria-label="Mark up the chosen cards in one pass">
        <TextStack overline={plural(chosen.length, 'card') + ' chosen'} title="Mark up all at once" subtitle="Applies to every picture on each chosen card" titleAs="h3" />
        <Flow direction="row" gap={8} wrap>
          <Button variant="secondary" icon="ThumbsUp" leadingIcon onClick={() => bulkSet({ T: 'up' })}>
            Thumbs up all
          </Button>
          <Button variant="secondary" icon="ThumbsDown" leadingIcon onClick={() => bulkSet({ T: 'down' })}>
            Thumbs down all
          </Button>
        </Flow>
        <Input label="One comment for all" multiline value={bulkNote} onChange={setBulkNote} />
        <Flow direction="row" justify="end">
          <Button variant="secondary" disabled={!bulkNote.trim()} onClick={() => (bulkSet({ N: bulkNote.trim() }), setBulkNote(''))}>
            Add the comment to all
          </Button>
        </Flow>
      </Flow>
    </Card>
  ) : null;

  // one POST for everything marked: review pages (decide.js cards and markup.js pins) and review-fix answers, as ONE message
  async function send(list = touched, fixList = fixTouched) {
    if (sending || (!list.length && !fixList.length)) return;
    setSending(true);
    setMsg(null);
    const byPath = new Map(Object.values(pages).filter((p) => p.page).map((p) => [p.page.src, p]));
    const cardsOut = [];
    const markups = [];
    for (const [src, s] of list) {
      const p = byPath.get(src);
      if (!p) continue;
      if (Object.keys({ ...s.A, ...s.T }).length || Object.values(s.N ?? {}).some((n) => (n ?? '').trim())) cardsOut.push(...decisionBody(p.page, s).cards.filter((c) => c.answer || c.thumb || c.note));
      if ((s.pins ?? []).some((x) => x.note.trim())) markups.push(markupBody(p.page, s.pins.filter((x) => x.note.trim()), `${window.innerWidth}x${window.innerHeight}`));
    }
    for (const c of fixList) cardsOut.push(c.kind === 'question' ? questionCard(c.run, c.question, fixes[c.id]) : fixCardBody(c.fixes, fixes[c.id]));
    const n = list.reduce((k, [, s]) => k + countAnswers(s), 0) + fixList.length;
    const firstReview = reviewCards.find((c) => list.some(([src]) => pageOf(c)?.src === src));
    const to = firstReview ? firstReview.open.href : fixList.find((c) => c.fixes)?.fixes.url ?? BOARD;
    try {
      const r = await fetch(answersUrl(to), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type: 'batch', page: `Needs you · ${plural(n, 'answer')}`, url: '/needs-you', cards: cardsOut, markups }) });
      if (!r.ok) throw new Error('refused');
      const done = new Date();
      byHer.current = Date.now();
      const srcs = new Set(list.map(([src]) => src));
      const lineOf = (src) => reviewCards.find((c) => pageOf(c)?.src === src)?.line ?? true;
      setSentAt((m) => ({ ...m, ...Object.fromEntries([...srcs].map((src) => [src, lineOf(src)])) }));
      setAnswers((a) => Object.fromEntries(Object.entries(a).filter(([src]) => !srcs.has(src))));
      const ids = new Set(fixList.map((c) => c.id));
      // a sent answer stays out of the queue until the board reads it back (or a picture changes after it)
      setFixSent((m) => ({ ...m, ...Object.fromEntries(fixList.filter((c) => fixes[c.id]?.answer).map((c) => [c.id, c.fixes?.changedAt ?? null])) }));
      setFixes((f) => Object.fromEntries(Object.entries(f).filter(([id]) => !ids.has(id))));
      setPicked(new Set());
      setMsg({ result: { n, at: done.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) } });
      onNotice?.({ tone: 'success', title: 'Sent', message: `${plural(n, 'answer')} reached the coordinator in one message.` });
      window.dispatchEvent(new Event('chip:changed'));
      setSending(false);
      return true;
    } catch {
      setMsg({ failed: 'Not sent: the review server on localhost:3123 did not answer. Your marks are kept here.' });
    }
    setSending(false);
    return false;
  }

  const fixView = useFixView({ area, pins, zoom, onZoom: setZoom, focusMark, reserveBelow: below, toolsTarget: toolsAt, onPins: (next) => setFix((d) => ({ pins: typeof next === 'function' ? next(d.pins ?? []) : next })) });
  // the confirmation or a failed send only: Send all itself sits in the footer, beside the answer
  const bar = <SendBar count={0} onSend={() => send()} sending={sending} result={msg?.result} failed={msg?.failed} onBack={back} onDismiss={() => setMsg(null)} inFlow />;
  // the answered cards, one strip under the queue: a draft reads Marked until Send all, then Sent, then what she said
  const doneItems = done.map((c) => {
    const draft = c.kind === 'fixes' || c.kind === 'question' ? fixes[c.id] : null;
    const said = c.answer?.answer;
    const status = draft?.answer ? `Marked · ${saidWord(draft.answer)}` : c.kind === 'fixes' && c.id in fixSent && !said ? 'Sent' : said ? saidWord(said) : c.open?.kind === 'page' && answers[pathOfHref(c.open.href)]?.done ? 'Marked' : 'Sent';
    return { id: c.id, title: c.title, line: c.line, status, tone: /^Marked/.test(status) ? 'info' : 'success', change: isChangeAsked(draft?.answer ?? said) };
  });
  const doneStrip = doneItems.length ? <CardStrip title="Answered" items={doneItems} currentId={current?.id} onPick={setOpenId} label={`Answered, ${doneItems.length}. Left and right arrows move.`} /> : null;

  // the leave guard's question, at the foot where Send all is
  const asking = leaving ? (
    <Notification
      tone="attention"
      title={leaving.title}
      message={leaving.line}
      action={{ label: 'Send', onClick: async () => ((await send()) ? leave(leaving.to) : setLeaving(null)) }}
      secondAction={{ label: 'Leave anyway', onClick: () => leave(leaving.to) }}
      onClose={() => setLeaving(null)}
      closeLabel="Stay here"
    />
  ) : null;
  // nothing waits, but answers marked here and not sent yet are not done (CHIP rule "Marking shows, and sending is one
  // batch"): their Send all bar stays in view above the empty state, and the leave guard's question shows here too
  const empty = emptyView({ waiting: queue.length, marked: markedCount });
  if (!current)
    return (
      <Flow gap={16}>
        {asking}
        {empty.unsent ? <SendBar count={markedCount} onSend={() => send()} sending={sending} failed={msg?.failed} onBack={back} inFlow /> : bar}
        {empty.unsent ? (
          <EmptyState key="unsent" size="page" {...markOf('✅')} title="Every card answered, not sent yet" line={`Send all sends your ${plural(markedCount, 'answer')} in one message. Nothing reaches the builders until then.`} />
        ) : (
          <EmptyState key="cheers" size="page" {...markOf('🍻')} title="All caught up. Cheers." line="You answered every card and sent it. New ones land here when a builder needs your look." actions={<Button variant="secondary" onClick={back}>{`Back to the ${backLabel.toLowerCase()}`}</Button>} />
        )}
        {doneStrip}
      </Flow>
    );

  const isReview = !!href;
  const isDone = !queue.some((c) => c.id === current.id);
  const { A = {}, T = {}, N = {} } = state;
  // a review page's card answered: when every card on its page has an option or a thumb, the page leaves the queue
  const toggle = (map, key, v) => {
    byHer.current = Date.now();
    const s0 = answers[page.src] ?? {};
    const nextMap = { ...s0[map], [key]: s0[map]?.[key] === v ? undefined : v };
    const s1 = { ...s0, [map]: nextMap };
    const all = page.cards.every((k) => (s1.A ?? {})[k.id] || (s1.T ?? {})[k.id]);
    setState({ ...s1, done: all });
    if (all && !s0.done) advance(current.id);
    else if (nextMap[key] && page.cards.length > 1) setCardAt((m) => ({ ...m, [page.src]: Math.min(page.cards.length - 1, (m[page.src] ?? 0) + 1) }));
  };
  const answerFix = (answer) => {
    byHer.current = Date.now();
    setFix({ answer });
    if (!isDone) advance(current.id);
  };

  // a run that waits on her: why in one line, and its answers in the footer (Accept only when its gate passed)
  const ran = current && !isReview && !area && !asked && !isDone ? runAnswers(current, current.kind === 'run' ? decisionOf(current) : null) : null;
  const { decide, busy: answering } = useDecide({
    onOpen: () => onOpenOther(current),
    onNotice,
    onDone: () => {
      byHer.current = Date.now();
      advance(current.id);
    },
  });
  const gh = current && !isReview && !area && !asked ? (() => {
    const d = decisionOf(current);
    return d.yes?.call?.github || d.no?.call?.github ? d : null;
  })() : null;
  // what is on the stage: the picture, the page itself when its pictures are drawn by a script, or the card's summary
  const picture = area ? (
    fixView.picture
  ) : asked ? (
    <Card>
      <Flow gap={16}>
        <TextStack overline={`The run “${asked.run.title}” asks`} title={asked.question.about.join(', ') || 'A question'} titleAs="h3" body={asked.question.text} />
        {asked.question.recommended ? (
          <TextStack body={<><Marker>Recommended</Marker>{`: ${asked.question.recommended.text}`}</>} subtitle={asked.question.recommended.source} />
        ) : (
          <TextStack subtitle="No reference settles it, so it is yours." />
        )}
        {fix.own || !asked.question.recommended ? <Input label="Your answer" multiline value={fix.note ?? ''} onChange={(v) => setFix({ note: v, answer: undefined })} /> : null}
      </Flow>
    </Card>
  ) : ran ? (
    <Card>
      <Flow gap={16}>
        <Flow as="ul" gap={8} bullets aria-label="Why it waits on you">
          <li>
            <TextStack body={<><Marker>Why</Marker>{`: ${ran.why.replace(/^It stopped: /, '')}`}</>} />
          </li>
          {ran.todo ? (
            <li>
              <TextStack body={<><Marker>What to do</Marker>{`: ${ran.todo}`}</>} />
            </li>
          ) : null}
        </Flow>
        <Flow direction="row" justify="end">
          <Button variant="tertiary" onClick={() => onOpenOther(current)}>See the run</Button>
        </Flow>
      </Flow>
    </Card>
  ) : !isReview ? (
    <Card>
      <Flow gap={16}>
        <TextStack overline={current.status} title={current.title} titleAs="h3" subtitle={current.line} />
        <Flow direction="row" justify="end" gap={8}>
          {/* a GitHub card says what it does on its buttons (26 Nov): View, then Push / Accept / Update / Close; into
              main it is Close, then View, and never Accept */}
          {gh ? (
            [gh.no, gh.yes].map((a) => (
              <Button key={a.label} variant={a === gh.yes ? 'primary' : 'secondary'} disabled={!!a.call.github && ghBusy} onClick={a.call.github ? async () => (setGhBusy(true), await githubAndTell(a.call.github, { onNotice: (n) => onNotice?.(n), onOpen: (o) => onOpenOther({ ...current, open: o }) }), setGhBusy(false)) : () => onOpenOther({ ...current, open: a.call.open })}>
                {a.call.github && ghBusy ? 'Working…' : a.label}
              </Button>
            ))
          ) : (
            <Button variant="primary" onClick={() => onOpenOther(current)}>Open it</Button>
          )}
        </Flow>
      </Flow>
    </Card>
  ) : read?.error ? (
    <Notification tone="danger" title="The review page didn’t load" message="The review server on localhost:3123 did not answer." />
  ) : !page ? (
    <EmptyState size="lane" {...markOf('⏳')} title="Reading the review page" line={current.title} />
  ) : (
    <Flow gap={12}>
      {page.cards.length > 1 || shots.length > 1 ? (
        <Flow direction="row" gap={8} wrap align="center">
          {page.cards.length > 1 ? (
            <Flow direction="row" gap={8} wrap role="group" aria-label={`Cards on this page, ${Math.min(cardAt[page.src] ?? 0, page.cards.length - 1) + 1} of ${page.cards.length}`}>
              {page.cards.map((k, i) => (
                <FilterChip key={k.id} selected={k === shownCard} ariaLabel={`Card ${i + 1}: ${k.title}`} onClick={() => setCardAt((m) => ({ ...m, [page.src]: i }))}>
                  {`Card ${i + 1}`}
                </FilterChip>
              ))}
            </Flow>
          ) : null}
          {shots.length > 1 ? (
            <Flow direction="row" gap={8} wrap role="group" aria-label="Pictures on this card">
              {shots.map((sh, i) => (
                <FilterChip key={sh.src} selected={sh === shot} ariaLabel={`Picture ${i + 1}${sh.caption ? `: ${sh.caption}` : ''}`} onClick={() => setShotAt((m) => ({ ...m, [shownCard.id]: i }))}>
                  {shots.length <= 3 ? sh.caption.split('·')[0].trim().slice(0, 24) || String(i + 1) : String(i + 1)}
                </FilterChip>
              ))}
            </Flow>
          ) : null}
        </Flow>
      ) : null}
      <Picture card={shownCard} shot={shot} page={href} pins={pins} zoom={zoom} onZoom={setZoom} reserveBelow={below} toolsTarget={toolsAt} onPins={(next) => setState((s) => ({ ...s, pins: typeof next === 'function' ? next(s.pins ?? []) : next }))} />
    </Flow>
  );

  // one row under the picture: the options, thumbs, one comment box and one Send for this card's page
  const mine = page ? touched.filter(([src]) => src === page.src) : [];
  const choice = area?.choice ?? { kind: 'look' };
  const sentSaid = area && !fix.answer ? current.answer : null; // read back from answers.json
  // where this card stands, said once: the one status mark
  const standing = area ? (fix.answer ? `Marked · ${saidWord(fix.answer)} · not sent yet` : sentSaid ? `${saidWord(sentSaid.answer)}${sentSaid.sent ? `, ${stamp(sentSaid.sent)}` : ''}` : current.id in fixSent && fixSent[current.id] === (area.changedAt ?? null) ? 'Sent' : null) : null;
  // everything but the title, the why and the picture sits behind one click
  const details = area ? (
    <Disclosure flush title="Details" summary={choice.kind === 'ab' ? `${choice.options.length} options, my pick ${choice.pick?.letter ?? 'not given'}` : area.bullets?.length ? plural(area.bullets.length, 'change') : 'Pictures'}>
      <Flow gap={12}>
        {choice.kind === 'ab' ? (
          <Flow as="ul" gap={8} aria-label="The options">
            {choice.options.map((o) => (
              <li key={o.letter}>
                <TextStack
                  title={`${o.letter} · ${o.text}`}
                  titleAs="h3"
                  subtitle={choice.pick?.letter === o.letter ? <><Marker>My pick</Marker>{`${o.why ? ` · ${o.why}` : ''}${choice.pick.why ? `. Why: ${choice.pick.why}` : ''}`}</> : o.why ?? undefined}
                />
              </li>
            ))}
          </Flow>
        ) : choice.kind === 'yesno' && choice.pick ? (
          <TextStack subtitle={<><Marker>{`My pick: ${choice.pick.letter}`}</Marker>{choice.pick.why ? ` · ${choice.pick.why}` : ''}</>} />
        ) : null}
        {area.bullets?.length ? (
          <Flow as="ul" gap={4} bullets aria-label="What changed">
            {area.bullets.map((b) => (
              <li key={b}>
                <TextStack subtitle={b.replace(/\*\*/g, '')} />
              </li>
            ))}
          </Flow>
        ) : null}
        {fixView.controls}
      </Flow>
    </Disclosure>
  ) : null;
  // the answer, pinned to the foot of the window in ONE row (25 Nov: "just show me what I need to accept or change"):
  // where it stands at the left, then Comment (opens its field in place), the answer and Send all at the right edge. On a
  // phone the row keeps only the buttons, Comment and Send all as icons, so the footer stays one row of 44px targets.
  const size = phone ? 'sm' : undefined;
  const sendAll = phone ? (
    <Button variant="secondary" iconOnly icon="SendDiagonal" ariaLabel={markedCount ? `Send all, ${plural(markedCount, 'answer')} marked` : 'Send all, nothing marked yet'} busy={sending} disabled={!markedCount} onClick={() => send()} />
  ) : (
    <Button variant="secondary" busy={sending} disabled={!markedCount} onClick={() => send()}>
      {markedCount ? `Send all · ${markedCount}` : 'Send all'}
    </Button>
  );
  const noteText = area ? fix.note ?? '' : shownCard ? N[shownCard.id] ?? '' : '';
  const hasNote = !!noteText.trim() || pins.some((p) => (p.note ?? '').trim());
  const commentButton = phone ? (
    <Button variant="secondary" iconOnly icon="ChatBubbleEmpty" ariaLabel={noteOpen ? 'Close the comment' : hasNote ? 'Comment, written' : 'Comment'} ariaPressed={noteOpen} onClick={() => setNoteOpen((o) => !o)} />
  ) : (
    <Button variant="secondary" icon="ChatBubbleEmpty" leadingIcon ariaPressed={noteOpen} onClick={() => setNoteOpen((o) => !o)}>
      {hasNote ? 'Comment ·' : 'Comment'}
    </Button>
  );
  const answerControls = area ? (
    choice.kind === 'look' ? (
      <>
        {/* Change needs words: without a comment or a pin it opens the comment field first */}
        <Button variant="secondary" size={size} ariaPressed={fix.answer === 'Change'} onClick={() => (hasNote ? answerFix('Change') : setNoteOpen(true))}>
          Change
        </Button>
        <Button variant="primary" size={size} ariaPressed={fix.answer === 'Accept'} onClick={() => answerFix('Accept')}>
          Accept
        </Button>
      </>
    ) : (
      <SegmentedControl
        label={choice.question ?? 'Your answer'}
        value={fix.answer ?? ''}
        onChange={(v) => (fix.answer === v ? setFix({ answer: undefined }) : answerFix(v))}
        // each button says its option's name (CHIP rule, 25 Nov): "A · Bottom sheet · my pick"; a phone keeps the first word
        options={choice.options.map((o) => ({ value: o.label, ...optionButton(o, { pick: choice.pick?.letter === o.letter, narrow: phone }) }))}
      />
    )
  ) : asked ? (
    <>
      {fix.own || !asked.question.recommended ? (
        <>
          {asked.question.recommended ? (
            <Button variant="secondary" size={size} onClick={() => setFix({ own: false, note: '', answer: undefined })}>
              Back
            </Button>
          ) : null}
          <Button variant="primary" size={size} disabled={!(fix.note ?? '').trim()} ariaPressed={fix.answer === OWN_ANSWER} onClick={() => answerFix(OWN_ANSWER)}>
            Keep my answer
          </Button>
        </>
      ) : (
        <>
          <Button variant="secondary" size={size} onClick={() => setFix({ own: true, answer: undefined })}>
            Answer differently
          </Button>
          <Button variant="primary" size={size} ariaPressed={fix.answer === USE_RECOMMENDED} onClick={() => answerFix(USE_RECOMMENDED)}>
            {USE_RECOMMENDED}
          </Button>
        </>
      )}
    </>
  ) : ran ? (
    <>
      <Button variant="secondary" size={size} disabled={!!answering} onClick={() => decide(current, ran.no.call, ran.no.label)}>
        {answering?.which === 'no' ? 'Working…' : phone ? ran.no.short : ran.no.label}
      </Button>
      <Button variant="primary" size={size} disabled={!!answering} onClick={() => decide(current, ran.yes.call, ran.yes.label)}>
        {answering?.which === 'yes' ? 'Working…' : phone ? ran.yes.short : ran.yes.label}
      </Button>
    </>
  ) : isReview && shownCard ? (
    <>
      {shownCard.options.length ? (
        <SegmentedControl
          label="Option"
          value={A[shownCard.id] ?? ''}
          onChange={(v) => toggle('A', shownCard.id, v)}
          options={shownCard.options.map((o) => ({ value: o.label, ...optionButton({ label: o.label }, { pick: o.pick, narrow: phone }) }))}
        />
      ) : null}
      <Button variant="secondary" iconOnly icon="ThumbsUp" ariaLabel="Looks right" ariaPressed={T[shownCard.id] === 'up'} onClick={() => toggle('T', shownCard.id, 'up')} />
      <Button variant="secondary" iconOnly icon="ThumbsDown" ariaLabel="Change it" ariaPressed={T[shownCard.id] === 'down'} onClick={() => toggle('T', shownCard.id, 'down')} />
    </>
  ) : null;
  const helper = ran
    ? ran.helper
    : asked
    ? fix.answer
      ? 'Marked, not sent yet'
      : 'Use the recommendation, or write your own.'
    : area
    ? standing ?? (choice.kind === 'look' ? 'Accept says it looks right. Change asks for a comment.' : choice.kind === 'ab' ? `Pick ${choice.options.map((o) => optionButton(o).label).join(' or ')}${choice.pick ? `; my pick is ${choice.pick.letter}` : ''}.` : `Yes or No${choice.pick ? `; my pick is ${choice.pick.letter}` : ''}.`)
    : mine.length
      ? 'Saved, not sent yet'
      : page && sentAt[page.src]
        ? 'Sent'
        : 'Pick or thumb each card on the page; then it moves on.';
  const comment = area ? (
    <Input label="Comment" labelPosition={phone ? 'top' : 'inline'} value={fix.note ?? ''} onChange={(v) => setFix({ note: v })} placeholder={choice.kind === 'look' ? 'What should change?' : 'Say what you think…'} />
  ) : isReview && shownCard ? (
    <Input label="Comment" labelPosition={phone ? 'top' : 'inline'} value={N[shownCard.id] ?? ''} onChange={(v) => setState((s) => ({ ...s, N: { ...s.N, [shownCard.id]: v } }))} placeholder="Say what you think…" />
  ) : null;
  // her pile as steps, in the footer where she answers (25 Nov, after Vitaly Friedman's progress patterns: where you are,
  // what is left, what is not done yet): "4 of 10 · 3 marked, not sent". Never the running sessions: that is the top row's
  const steps = <Progress label="Answered" value={pile.line} fill={pile.fill} tone={markedCount ? 'attention' : 'info'} summary={pile.summary} />;
  const footer = answerControls || comment || markedCount ? (
    <Flow gap={12} role="group" aria-label={`Your answer for ${(area && choice.question) || (area ? area.title : shownCard?.title ?? current.title)}`}>
      {asking}
      {noteOpen ? comment : null}
      {phone ? steps : null}
      {/* one row only when it fits (25 Nov, 685 and 768 wide: the helper was squeezed to one letter a line): the row wraps,
          each group keeps a real minimum width, the buttons never shrink and move under at the right edge when the row is
          full, and inside the left group the helper line goes under the steps before it would narrow */}
      <Flow direction="row" gap={8} align="center" justify="end" wrap>
        {phone ? null : (
          <Flow direction="row" gap={16} align="center" wrap style={{ flex: '1 1 calc(var(--spacing-48) * 9)', minInlineSize: 'min(100%, calc(var(--spacing-48) * 4))' }}>
            <Flow style={{ flex: '1 1 calc(var(--spacing-48) * 4)', minInlineSize: 'calc(var(--spacing-48) * 4)', maxInlineSize: 'calc(var(--spacing-48) * 7)' }}>{steps}</Flow>
            <Flow direction="row" gap={8} align="center" wrap role="status" style={{ flex: '1 1 calc(var(--spacing-48) * 5)', minInlineSize: 'calc(var(--spacing-48) * 4)' }}>
              {/* an A/B or yes / no card's buttons already say each option by name, so the helper line stays off and the row keeps its room */}
              {area && standing ? <StatusDot tone={fix.answer ? 'info' : 'success'} label={standing} /> : area && choice.kind !== 'look' ? null : <TextStack subtitle={helper} />}
              {area && fix.answer ? (
                <Button variant="tertiary" onClick={() => setFix({ answer: undefined })}>
                  Undo
                </Button>
              ) : null}
            </Flow>
          </Flow>
        )}
        <Flow direction="row" gap={8} align="center" justify="end" wrap={Boolean(asked || ran)} style={{ flex: '0 0 auto', marginInlineStart: 'auto', maxInlineSize: '100%' }}>
          {/* on a phone a look card's Change opens the comment itself, so the row keeps to Change, Accept and Send all */}
          {asked || ran || (phone && area && choice.kind === 'look' && !noteOpen) ? null : answerControls || comment ? commentButton : null}
          {answerControls}
          {sendAll}
        </Flow>
      </Flow>
    </Flow>
  ) : null;
  const row = area ? details : isReview && shownCard ? (
    <Flow gap={12}>
      {shownCard.change ? <TextStack overline="What changes" body={shownCard.change} /> : null}
      {bulk}
    </Flow>
  ) : null;

  // the comments panel: the notes pinned on the picture, numbered as the pins, each editable and removable
  const setPinsHere = (fn) => (area ? setFix((d) => ({ pins: fn(d.pins ?? []) })) : setState((s) => ({ ...s, pins: fn(s.pins ?? []) })));
  const panel = (close) => (
    <Card>
      <Flow gap={12}>
        <Flow direction="row" gap={8} align="center" justify="between">
          <SectionHead title="Comments" number={pins.length || undefined} titleLevel={2} />
          <Button variant="tertiary" size="sm" iconOnly icon="Xmark" ariaLabel="Close comments" onClick={close} />
        </Flow>
        {pins.length ? (
          <Flow as="ol" gap={16} aria-label="Comments">
            {/* each comment as Figma lists them (templates/Comment.jsx): her avatar and name, then her words, which she can
                still change, and Remove at the right edge */}
            {pins.map((p, i) => (
              <li key={p.id}>
                <CommentBubble
                  flat
                  when="Draft, not sent yet"
                  actions={
                    <Button variant="tertiary" size="sm" onClick={() => setPinsHere((all) => all.filter((x) => x.id !== p.id))}>
                      Remove
                    </Button>
                  }
                >
                  <Input label={`Comment ${i + 1}`} multiline value={p.note} onChange={(v) => setPinsHere((all) => all.map((x) => (x.id === p.id ? { ...x, note: v } : x)))} />
                </CommentBubble>
              </li>
            ))}
          </Flow>
        ) : (
          <TextStack subtitle="No comments yet. Click the picture where something should change." />
        )}
      </Flow>
    </Card>
  );

  const top = (
    <Flow direction="row" gap={12} align="center" justify="between" wrap>
      <Flow direction="row" gap={8} align="center" wrap>
        <Button variant="tertiary" icon="NavArrowLeft" leadingIcon onClick={back}>
          {backLabel}
        </Button>
        {chosen.length ? <TextStack title={`${chosen.length} chosen for mark-up`} /> : null}
      </Flow>
      {isReview && page ? (
        <FilterChip selected={picked.has(current.id)} onClick={() => setPicked((x) => (x.has(current.id) ? new Set([...x].filter((y) => y !== current.id)) : new Set([...x, current.id])))}>
          {picked.has(current.id) ? 'Chosen for mark-up' : 'Choose for mark-up'}
        </FilterChip>
      ) : null}
    </Flow>
  );

  // the three sets of the one strip: what waits on her, what she answered, what she asked to change
  const setItems = {
    waiting: queue.map((c) => {
      const p = pageOf(c);
      const n = p ? countAnswers(answers[p.src]) : 0;
      return c.open?.kind === 'page'
        ? { id: c.id, title: c.title, line: [picked.has(c.id) ? 'Chosen for mark-up' : 'Review page', n ? plural(n, 'mark') : null].filter(Boolean).join(' · '), status: n ? 'Marked' : 'Needs you', tone: 'attention' }
        : { id: c.id, title: c.title, line: c.line, status: c.status ?? 'Needs you', tone: c.tone ?? 'attention' };
    }),
    answered: doneItems.filter((d) => !d.change),
    change: doneItems.filter((d) => d.change),
  };
  // the changes marked on the picture as a numbered list beside it (under it on a phone): choosing one zooms to its mark
  const markList = area && fixView.marks ? (
    <Card>
      <Flow gap={8}>
        <SectionHead title="What changed" number={fixView.marks.items.length} titleLevel={3} />
        <Flow as="ol" gap={0} aria-label="The changes marked on the picture">
          {fixView.marks.items.map((m) => (
            <ListRow key={m.n} pin={<Pin number={m.n} variant="solid" tone="pink" />} title={m.note} selected={focusMark?.n === m.n} onClick={() => setFocusMark({ n: m.n, at: Date.now() })} />
          ))}
        </Flow>
      </Flow>
    </Card>
  ) : null;
  const question = area && choice.kind !== 'look' ? choice.question : null;
  return (
    <Workbench
      id="needs-stage"
      top={top}
      title={area ? fixTitle(area) : asked ? 'A run asks' : shownCard?.title ?? current.title}
      subtitle={area ? (question ? choice.why ?? undefined : area.bullets?.[0] ? area.bullets[0].replace(/\*\*/g, '') : area.line !== area.heading ? area.line : undefined) : asked || ran ? undefined : [current.line, shownCard?.options.length ? `${shownCard.options.map((o) => optionButton({ label: o.label }).label).join(' or ')}?` : null].filter(Boolean).join(' · ')}
      count={pins.length}
      notes={isReview || area ? panel : null}
      picture={picture}
      row={row}
      strip={{
        // the chip already names the set: the head says only which card is open (never a second "Needs your answer")
        title: 'Cards',
        currentId: current.id,
        onPick: setOpenId,
        // ONE chip row (25 Nov: "can that not be a filter chip I select"): Needs your answer, Answered, Change asked, each
        // with its count, one on; the strip below shows that set. Choose all sits with them while the queue shows
        filters: (
          <Flow direction="row" gap={8} wrap role="group" aria-label="Which cards">
            {SETS.map((x) => (
              <FilterChip key={x.id} selected={set === x.id} onClick={() => setSet(x.id)} ariaLabel={`${x.label}, ${setItems[x.id].length}`}>
                {`${x.label} · ${setItems[x.id].length}`}
              </FilterChip>
            ))}
            {set === 'waiting' && reviewCards.length ? (
              <FilterChip selected={allIn} onClick={() => setPicked(allIn ? new Set() : new Set(reviewCards.map((c) => c.id)))}>
                {allIn ? 'All chosen' : `Choose all ${reviewCards.length}`}
              </FilterChip>
            ) : null}
          </Flow>
        ),
        items: setItems[set],
        // nothing left in Needs your answer: unsent answers first, else the cheers
        empty: set !== 'waiting' ? null : markedCount ? (
          <EmptyState size="lane" {...markOf('✅')} title="Every card answered, not sent yet" line="Send all sends your answers in one message." />
        ) : (
          <EmptyState size="lane" {...markOf('🍻')} title="All caught up. Cheers." line="You answered every card. Answered holds what you said." />
        ),
      }}
      bar={bar}
      aside={markList}
      footer={footer}
      headTools={<span ref={setToolsAt} />}
    />
  );
}
const pathOfHref = (h) => {
  try {
    return new URL(h).pathname;
  } catch {
    return null;
  }
};
