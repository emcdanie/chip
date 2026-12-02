// A board card's own detail drawer (the decision, why and what changes). The Needs you page itself is the review view now
// (NeedsYouView.jsx, 25 Nov); this file kept the drawer. Earlier: Needs you as a page of decisions (Elleta, 24 Nov 2026 morning review: "a full page of decision cards, picture large, why
// in one line, the action already written, Yes / No; she goes Yes, Yes, Yes down the list. Nothing sends her to GitHub or
// another site; a pull request shows what it changes inside CHIP"). Replaces the Work board under the Needs you filter:
// the breadcrumb stays, the board goes, the cards move up.
//
// BELLA parts: Card (media = the picture, footer = what Yes does and the buttons at the right edge), StatusDot (the only
// state mark), TextStack, Button, EmptyState, Flow. Pattern reused: the drawer footer row (helper left, buttons right).
// What each card asks and does comes from workModel.js decisionOf, so the page and its test read one answer.
import { useEffect, useState } from 'react';
import Button from '@bella/components/Button/Button';
import Card from '@bella/components/Card/Card';
import FilterChip from '@bella/components/FilterChip/FilterChip';
import Input from '@bella/components/Input/Input';
import SegmentedControl from '@bella/components/SegmentedControl/SegmentedControl';
import StatusDot from '@bella/components/StatusDot/StatusDot';
import TextStack from '@bella/components/TextStack/TextStack';
import Flow from '../templates/Flow.jsx';
import PicturePins from '../templates/PicturePins.jsx';
import { planRun } from '../templates/RunPlan.jsx';
import ReadingDrawer from '../templates/ReadingDrawer.jsx';
import { decisionOf, fixTitle, noQuotes, saveMove } from './workModel.js';
import { ANSWERS_URL } from './needsYouModel.js';
import Marker from '@bella/components/Marker/Marker';
import Keyed from '../templates/Keyed.jsx';
import { githubAndTell } from './githubActions.js';
import { useRunFollowUp } from '../templates/RunFollowUp.jsx';

/* when a picture was made or she answered: "24 Nov 14:12" */
const stamp = (t) => {
  const d = new Date(t);
  return `${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} ${d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`;
};
const SENDS = 'Accept tells the builder it looks right. Change sends your note and pins back to be fixed. Click the picture to pin a comment.';
const SENDS_NOTE = 'Send change gives the builder your note and pins; the card comes back with new pictures.';
const short = (t, n = 180) => (t.length > n ? `${t.slice(0, t.lastIndexOf(' ', n - 3))}…` : t);
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

/* What the decision changes, read inside CHIP: a pull request's picture and its files in plain words (GET /work/pr), a run's
   files (GET /runs/:id). Read only when the card is drawn. */
function useChange(pic) {
  const [d, setD] = useState(null);
  useEffect(() => {
    if (!pic || pic.kind === 'img') return undefined;
    let live = true;
    const url = pic.kind === 'pr' ? `/work/pr?project=${encodeURIComponent(pic.project)}&number=${pic.number}` : `/runs/${encodeURIComponent(pic.id)}`;
    fetch(url)
      .then((r) => (r.ok ? r.json() : null))
      .then((x) => live && setD(x ?? { failed: true }))
      .catch(() => live && setD({ failed: true }));
    return () => {
      live = false;
    };
  }, [pic?.kind, pic?.id, pic?.project, pic?.number]);
  return d;
}

const partsOf = (files = []) => [...new Set(files.map((f) => String(f).match(/components\/([A-Z]\w+)\//)?.[1]).filter(Boolean))];

/* What a decision says and changes, shared by the Needs you card and a board card's drawer. */
function useDecisionView(card) {
  const d = decisionOf(card);
  const change = useChange(d.picture);
  const lines =
    d.picture?.kind === 'pr' && change?.areas
      ? [`${plural(change.files, 'file')}, ${plural(change.commits, 'commit')}, into ${change.into}`, ...change.areas.slice(0, 4).map((a) => `${a.what} (${plural(a.files, 'file')})`)]
      : d.picture?.kind === 'run' && change?.files?.length
        ? [partsOf(change.files).length ? `Parts it touches: ${partsOf(change.files).join(', ')}` : `${plural(change.files.length, 'file')} changed`, change.summary ? short(noQuotes(change.summary.split('\n')[0])) : null].filter(Boolean)
        : d.facts ?? [];
  // into main, the one line about where it is merged is the answer: the pull request's own first line never replaces it
  const why = d.picture?.kind === 'pr' && !d.note && change?.why ? noQuotes(change.why) || d.why : d.why;
  const src = d.picture?.kind === 'img' ? d.picture.src : change?.picture;
  const media = src ? <img src={src} alt={`What ${card.title} changes`} loading="lazy" /> : null;
  // what each answer does, written out before she presses it
  const does = [d.yes && `${d.yes.label.replace(/,.*$/, '')}: ${d.yes.does}.`, d.no && `${d.no.label.replace(/,.*$/, '')}: ${d.no.does}.`].filter(Boolean).join(' ');
  const body = (
    <>
      {lines.length ? (
        <Flow as="ul" gap={4} aria-label="What it changes">
          {lines.map((l) => (
            <li key={l}>
              <TextStack subtitle={l} />
            </li>
          ))}
        </Flow>
      ) : change?.failed && d.picture ? (
        <TextStack subtitle="What it changes could not be read just now." />
      ) : null}
    </>
  );
  return { d, why, media, does, body };
}

function Answers({ card, d, onDecide, busy }) {
  if (!d.yes && !d.no) return null;
  return (
    <Flow direction="row" gap={8} justify="end" wrap>
      {d.no ? (
        <Button variant="secondary" disabled={!!busy} onClick={() => onDecide(card, d.no.call, d.no.label)}>
          {busy === 'no' ? 'Working…' : d.no.label}
        </Button>
      ) : null}
      {d.yes ? (
        <Button variant="primary" disabled={!!busy} onClick={() => onDecide(card, d.yes.call, d.yes.label)}>
          {busy === 'yes' ? 'Working…' : d.yes.label}
        </Button>
      ) : null}
    </Flow>
  );
}

/* One bullet of what changed: **word** is the builder's own key word; without one, the keyword marker finds it. */
function Bullet({ text }) {
  const t = noQuotes(text);
  if (!/\*\*[^*]+\*\*/.test(t)) return <Keyed text={t} />;
  return <>{t.split(/(\*\*[^*]+\*\*)/).map((x, i) => (/^\*\*[^*]+\*\*$/.test(x) ? <Marker key={i}>{x.slice(2, -2)}</Marker> : x))}</>;
}
const Bullets = ({ list }) => (
  <Flow as="ul" gap={4} bullets aria-label="What changed">
    {list.map((b) => (
      <li key={b}>
        <TextStack subtitle={<Bullet text={b} />} />
      </li>
    ))}
  </Flow>
);

/* A review-fix area (24 Nov 10:40, "everything waiting for her look is in Needs you"): the after picture large, the before of
   the same view one click away, each thing that changed as a chip, each width it was checked at, then Accept or Change with a
   note. The answer goes to CHIP's POST /answers in the review pages' own shape, so the builder reads it there.
   She comments on the picture like Figma (24 Nov 13:35, "can't comment on the review cards' pictures"): a click drops a pin with
   her initials and a field (templates/PicturePins.jsx, Comment.jsx), Enter keeps it, Esc cancels; the pins go with her answer,
   Accept or Change, in the same post: in the card's note as words, and as a pins list beside it. */
function FixesDecision({ card, onNotice, framed = true }) {
  const a = card.fixes;
  const [t, setT] = useState(0);
  const [w, setW] = useState(0);
  const [side, setSide] = useState('after');
  const [noting, setNoting] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(null);
  const [pins, setPins] = useState([]); // her pins on the pictures of this card: { id, x, y, note, shot, topic, width, side }
  const topic = a.topics[t] ?? a.topics[0];
  const view = topic?.views[Math.min(w, (topic?.views.length ?? 1) - 1)];
  const src = side === 'before' && view?.before ? view.before : view?.src;
  const send = async (answer) => {
    setBusy(answer);
    try {
      const path = new URL(a.url).pathname;
      const said = pins.filter((p) => (p.note ?? '').trim());
      const where = (p) => [p.topic, p.width ? String(p.width) : null, p.side === 'before' ? 'before' : null].filter(Boolean).join(' · ');
      const words = [note.trim() || null, ...said.map((p, i) => `pin ${i + 1}${where(p) ? ` (${where(p)})` : ''}: ${p.note.trim()}`)].filter(Boolean).join(' · ') || null;
      const r = await fetch(ANSWERS_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          page: `Review fixes · ${a.title}`,
          url: path,
          cards: [{ from: path, title: a.title, answer, thumb: null, note: words, pins: said.length ? said.map((p, i) => ({ n: i + 1, note: p.note.trim(), x: p.x, y: p.y, picture: p.shot, topic: p.topic, width: p.width ?? null, side: p.side })) : undefined }],
        }),
      });
      if (!r.ok) throw new Error('CHIP’s server did not take it');
      setPins([]);
      setNote('');
      setNoting(false);
      onNotice({ tone: 'success', title: answer === 'Accept' ? 'Accepted' : 'Change sent', message: a.title });
      window.dispatchEvent(new Event('chip:changed'));
    } catch (e) {
      onNotice({ tone: 'danger', title: 'Not sent', message: `${e.message}.` });
    } finally {
      setBusy(null);
    }
  };
  const alt = `${a.title}, ${topic?.topic}${view?.width ? ` at ${view.width}` : ''}, ${side === 'before' ? 'before' : 'after'} the fix`;
  // which version she is looking at (her app review, 24 Nov 15:20): "After, 24 Nov 14:12", the picture's own time
  const at = side === 'before' ? view?.beforeAt : view?.at;
  const version = `${side === 'before' ? 'Before' : 'After'}${at ? `, ${stamp(at)}` : ''}${view?.width ? ` · ${view.width} wide` : ''}`;
  const said = card.answer;
  const here = pins.filter((p) => p.shot === src);
  const picture = src ? (
    <PicturePins
      key={src}
      src={src}
      alt={alt}
      pins={here}
      numberOf={(p) => (p.isNew ? pins.length + 1 : pins.indexOf(p) + 1)}
      commitLabel="Keep"
      setPins={(next) =>
        setPins((all) => {
          const mine = all.filter((p) => p.shot === src);
          const out = (typeof next === 'function' ? next(mine) : next).map((p) => (p.shot ? p : { ...p, shot: src, topic: topic?.topic, width: view?.width, side }));
          return [...all.filter((p) => p.shot !== src), ...out];
        })
      }
    />
  ) : null;
  const pinCount = pins.filter((p) => (p.note ?? '').trim()).length;
  // what each answer sends, in one line, before she presses it (her app review, 24 Nov 15:20: she could not tell)
  const sends = noting ? SENDS_NOTE : SENDS;
  const helperWords = [sends, pinCount ? `${plural(pinCount, 'comment')} on the picture go${pinCount === 1 ? 'es' : ''} with it.` : null].filter(Boolean).join(' ');
  const helper = <TextStack subtitle={helperWords} />;
  const actions = (
      <Flow direction="row" gap={8} justify="end" wrap>
        {noting ? (
          <>
            <Button variant="secondary" disabled={!!busy} onClick={() => (setNoting(false), setNote(''))}>
              Back
            </Button>
            <Button variant="primary" disabled={!!busy || (!note.trim() && !pinCount)} onClick={() => send('Change')}>
              {busy === 'Change' ? 'Sending…' : 'Send change'}
            </Button>
          </>
        ) : (
          <>
            <Button variant="secondary" disabled={!!busy} onClick={() => setNoting(true)}>
              Change
            </Button>
            <Button variant="primary" disabled={!!busy} onClick={() => send('Accept')}>
              {busy === 'Accept' ? 'Sending…' : 'Accept'}
            </Button>
          </>
        )}
      </Flow>
  );
  const body = (
    <Flow gap={16}>
      <Flow gap={8}>
        {framed ? <StatusDot tone={card.tone === 'success' || card.tone === 'info' ? card.tone : 'attention'} label={card.status} /> : null}
        {framed ? <TextStack title={fixTitle(a)} titleAs="h2" subtitle={a.bullets?.length ? undefined : a.line} /> : null}
        {a.bullets?.length ? <Bullets list={a.bullets} /> : null}
        {said ? <TextStack subtitle={`You said ${said.answer === 'Change' ? 'Change' : 'Accept'}${said.sent ? `, ${stamp(said.sent)}` : ''}${said.note ? `: ${short(noQuotes(said.note), 140)}` : ''}`} /> : null}
        {a.topics.length > 1 ? (
          <Flow direction="row" gap={8} wrap aria-label="What changed">
            {a.topics.map((x, i) => (
              <FilterChip key={x.topic} size="sm" selected={i === t} onClick={() => (setT(i), setW(0), setSide('after'))}>
                {x.topic}
              </FilterChip>
            ))}
          </Flow>
        ) : null}
        <Flow direction="row" gap={8} wrap>
          {topic?.views.length > 1 ? <SegmentedControl label="Width" value={String(w)} onChange={(v) => setW(Number(v))} options={topic.views.map((v, i) => ({ value: String(i), label: v.width ? `${v.width}` : `View ${i + 1}` }))} /> : null}
          {view?.before ? <SegmentedControl label="Before or after" value={side} onChange={setSide} options={[{ value: 'after', label: 'After' }, { value: 'before', label: 'Before' }]} /> : null}
        </Flow>
        {src ? <TextStack subtitle={`Showing: ${version}`} /> : null}
      </Flow>
      {noting ? <Input label="What should change?" multiline value={note} onChange={setNote} placeholder="One line is enough" /> : null}
      {framed ? helper : null}
      {framed ? actions : null}
    </Flow>
  );
  if (!framed) return { picture, body, helper: helperWords, actions };
  // the picture leads the card's body (not the Card's fixed 16:10 media well, which would cut off a comment's field)
  return (
    <Card>
      <Flow gap={16}>
        {picture}
        {body}
      </Flow>
    </Card>
  );
}

const dotTone = (card) => (card.tone === 'danger' ? 'danger' : card.tone === 'success' ? 'success' : card.tone === 'info' ? 'info' : card.tone === 'neutral' ? 'neutral' : 'attention');

/** A board card's own detail (24 Nov: "every board card is clickable and opens its detail; she can change things inside
 *  it"): the same question, why and what changes as on Needs you, with what each answer does at the left of the footer and
 *  the answers at its right edge (the drawer footer rule). */
export function CardDrawer({ card, onClose, handlers }) {
  if (card.kind === 'fixes') return <FixesDrawer card={card} onClose={onClose} onNotice={handlers.onNotice} />;
  if (card.kind === 'question') return <QuestionDrawer card={card} onClose={onClose} handlers={handlers} />;
  return <DecisionDrawer card={card} onClose={onClose} handlers={handlers} />;
}
/* A run's question from its board card (26 Nov): the question, its recommendation and the answer, sent from the footer. */
function QuestionDrawer({ card, onClose, handlers }) {
  const follow = useRunFollowUp({ id: card.run.id, title: card.run.title, questions: [card.question] }, { only: card.question.key });
  return (
    <ReadingDrawer
      open
      onClose={onClose}
      label="A run asks"
      status={card.run.title}
      footer={
        <>
          <Button variant="tertiary" onClick={() => handlers.onOpen(card, { kind: 'run', id: card.run.id })}>
            Open the run
          </Button>
          {follow?.footer}
        </>
      }
      footerNote={follow?.footerNote}
    >
      {follow?.body}
    </ReadingDrawer>
  );
}
function FixesDrawer({ card, onClose, onNotice }) {
  const { picture, body, helper, actions } = FixesDecision({ card, onNotice, framed: false });
  return (
    <ReadingDrawer open onClose={onClose} label={fixTitle(card.fixes)} status={card.status} answer={card.fixes.bullets?.length ? undefined : card.fixes.line} picture={picture} footer={actions} footerNote={helper}>
      <Flow gap={16} inset>
        {body}
      </Flow>
    </ReadingDrawer>
  );
}
function DecisionDrawer({ card, onClose, handlers }) {
  const { d, why, media, does, body } = useDecisionView(card);
  const { decide, busy } = useDecide({ ...handlers, onDone: onClose });
  return (
    <ReadingDrawer open onClose={onClose} label={card.title} status={card.status} answer={why} picture={media} footer={<Answers card={card} d={d} onDecide={decide} busy={busy?.which} />} footerNote={does || undefined}>
      <Flow gap={16} inset>
        {body}
      </Flow>
    </ReadingDrawer>
  );
}

/** What pressing an answer does, for the page and the drawer alike. onDone runs after an answer that changed something. */
export function useDecide({ onOpen, onReview, onSession, onTerminal, onNotice, onDone }) {
  const [busy, setBusy] = useState(null); // { id, which }
  const decide = async (card, call, label) => {
    if (call.open) return onOpen(card, call.open);
    if (call.review) return onReview(card);
    if (call.session) return onSession(card);
    if (call.terminal) return onTerminal(call.terminal);
    // Push, Accept, Update or Close, from its own button (26 Nov): the server checks and scans first; Undo opens its View
    if (call.github) {
      setBusy({ id: card.id, which: label === decisionOf(card).no?.label ? 'no' : 'yes' });
      const r = await githubAndTell(call.github, { onNotice, onOpen: (o) => onOpen(card, o) });
      setBusy(null);
      if (r.ok) onDone?.();
      return undefined;
    }
    if (call.again || call.start) {
      try {
        const run = await planRun({ brief: call.again ? card.runBrief : card.brief, title: card.title, from: 'Work', after: call.after, subtitle: call.after ? 'Run it on another model · the same brief, on a new branch' : call.again ? 'Run again · the same brief, on a new branch' : 'Start it · edit the brief first if you like' });
        if (run) (window.dispatchEvent(new Event('chip:changed')), onDone?.());
      } catch (e) {
        if (!e.shown) onNotice({ tone: 'danger', title: 'Not started', message: `${e.message.replace(/\.$/, '')}.` });
      }
      return undefined;
    }
    if (call.post || call.move) {
      setBusy({ id: card.id, which: /^(Yes|Line|Open)/.test(label) ? 'yes' : 'no' });
      try {
        if (call.move) await saveMove(card.id, call.move);
        else {
          const r = await fetch(call.post, { method: 'POST' });
          const j = await r.json().catch(() => ({}));
          if (!r.ok) throw new Error(j.error ?? 'CHIP did not do it');
        }
        onNotice({ tone: 'success', title: label.replace(/^(Yes|No), /, '').replace(/^\w/, (c) => c.toUpperCase()), message: card.title });
        window.dispatchEvent(new Event('chip:changed'));
        onDone?.();
      } catch (e) {
        onNotice({ tone: 'danger', title: 'Not done', message: `${e.message.replace(/\.$/, '')}.` });
      } finally {
        setBusy(null);
      }
    }
    return undefined;
  };
  return { decide, busy };
}
