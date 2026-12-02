// The plan before any agent run (Figma Flow 3, screens 4 and 5, 651:116769), for every page.
// Rule (22 Nov, after the click test started a paid run from one click): every button
// that starts an agent run opens its plan first, to approve, edit or close. A page
// never posts /runs itself: it calls planRun(), this drawer shows the steps, and only
// Approve plan sends the brief, marked approved (the server refuses a run without it).
// One host is mounted at the root (main.jsx), so the rule holds on every page.
import { useEffect, useState } from 'react';
import Button from '@bella/components/Button/Button';
import Input from '@bella/components/Input/Input';
import ReadingDrawer from './ReadingDrawer.jsx';
import Step from '@bella/components/Step/Step';
import Marker from '@bella/components/Marker/Marker';
import SectionHead from '@bella/components/SectionHead/SectionHead';
import Toast from '@bella/components/Toast/Toast';
import Flow from './Flow.jsx';
import Toasts from './Toasts.jsx';
import ModelChoice from './ModelChoice.jsx';

/** Asks for a run: opens its plan. Resolves with the run once she approves it,
 *  with null when she closes the plan; rejects when the run could not start.
 *  plan: { title, from, brief, steps?: [{ id, title, line }], subtitle?, summary? } */
export function planRun(plan) {
  return new Promise((resolve, reject) => window.dispatchEvent(new CustomEvent('chip:plan', { detail: { ...plan, resolve, reject } })));
}

/* A brief's own lines as steps, when the page has none of its own: "- " lines, else numbered ones. */
const stepsOf = (brief) => {
  const lines = String(brief).split('\n').map((l) => l.trim());
  const listed = lines.filter((l) => /^(-|\d+\.)\s/.test(l)).map((l) => l.replace(/^(-|\d+\.)\s+/, ''));
  return (listed.length ? listed : [lines.find(Boolean) ?? 'Do what the brief says']).map((t, i) => ({ id: `s${i}`, title: t.split(/(?<=\.)\s/)[0].slice(0, 120) }));
};

/* The plan's one line with the few words a skimmer needs marked (22 Nov keyword rule): its first count ("3 parts"), else
   that nothing runs before the approval. */
const said = (summary) => {
  const m = /\d+(?: of \d+)?(?: [a-z]+)?/.exec(summary ?? '');
  if (!summary) return <>Nothing runs <Marker>until you approve</Marker>.</>;
  if (!m) return <>{summary.replace(/\.?$/, '.')} Nothing runs <Marker>until you approve</Marker>.</>;
  return <>{summary.slice(0, m.index)}<Marker>{m[0]}</Marker>{summary.slice(m.index + m[0].length)}</>;
};

function RunPlan({ plan, onDone }) {
  const steps = plan.steps?.length ? plan.steps : stepsOf(plan.brief);
  const [brief, setBrief] = useState(plan.brief);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  // CHIP's pick arrives with the list; nothing can be approved before it
  const [model, setModel] = useState(null);
  const approve = async () => {
    setBusy(true);
    try {
      const r = await fetch('/runs', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ brief, title: plan.title, from: plan.from, approved: true, again: plan.again, model }) });
      const run = await r.json().catch(() => ({}));
      if (!r.ok || run.error) throw Object.assign(new Error(run.error || 'CHIP did not answer'), { refused: run.refused, settled: run.settled, open: run.open });
      if (run.status === 'login' || run.status === 'failed') throw new Error([run.error, run.todo].filter(Boolean).join('. ') || 'The agent could not start. Run it again');
      window.dispatchEvent(new Event('chip:changed'));
      window.dispatchEvent(new CustomEvent('chip:run-started', { detail: { id: run.id } }));
      // what is true once it lands, kept by run id for the toast that says so (RunStatus.jsx)
      if (plan.doneSays) rememberDoneSays(run.id, plan.doneSays);
      onDone({ run, toast: { tone: 'success', text: `Running: ${plan.title}. Its card is on Work with its steps.`, card: run.id } });
    } catch (e) {
      e.shown = true; // the plan's own toast says it; the page adds nothing
      // a start CHIP refuses (nothing to change, a question, an out of date plan) is said as it is, with where to go
      const go = e.settled ? { label: 'See that run', onClick: () => window.dispatchEvent(new CustomEvent('chip:run', { detail: { id: e.settled } })) } : e.open ? { label: 'Open today’s plan', onClick: () => (window.location.hash = e.open) } : undefined;
      onDone({ error: e, toast: e.refused ? { tone: 'info', text: e.message, action: go } : { tone: 'danger', text: `Not sent: ${e.message.replace(/\.$/, '')}.` } });
    }
  };
  return (
    <ReadingDrawer
      open
      onClose={() => (busy ? undefined : onDone({ closed: true }))}
      side="right"
      size="lg"
      label={plan.title}
      subtitle={plan.subtitle ?? `Plan ready · from ${plan.from ?? 'CHIP'}`}
      footerNote="Works on a copy; main is untouched."
      footer={
        <>
          <Button variant="secondary" size="sm" onClick={() => setEditing((e) => !e)}>
            {editing ? 'Done editing' : 'Edit plan'}
          </Button>
          <Button variant="primary" size="sm" busy={busy} disabled={!model} onClick={busy ? undefined : approve}>
            {busy ? 'Sending…' : 'Approve plan'}
          </Button>
        </>
      }
    >
      <Flow gap={16}>
        <Flow inset>
          <SectionHead icon="WarningCircle" iconTone="warning" title={`${steps.length} ${steps.length === 1 ? 'step' : 'steps'}, then the gate`} showInfo={false} description={said(plan.summary)} />
        </Flow>
        <Flow inset>
          <ModelChoice after={plan.after} value={model} onChange={setModel} />
        </Flow>
        {editing ? (
          <Flow inset>
            <Input multiline label="The brief the agent gets" value={brief} onChange={setBrief} />
          </Flow>
        ) : (
          <Flow as="ol" gap={0} inset aria-label={`The plan: ${plan.title}`}>
            {[...steps, { id: 'gate', title: 'Run the gate on the agent’s copy', line: 'Then a reviewer accepts or undoes it on Work' }].map((x, i, all) => (
              // numbered BELLA Steps, as a session's plan on Work shows them (25 Nov: a plain numbered list read as undesigned
              // and off brand). Nothing has run yet, so every step is still to do.
              <Step key={x.id} layout="vertical" number={i + 1} state="pending" title={x.title} detail={x.line} showLineAbove={i > 0} showConnector={i < all.length - 1} />
            ))}
          </Flow>
        )}
      </Flow>
    </ReadingDrawer>
  );
}

/* "What is now true" per run, kept in this browser (a convenience: the toast falls back to the run's title) */
const DONE_KEY = 'chip-done-says';
export function rememberDoneSays(id, text) {
  try {
    const all = JSON.parse(localStorage.getItem(DONE_KEY) ?? '{}');
    all[id] = text;
    localStorage.setItem(DONE_KEY, JSON.stringify(Object.fromEntries(Object.entries(all).slice(-40))));
  } catch {}
}
export function doneSaysOf(id) {
  try {
    return JSON.parse(localStorage.getItem(DONE_KEY) ?? '{}')[id] ?? null;
  } catch {
    return null;
  }
}

/** Mounted once at the root: shows the plan any page asked for, and its toast. */
export default function RunPlanHost() {
  const [plan, setPlan] = useState(null);
  const [toast, setToast] = useState(null);
  useEffect(() => {
    const on = (e) => setPlan((p) => (p ? (e.detail.resolve(null), p) : e.detail));
    window.addEventListener('chip:plan', on);
    return () => window.removeEventListener('chip:plan', on);
  }, []);
  // leaving the page closes its plan (26 Nov: it stayed open over the next page and over the board on the way back);
  // nothing was approved, so nothing runs
  useEffect(() => {
    if (!plan) return undefined;
    const at = window.location.hash.split('?')[0];
    const left = () => {
      if (window.location.hash.split('?')[0] === at) return;
      plan.resolve(null);
      setPlan(null);
    };
    window.addEventListener('hashchange', left);
    return () => window.removeEventListener('hashchange', left);
  }, [plan]);
  const done = ({ run, error, closed, toast: t }) => {
    if (closed) plan.resolve(null);
    else if (error) plan.reject(error);
    else plan.resolve(run);
    setPlan(null);
    if (t) setToast(t);
  };
  return (
    <>
      {plan ? <RunPlan key={plan.title} plan={plan} onDone={done} /> : null}
      {toast ? (
        <Toasts>
          {/* Take me to the board opens Work on this run's card: scrolled to, outlined, opened (#/work?card=<id>, her test 24 Nov) */}
          <Toast tone={toast.tone} duration={toast.action ? 0 : undefined} onClose={() => setToast(null)} action={toast.action ? { label: toast.action.label, onClick: () => (toast.action.onClick(), setToast(null)) } : toast.card ? { label: 'Take me to the board', onClick: () => ((window.location.hash = `#/work?card=${encodeURIComponent(toast.card)}`), setToast(null)) } : undefined}>
            {toast.text}
          </Toast>
        </Toasts>
      ) : null}
    </>
  );
}
