// A finding ends in a plan to start (Elleta, 23 Nov: "give me the recommended fix and an Execute now, with detail on how long it
// will take, what I have to do, what I can expect ... then it shows in the Work board"; CHIP CLAUDE.md "Fix plans"). One
// shared body for the reading drawers of Drift, Contrast coverage and Checks: what the finding is, the recommended plan already
// written and editable, how long it takes, what she does and what to expect, then one Start.
// The actions sit in the drawer's footer, never in the content (23 Nov evening: "Drawer actions sit in the footer only, in
// one row"): useFixPlan returns the body for the drawer's content and the footer and footerNote for BELLA Drawer.
//   Start puts the plan on the Work board as a card in Next with its brief; nothing runs and nothing is paid.
//   Execute now opens the existing plan sheet (RunPlan), where the agent run still needs her approval.
// plan: { title, from, summary, scope?: { value, options: [{ value, label }], onChange }, brief, outline?, steps?, minutes?, youDo, expect, onRun? }
// steps: the approval sheet's numbered steps ([{ id, title, line }]); onRun(run): called once she approves and the run starts.
// minutes: a measured line ("About 6 min: the average of your last 4 runs") or null; null says it is not measured yet.
import { useEffect, useState } from 'react';
import Button from '@bella/components/Button/Button';
import FilterChip from '@bella/components/FilterChip/FilterChip';
import Input from '@bella/components/Input/Input';
import TextStack from '@bella/components/TextStack/TextStack';
import Flow from './Flow.jsx';
import { Inset, ListHead, ReadingTable } from './ReadingDrawer.jsx';
import Marker from '@bella/components/Marker/Marker';
import Step from '@bella/components/Step/Step';
import SectionHead from '@bella/components/SectionHead/SectionHead';
import { planRun } from './RunPlan.jsx';
import useCached from './useCached.js';
import useNarrow from './useNarrow.js';
import Notification from '@bella/components/Notification/Notification';
import { openRun } from '../Runs.jsx';
import { plainStop } from '../runClock.js';
import { whyNothing } from '../runWords.js';
import { jobKey, settledJobs, stillToDo } from '../runRules.js';

const post = (url, body) =>
  fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(async (r) => {
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error ?? 'CHIP did not answer');
    return j;
  });

/* The keyword marker on the few words a skimmer needs (22 Nov rule): markLead marks a line's first count ("32 of 42
   parts"); markPhrase marks one given phrase where it appears. Never a title or a part name. */
export function markLead(text) {
  const m = /\d+(?: of \d+)?(?: [a-z]+)?/.exec(text ?? '');
  if (!m) return text;
  return <>{text.slice(0, m.index)}<Marker>{m[0]}</Marker>{text.slice(m.index + m[0].length)}</>;
}
export function markPhrase(text, phrase) {
  const i = (text ?? '').toLowerCase().indexOf(phrase);
  if (i < 0) return text;
  return <>{text.slice(0, i)}<Marker>{text.slice(i, i + phrase.length)}</Marker>{text.slice(i + phrase.length)}</>;
}

/** "About 6 min: the average of your last 4 runs", from the runs CHIP kept; null when none finished. */
export function measuredMinutes(runs = []) {
  const took = runs
    .filter((r) => ['passed', 'kept'].includes(r.status) && r.startedAt && r.endedAt)
    .map((r) => (Date.parse(r.endedAt) - Date.parse(r.startedAt)) / 60000)
    .filter((m) => m > 0 && m < 180);
  if (!took.length) return null;
  const avg = Math.max(1, Math.round(took.reduce((a, b) => a + b, 0) / took.length));
  return `About ${avg} min: the average of your last ${took.length} ${took.length === 1 ? 'run' : 'runs'}`;
}

export function useFixPlan(plan, onBefore) {
  const [brief, setBrief] = useState(plan?.brief ?? '');
  const [done, setDone] = useState(null);
  const [busy, setBusy] = useState(false);
  // read first, edit on request (second-pass review M27: a read-only plan view wherever a plan can start; D4: the plan
  // was a 144px box to scroll inside)
  const [editing, setEditing] = useState(false);
  const [allSteps, setAllSteps] = useState(false);
  // where this plan is now: a run of it (by its title) or its card on the board, read live, so a plan that is already on
  // the board or running says so in the footer and offers no second Start (her test, 24 Nov 10:05)
  const where = useCached(['/runs', '/work/board']);
  // on a phone the state word moves under the step's title, so the tag never squeezes the title narrower than its words
  const phone = useNarrow(480);
  const live = where.data;
  // choosing a scope writes a new plan; her edits are kept until she does
  useEffect(() => {
    setBrief(plan?.brief ?? '');
    setDone(null);
    setEditing(false);
  }, [plan?.brief]);
  if (!plan) return { body: null, footer: undefined, footerNote: undefined, notice: null };
  // this job ran and found nothing to change: CHIP does not propose it again (26 Nov); its record is one press away,
  // and only there can it be started again
  const nothing = settledJobs(live?.[0]?.runs ?? []).get(jobKey(brief));
  if (nothing) {
    const see = () => (onBefore?.(), openRun(nothing.id));
    return {
      body: null,
      footer: <Button variant="primary" onClick={see}>See that run</Button>,
      footerNote: 'It ran and changed nothing, so CHIP does not propose it again.',
      notice: <Notification tone="info" message={`Nothing to change. ${whyNothing(nothing.summary)}`} />,
    };
  }
  const lines = brief.split('\n').map((l) => l.trim()).filter(Boolean);
  const lead = lines[0]?.startsWith('- ') ? null : lines[0];
  // a plan may give a short line per step for reading (plan.outline); the full brief is what Edit shows and what runs.
  // Her edits win: once the brief differs from the plan's, the read view shows her text.
  const steps = plan.outline && brief === plan.brief ? plan.outline : lines.slice(lead ? 1 : 0).map((l) => l.replace(/^- /, ''));
  const SHOWN = 7;
  const start = async () => {
    setBusy(true);
    try {
      await post('/work/ideas', { title: plan.title, brief, lane: 'next' });
      window.dispatchEvent(new Event('chip:changed'));
      await where.reload?.(); // the footer turns to "On your board in Next · Open it" at once
      setDone({ tone: 'success', text: 'Saved on your board in Next; nothing runs.' });
    } catch (e) {
      setDone({ tone: 'danger', text: `Not added: ${e.message.replace(/\.$/, '')}.` });
    }
    setBusy(false);
  };
  const execute = () => {
    onBefore?.(); // the drawer closes first, so the plan sheet opens on top, never under it
    setTimeout(() => planRun({ title: plan.title, from: plan.from, brief, doneSays: plan.doneSays, steps: plan.steps }).then((run) => run && plan.onRun?.(run)).catch(() => {}), 150);
  };
  // a step list of "Part: what to do" lines reads as a compact table (part, the fix, the fields), not a sentence per part
  // (23 Nov evening, her Drift drawer: "super text heavy"); any other list stays short bullets
  const parsed = steps.map((t, i) => {
    const m = /^([^:]{1,40}):\s*(.+)$/.exec(t);
    if (!m) return null;
    const n = /\bon (\d+) fields?\b/.exec(m[2]);
    const fix = m[2].replace(/\s*on \d+ fields?\b/, '').replace(/\.$/, '');
    return { key: String(i), part: m[1], fix: fix[0].toUpperCase() + fix.slice(1), fields: n ? Number(n[1]) : null };
  });
  const rowsOk = parsed.filter(Boolean);
  const asTable = !editing && rowsOk.length >= 3 && rowsOk.length >= steps.length * 0.8;
  const others = steps.filter((_, i) => !parsed[i]); // a closing instruction ("Follow BELLA AGENTS.md…"): one bullet under the table
  const edit = (
    <Button variant="tertiary" size="sm" ariaExpanded={editing} onClick={() => setEditing(!editing)}>
      {editing ? 'Done editing' : 'Edit the plan'}
    </Button>
  );
  const first = (plan.summary ?? '').match(/^.+?[.!?](?=\s|$)/)?.[0] ?? plan.summary;
  const [took, why] = (plan.minutes ?? '').split(/:\s*/);
  // this plan's newest run, read live: the steps say Done, Now or Left from it (and the footer says where it is)
  // a run of the same title that changed nothing was another job (a different brief): it says nothing about this plan
  const run = (live?.[0]?.runs ?? []).filter((r) => r.title === plan.title && r.status !== 'nochange').sort((a, b) => String(b.startedAt).localeCompare(String(a.startedAt)))[0];
  const runDone = run ? (run.steps ?? []).filter((x) => x.status === 'done' || x.done).length : 0;
  const stepState = (i) => {
    if (!run || ['failed', 'login', 'undone'].includes(run.status)) return 'pending';
    if (['passed', 'kept'].includes(run.status)) return 'done';
    return i < runDone ? 'done' : i === runDone ? 'current' : 'pending';
  };
  const body = (
    <Inset gap={16} data-glide="rows">
      {/* the plan's own heading, one step under the drawer's title (SectionHead card size, 16/600), its one line with the
          count marked; the rest of the summary is said by Expect below */}
      <Flow gap={4} id="fix-plan">
        <SectionHead size="card" titleLevel={3} title="Recommended plan" showInfo={false} />
        {first ? <TextStack body={markLead(first)} /> : null}
      </Flow>
      {plan.scope ? (
        <Flow direction="row" gap={8} swipe align="center" role="group" aria-label="What the plan covers">
          {plan.scope.options.map((o) => (
            <FilterChip key={o.value} size="sm" selected={plan.scope.value === o.value} onClick={() => plan.scope.onChange(o.value)}>
              {o.label}
            </FilterChip>
          ))}
        </Flow>
      ) : null}
      {asTable ? (
        <ReadingTable
          caption="The plan's steps"
          unit="steps"
          density="compact"
          first={7}
          headExtra={edit}
          nested
          rows={rowsOk}
          columns={[
            { key: 'part', label: 'Part' },
            { key: 'fix', label: 'Fix', stackUnder: true },
            ...(rowsOk.some((r) => r.fields != null) ? [{ key: 'fields', label: 'Fields', numeric: true, render: (r) => r.fields ?? '—' }] : []),
          ]}
        />
      ) : null}
      {asTable && others.length ? (
        <Flow as="ul" gap={4} bullets aria-label="Also in the plan">
          {others.map((t) => (
            <li key={t}>
              <TextStack body={t} />
            </li>
          ))}
        </Flow>
      ) : null}
      {asTable ? null : (
        <>
          {/* the steps' count and the toggles sit above the steps (ListHead), so Show fewer is where she pressed Show all */}
          <ListHead
            shown={editing ? steps.length : allSteps ? steps.length : Math.min(SHOWN, steps.length)}
            total={steps.length}
            unit="steps"
            open={!editing && allSteps}
            onToggle={editing ? undefined : () => setAllSteps(!allSteps)}
            extra={edit}
          />
          {editing ? (
            <Input label="The plan: edit it" multiline value={brief} onChange={setBrief} />
          ) : (
            <Flow gap={8}>
              {/* the brief's opening line is for the agent; a plan with its own read outline says it already (25 Nov: the
                  failure count was said three times) */}
              {lead && !(plan.outline && brief === plan.brief) ? <TextStack body={lead} /> : null}
              {/* numbered BELLA Steps with Done, Now or Left (Step draws the word with its status dot, 25 Nov), as the approval sheet and a session's plan on Work show them
                  (25 Nov: plain bullets did not read as a plan's steps); Now and Done follow this plan's live run */}
              <Flow as="ol" gap={0} aria-label="The plan's steps">
                {(allSteps ? steps : steps.slice(0, SHOWN)).map((t, i, shown) => {
                  const st = stepState(i);
                  const word = st === 'done' ? 'Done' : st === 'current' ? 'Now' : 'Left';
                  return (
                    <Step key={i} layout="vertical" number={i + 1} title={t} state={st} selected={st === 'current'} detail={phone ? word : undefined} tag={phone ? undefined : word} showLineAbove={i > 0} showConnector={i < shown.length - 1} />
                  );
                })}
              </Flow>
            </Flow>
          )}
        </>
      )}
      {/* three short bullets, the label first, the key words marked (23 Nov evening: "even the starts of Takes, You do and
          Expect could be bullets"; READ FIRST: short bullets with the few key words marked) */}
      <Flow as="ul" gap={8} bullets aria-label="About this plan">
        <li>
          <TextStack body={<><strong>Takes:</strong> {plan.minutes ? <><Marker>{took}</Marker>{why ? `, ${why[0].toLowerCase()}${why.slice(1)}` : ''}</> : <>not timed yet; <Marker>the first run</Marker> sets it.</>}</>} />
        </li>
        <li>
          <TextStack body={<><strong>You do:</strong> {plan.youDo ?? <>press <Marker>Start</Marker>, run it from the card, approve, then Accept or Undo.</>}</>} />
        </li>
        <li>
          <TextStack body={<><strong>Expect:</strong> {markPhrase(plan.expect ?? 'a card on Work; nothing is pushed.', 'nothing is pushed')}</>} />
        </li>
      </Flow>
    </Inset>
  );
  // ONE start (her test, 24 Nov: "what is the difference" between Start and Execute now; rule "Fix plans": one Start):
  // Start opens the plan to approve; approved, it runs and its card is on Work with its live steps. Save for later puts
  // the card in Next and runs nothing, a small tertiary with its effect said in the note. Once a run of this plan or its
  // card exists, the footer says where it is instead and offers Open it (#/work?card=<id>: the board scrolls to the
  // card, outlines it and opens it).
  const open = (id) => () => (onBefore?.(), (window.location.hash = `#/work?card=${encodeURIComponent(id)}`));
  const idea = (live?.[1]?.board?.ideas ?? []).find((i) => i.title === plan.title);
  const lane = idea ? live?.[1]?.board?.place?.[idea.id]?.lane ?? 'next' : null;
  const ACTIVE = ['starting', 'running', 'gate'];
  const LANDLESS = ['failed', 'login'];
  const LANE = { ideas: 'Ideas', next: 'Next', now: 'Now', shipped: 'Shipped', 'not-doing': 'Not doing' };
  let footer;
  let footerNote;
  let alert = null;
  if (run && ACTIVE.includes(run.status)) {
    const doneSteps = (run.steps ?? []).filter((x) => x.status === 'done' || x.done).length;
    const of = run.stepCount || (run.steps ?? []).length;
    footer = <Button variant="primary" onClick={open(run.id)}>Open it</Button>;
    footerNote = of ? `Running · step ${Math.min(doneSteps + 1, of)} of ${of}` : 'Running';
  } else if (run && ['passed', 'kept'].includes(run.status)) {
    footer = <Button variant="primary" onClick={open(run.id)}>See what changed</Button>;
    footerNote = run.status === 'kept' ? 'Done · kept on its branch' : 'Done · waiting for your Accept';
    // what is now true, in the drawer where she acts (her review, 24 Nov): the plan's own line only once its change is in
    // BELLA; before that, what is still to do (26 Nov: it said "drafted" while the counts had not moved)
    const todo = stillToDo(run);
    alert = todo.length ? <Notification tone="info" message={`Not counted yet. ${todo[0].text}`} /> : <Notification tone="success" message={plan.doneSays ? `${plan.doneSays[0].toUpperCase()}${plan.doneSays.slice(1)}.` : `Landed: ${plan.title}.`} />;
  } else if (idea && !(run && LANDLESS.includes(run.status) && String(run.startedAt) > String(idea.at ?? ''))) {
    footer = <Button variant="primary" onClick={open(idea.id)}>Open it</Button>;
    footerNote = `On your board in ${LANE[lane] ?? 'Next'}`;
  } else {
    footer = (
      <>
        <Button variant="tertiary" busy={busy} onClick={busy ? undefined : start}>
          Save for later
        </Button>
        <Button variant="primary" onClick={execute}>
          {run && LANDLESS.includes(run.status) ? 'Run again' : 'Start'}
        </Button>
      </>
    );
    footerNote = done && done.tone !== 'success' ? done.text : run && LANDLESS.includes(run.status) ? 'Run again opens the plan; nothing runs until you approve.' : 'Start opens the plan; saving puts a card in Next.';
    // the last run did not land: what happened, in one line at the top of the drawer, and the run one click away
    // (her review, 24 Nov: "since that is where she acts"; the Contrast plan looked empty next to the others)
    if (run && LANDLESS.includes(run.status)) {
      alert = <Notification tone="danger" message={`Last run ${plainStop(run.error ?? 'it stopped before it finished').replace(/^Did/, 'did')}`} action={{ label: 'See the run', onClick: () => (onBefore?.(), openRun(run.id)) }} />;
    }
  }
  // notice: the one-line bar the drawer shows at the top of its content (ReadingDrawer `notice`; rule "Notices are
  // one-line bars": top of the content, message left, action at the right edge)
  return { body, footer, footerNote, notice: alert };
}
