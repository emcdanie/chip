// What a run leaves her with (CHIP rules, 26 Nov 2026): "a run's questions reach her: each question appears in the drawer
// that says it waits and in Needs you, written with the recommended answer and answerable there. A kept run says what is
// still to do before the counts move, with the button that does it."
// One hook for every drawer that shows a run: its body (still to do, then the questions), and the footer's one action,
// Send n answers while questions wait, else Ask for the merge. Answers are marks until Send; they go to the review
// server's POST /answers in the review pages' own shape, where the builders read them. CHIP never merges.
import { useState } from 'react';
import Button from '@bella/components/Button/Button';
import FilterChip from '@bella/components/FilterChip/FilterChip';
import Input from '@bella/components/Input/Input';
import Marker from '@bella/components/Marker/Marker';
import SectionHead from '@bella/components/SectionHead/SectionHead';
import TextStack from '@bella/components/TextStack/TextStack';
import Flow from './Flow.jsx';
import { Inset, ReadingGroups } from './ReadingDrawer.jsx';
import { OWN_ANSWER, USE_RECOMMENDED, mergeCard, openQuestions, questionCard, stillToDo } from '../runRules.js';
import { readDrafts, writeDraft } from '../pages/needsYouModel.js';

const BOARD = 'http://localhost:3123';
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Her answers to POST /answers; throws in plain words. */
export async function sendRunAnswers(page, cards) {
  let r;
  try {
    r = await fetch(`${BOARD}/answers`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type: 'batch', page, url: '/runs', cards, markups: [] }) });
  } catch {
    throw new Error('the review server on localhost:3123 did not answer. Start it, then send again; your marks are kept here');
  }
  if (!r.ok) throw new Error('the review server did not take it. Send again; your marks are kept here');
}

const ready = (d) => d?.answer === USE_RECOMMENDED || (d?.answer === OWN_ANSWER && !!(d.note ?? '').trim());

/** One question to answer: what is asked, the recommendation and its source, then which answer. */
export function Question({ q, draft, onDraft }) {
  const pick = (answer) => onDraft({ ...draft, answer: draft?.answer === answer ? undefined : answer });
  return (
    <Flow gap={8}>
      <TextStack title={q.about.join(', ') || 'The run asks'} titleAs="h4" body={q.text} />
      {q.recommended ? (
        <TextStack
          body={
            <>
              <Marker>Recommended</Marker>
              {`: ${q.recommended.text}`}
            </>
          }
          subtitle={q.recommended.source}
        />
      ) : (
        <TextStack subtitle="No reference settles it, so it is yours." />
      )}
      <Flow direction="row" gap={8} wrap role="group" aria-label={`Your answer: ${q.about.join(', ') || q.text}`}>
        {q.recommended ? (
          <FilterChip size="sm" selected={draft?.answer === USE_RECOMMENDED} onClick={() => pick(USE_RECOMMENDED)}>
            {USE_RECOMMENDED}
          </FilterChip>
        ) : null}
        <FilterChip size="sm" selected={draft?.answer === OWN_ANSWER} onClick={() => pick(OWN_ANSWER)}>
          {OWN_ANSWER}
        </FilterChip>
      </Flow>
      {draft?.answer === OWN_ANSWER ? <Input label="Your answer" multiline value={draft.note ?? ''} onChange={(note) => onDraft({ ...draft, note })} /> : null}
    </Flow>
  );
}

/** run: a record from /runs (with questions, landed, mergeAsked), or null. only: one question's key (its own card).
 *  Returns null when the run leaves nothing to say, else { body, footer, footerNote, waiting }. */
export function useRunFollowUp(run, { only = null } = {}) {
  const [drafts, setDrafts] = useState({});
  const [sent, setSent] = useState({}); // question key or 'merge' -> true, until the run is read back
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(null);
  if (!run) return null;
  // what she has just sent counts at once, before the run is read back
  const todo = only ? [] : stillToDo({ ...run, questions: (run.questions ?? []).map((q) => (sent[q.key] ? { ...q, answered: true } : q)), ...(sent.merge ? { mergeAsked: true } : {}) });
  const all = (run.questions ?? []).filter((q) => !only || q.key === only);
  const open = openQuestions({ questions: all }).filter((q) => !sent[q.key]);
  const answered = all.filter((q) => q.answered || sent[q.key]);
  if (!todo.length && !all.length) return null;
  const marked = open.filter((q) => ready(drafts[q.key]));
  const merge = !open.length && todo.find((x) => x.id === 'merge' && !x.done);

  const send = async (page, cards, keys) => {
    setBusy(true);
    setFailed(null);
    try {
      await sendRunAnswers(page, cards);
      setSent((s) => ({ ...s, ...Object.fromEntries(keys.map((k) => [k, true])) }));
      // Needs you drops them at once, before the server reads them back
      writeDraft('fixSent', { ...readDrafts().fixSent, ...Object.fromEntries(keys.filter((k) => k !== 'merge').map((k) => [`q-${run.id}-${k}`, null])) });
      window.dispatchEvent(new Event('chip:changed'));
    } catch (e) {
      setFailed(`Not sent: ${e.message}.`);
    } finally {
      setBusy(false);
    }
  };

  const questions = open.length ? (
    <Flow gap={24}>
      {open.map((q) => (
        <Question key={q.key} q={q} draft={drafts[q.key]} onDraft={(d) => setDrafts((all) => ({ ...all, [q.key]: d }))} />
      ))}
    </Flow>
  ) : null;
  const groups = [
    open.length ? { name: 'Waiting for your answer', count: open.length, body: questions } : null,
    answered.length
      ? {
          name: 'Answered',
          unit: 'questions',
          items: answered.map((q) => ({
            key: q.key,
            title: q.about.join(', ') || q.text,
            line: q.answered ? `${q.answered.how}${q.answered.on ? `, ${q.answered.on}` : ''}: ${q.answered.text}` : 'Sent just now',
          })),
        }
      : null,
  ].filter(Boolean);

  const body = (
    <Flow gap={24}>
      {todo.length ? (
        <Inset gap={8}>
          <SectionHead title="Still to do" titleLevel={3} number={todo.length} words={todo.length === 1 ? 'thing before the counts move' : 'things before the counts move'} />
          <Flow as="ul" gap={4} bullets aria-label="Still to do before the counts move">
            {todo.map((x) => (
              <li key={x.id}>
                <TextStack body={x.text} />
              </li>
            ))}
          </Flow>
        </Inset>
      ) : null}
      {only && open.length ? <Inset>{questions}</Inset> : null}
      {only && open.length ? null : groups.length ? (
        <Flow gap={8}>
          <Inset>
            <SectionHead title="Questions from this run" titleLevel={3} number={open.length || all.length} words={open.length ? 'waiting' : 'all answered'} />
          </Inset>
          <ReadingGroups key={open.length ? 'waiting' : 'answered'} openFirst label="Questions from this run" groups={groups} />
        </Flow>
      ) : null}
    </Flow>
  );

  const footer = open.length ? (
    <>
      {open.some((q) => q.recommended && drafts[q.key]?.answer !== USE_RECOMMENDED) && open.length > 1 ? (
        <Button variant="tertiary" onClick={() => setDrafts((all) => ({ ...all, ...Object.fromEntries(open.filter((q) => q.recommended).map((q) => [q.key, { ...all[q.key], answer: USE_RECOMMENDED }])) }))}>
          Use all recommendations
        </Button>
      ) : null}
      <Button variant="primary" busy={busy} disabled={!marked.length} onClick={() => send(`Run answers · ${run.title}`, marked.map((q) => questionCard(run, q, drafts[q.key])), marked.map((q) => q.key))}>
        {marked.length ? `Send ${plural(marked.length, 'answer')}` : 'Send answers'}
      </Button>
    </>
  ) : merge ? (
    <Button variant="primary" busy={busy} onClick={() => send(`Merge · ${run.title}`, [mergeCard(run)], ['merge'])}>
      Ask for the merge
    </Button>
  ) : null;
  const footerNote = failed ?? (open.length ? 'Marks stay here until you press Send.' : merge ? 'CHIP never merges: this asks for it.' : undefined);
  return { body, footer, footerNote, waiting: open.length, marked: marked.length };
}
