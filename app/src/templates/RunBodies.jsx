// A run's drawer, by how it stands (26 Nov 2026, "I can start it but then the drawer is empty way too long"):
//   RunLive     while it works: where it is (step n of 4, time so far), the bar, the four steps with the live line under
//               the current one, and the last things the agent did. It redraws every second; the page reads the run again
//               every 3 s.
//   RunNothing  when it changed nothing: why in one line, then the agent's notes in full. A result, not a failure.
// Built from BELLA parts only; the words come from the run's own record (runWords.js).
import { useEffect, useState } from 'react';
import Marker from '@bella/components/Marker/Marker';
import Progress from '@bella/components/Progress/Progress';
import SectionHead from '@bella/components/SectionHead/SectionHead';
import Step from '@bella/components/Step/Step';
import TextStack from '@bella/components/TextStack/TextStack';
import Flow from './Flow.jsx';
import { elapsed, fullNotes, liveRun, whyNothing } from '../runWords.js';

export function RunLive({ run }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, []);
  const v = liveRun(run);
  // the newest action is the live line itself; the list under the steps is what came before it
  const before = v.did.filter((w, i) => i > 0 || w !== v.now);
  return (
    <Flow gap={24} inset>
      <Flow gap={12}>
        <TextStack
          body={
            <>
              <Marker>{`Step ${v.at + 1} of ${v.total}`}</Marker>
              {`, ${v.left} left · ${v.since} so far.`}
            </>
          }
        />
        <Progress label="Run progress" value={`${v.done} of ${v.total} steps done`} fill={Math.round((100 * v.done) / v.total)} tone="info" />
      </Flow>
      <Flow as="ol" gap={0} aria-label="The run's steps">
        {v.steps.map((s, i) => (
          <Step
            key={s.title}
            layout="vertical"
            number={i + 1}
            title={s.title}
            state={s.state}
            selected={s.state === 'current'}
            detail={s.state === 'current' ? <span aria-live="polite">{`Now: ${v.now}`}</span> : undefined}
            showLineAbove={i > 0}
            showConnector={i < v.steps.length - 1}
          />
        ))}
      </Flow>
      {before.length ? (
        <Flow gap={8}>
          <SectionHead title="Just before" titleLevel={3} number={v.actions} words={v.actions === 1 ? 'action so far' : 'actions so far'} />
          <Flow as="ul" gap={4} bullets aria-label="What the agent did just before, newest first">
            {before.map((w, i) => (
              <li key={`${i}-${w}`}>
                <TextStack body={w} />
              </li>
            ))}
          </Flow>
        </Flow>
      ) : null}
    </Flow>
  );
}

export function RunNothing({ run, children }) {
  const notes = fullNotes(run.summary);
  const actions = (run.steps ?? []).filter((s) => s.claude).length;
  const why = whyNothing(run.summary);
  return (
    <Flow gap={24}>
      <Flow gap={4} inset>
        <TextStack
          body={
            <>
              <Marker>Nothing to change</Marker>
              {`. ${why}`}
            </>
          }
        />
        <TextStack subtitle={[run.durationMs != null ? `Took ${elapsed(run.durationMs)}` : null, actions ? `${actions} ${actions === 1 ? 'action' : 'actions'}` : null, 'nothing committed'].filter(Boolean).join(' · ')} />
      </Flow>
      {/* the run's questions, if it asked any: bare, so their groups sit on the drawer's own edge */}
      {children}
      {notes.length ? (
        <Flow gap={8} inset>
          <SectionHead title="Agent notes" titleLevel={3} />
          {/* every line, open: nothing folds, so no heading ever stands over nothing */}
          <Flow as="ul" gap={8} bullets aria-label="The agent’s notes">
            {notes.map((n, i) => (
              <li key={i}>
                <TextStack body={n.heading ? <strong>{n.heading}</strong> : n.label ? <><strong>{n.label}</strong>{`: ${n.words}`}</> : n.words} />
              </li>
            ))}
          </Flow>
        </Flow>
      ) : null}
    </Flow>
  );
}
