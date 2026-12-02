// Work's drawer, in the new shell: what a board card opens, so no click on
// Work or Health leaves for the old app (user test 21 Nov, item 1). Built from
// published CHIP · Dashboard:
//   - a fix to review: Flow 12 "3 · A session's run: Accept or Undo"
//     (791:264033): title, who and when, the one-line outcome, the gate, the
//     change, and Undo then Accept at the bottom right. Undo is secondary,
//     never the primary blue; Accept keeps the branch (merging stays a
//     maintainer's own step, so the drawer says so).
//   - a check that failed: the same drawer, its why and the change CHIP
//     proposes, with Run the fix (CHIP makes the branch, through the gate).
//   - a pull or other command: Flow 12 "4 · Terminal" (791:264846), the
//     shell opened in its repo with the command typed, not run.
// Server calls are the old review sheet's (/review/:check, /runs/:id and
// their accept, keep and undo), so nothing about what a click does changes.
import { Fragment, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import FloatingPanel from '@bella/components/FloatingPanel/FloatingPanel';
import Drawer from '@bella/components/Drawer/Drawer';
import ReadingDrawer, { ReadingGroups } from '../templates/ReadingDrawer.jsx';
import Button from '@bella/components/Button/Button';
import CodeBlock from '@bella/components/CodeBlock/CodeBlock';
import EmptyState from '@bella/components/EmptyState/EmptyState';
import TextStack from '@bella/components/TextStack/TextStack';
import SectionHead from '@bella/components/SectionHead/SectionHead';
import Disclosure from '@bella/components/Disclosure/Disclosure';
import ListRow from '@bella/components/ListRow/ListRow';
import TourStep from '@bella/components/TourStep/TourStep';
import Step from '@bella/components/Step/Step';
import StatCard from '@bella/components/StatCard/StatCard';
import Progress from '@bella/components/Progress/Progress';
import Flow from '../templates/Flow.jsx';
import { plainStop } from '../runClock.js';
import { afterSteps } from './workModel.js';
import { RunLive, RunNothing } from '../templates/RunBodies.jsx';
import { useRunFollowUp } from '../templates/RunFollowUp.jsx';
import { changedNothing } from '../runRules.js';
import { clearRunNotice } from '../templates/runNotice.js';
import { planRun } from '../templates/RunPlan.jsx';
import { Words, AnswerLines } from '../templates/useAsk.jsx';
import ActionChip from '@bella/components/ActionChip/ActionChip';
import { TermScreen } from '../Terminal.jsx';
import { keyPhrases } from '../templates/keyPhrase.js';
import { markOf } from '../templates/marks.js';
import Keyed from '../templates/Keyed.jsx';
import { MAIN_LINE, actLabel, githubAndTell, viewUrl } from './githubActions.js';

const POST = { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' };
// when it ran, with its day: "today 10:26", "20 Nov, 19:04"
const when = (t) => {
  if (!t) return null;
  const d = new Date(t);
  const time = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  return d.toDateString() === new Date().toDateString() ? `today ${time}` : `${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}, ${time}`;
};
// an agent's report reads as words: no markdown marks or code ticks, every sentence kept
const plainNotes = (t) => String(t ?? '').replace(/\*\*|`/g, '').replace(/^\s*-\s*/gm, '').replace(/\s+/g, ' ').trim();
const firstLine = (t) => plainNotes(t).split(/(?<=\.)\s/)[0];
/* Why the gate stopped a run, from its own log, in the approved drawer's shape (Flow 12, 791:264033):
   one strong line, then the facts on one meta line (how many tests, which file, whether the agent
   touched it). Plain words, never the log. */
function gateReason(d) {
  const log = String(d.gate?.log ?? '');
  const files = [...new Set([...log.matchAll(/at (src\/[\w./-]+\.(?:tsx?|jsx?))/g)].map((m) => m[1]))];
  const n = Number(log.match(/Test Suites:\s*(\d+) failed/)?.[1] ?? 0);
  const what = n ? `${n} story ${n === 1 ? 'test' : 'tests'} ${/timeout/i.test(log) ? 'timed out' : 'failed'}` : 'a gate check failed';
  const touched = files.some((f) => (d.files ?? []).some((c) => String(c).endsWith(f)));
  return {
    line: 'BELLA’s **gate stopped** the commit. Nothing was kept.',
    facts: [what, ...files.map((f) => f.split('/').pop()), files.length && !touched ? 'not a file the agent changed' : null].filter(Boolean).join(' · '),
  };
}
const said = async (r) => {
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || 'CHIP did not answer');
  return d;
};

/* A unified diff, file by file: its path, new / deleted / changed, lines added and removed, and the
   hunks only (the git headers become the file row, so the code starts at the change). */
export function parseDiff(diff) {
  return String(diff ?? '')
    .split(/^(?=diff --git )/m)
    .filter((f) => f.startsWith('diff --git'))
    .map((f) => {
      const path = f.match(/^\+\+\+ b\/(.+)$/m)?.[1] ?? f.match(/^--- a\/(.+)$/m)?.[1] ?? f.match(/^diff --git a\/(\S+)/)?.[1];
      const body = f.slice(f.search(/^@@/m) >= 0 ? f.search(/^@@/m) : f.length).trimEnd();
      const lines = body.split('\n');
      const add = lines.filter((l) => l.startsWith('+')).length;
      const del = lines.filter((l) => l.startsWith('-')).length;
      const kind = /^new file mode/m.test(f) ? 'new' : /^deleted file mode/m.test(f) ? 'deleted' : 'changed';
      return { path, kind, add, del, body };
    });
}
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const fileLine = (f) => (f.kind === 'new' ? `new · ${plural(f.add, 'line')}` : f.kind === 'deleted' ? `deleted · ${plural(f.del, 'line')}` : `${f.add} added · ${f.del} removed`);

/* "Help me understand" for a diff (her mock, 19 Nov): what each part of the change means, a step at a
   time, numbered. Only the parts this diff has. */
function diffSteps(f) {
  const hunk = f.body.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,(\d+))? @@/m);
  return [
    'The line above the code is the file the change is in. Each / is a folder inside the one before.',
    hunk ? `The line starting @@ says where the change sits: from line ${hunk[2]} of the file${hunk[3] ? `, ${hunk[3]} lines` : ''}.` : null,
    f.add ? `Lines starting + are added. They have the green band.` : null,
    f.del ? `Lines starting − are taken out. They have the red band.` : null,
    'Lines with neither mark are unchanged, there to show where it sits.',
  ].filter(Boolean);
}

function Tour({ steps, onClose }) {
  const [i, setI] = useState(0);
  const end = i === steps.length - 1;
  return (
    <TourStep number={i + 1} count={`${i + 1} of ${steps.length}`} isEnd={end} onBack={i ? () => setI(i - 1) : undefined} onNext={() => (end ? onClose() : setI(i + 1))} onClose={onClose}>
      {steps[i]}
    </TourStep>
  );
}

/* Code as proof (her 21 Nov: "apply the design from the help me understand and things like we did in
   the history"): one plain line on what the change shows, then the change folded: a row per file
   (name, new · 57 lines), each file's code with its added and removed bands, and Help me understand. */
function Change({ diff, proves, branch }) {
  const files = parseDiff(diff);
  const [tour, setTour] = useState(null);
  if (!files.length) return null;
  return (
    <Flow gap={8}>
      {/* Figma Flow 12 heads each drawer group with a Section head (parts-motion read 791:264033) */}
      <SectionHead title="What changed" titleLevel={3} />
      <TextStack body={proves} />
      {branch ? <TextStack subtitle={`Branch ${branch}`} /> : null}
      <Disclosure flush title="Show the change" summary={plural(files.length, 'file')}>
        <Flow gap={16}>
          <Flow as="ul" gap={4} aria-label="Files it changes">
            {files.map((f) => (
              <ListRow key={f.path} layout="stacked" title={f.path.split('/').pop()} description={fileLine(f)} />
            ))}
          </Flow>
          {files.map((f) => (
            <Flow key={f.path} gap={8}>
              <Flow direction="row">
                <Button variant="tertiary" size="sm" onClick={() => setTour(tour === f.path ? null : f.path)}>
                  Help me understand
                </Button>
              </Flow>
              {tour === f.path ? <Tour steps={diffSteps(f)} onClose={() => setTour(null)} /> : null}
              <CodeBlock code={f.body} language="diff" title={f.path} copy />
            </Flow>
          ))}
        </Flow>
      </Disclosure>
    </Flow>
  );
}

/* The agent's notes, in the chat answer's shape (her 21 Nov: "follow the pattern from history and
   chat"; Figma Flow 12 Agent notes): its first sentence as the verdict with the key phrase bold, then
   three bullets at most (what it asks first, then what it could not do, then the rest), a chip to say
   yes to what it asks. The rest of the notes are lines to pick, the History pattern (her app review,
   24 Nov 15:20: the notes were too long): one row per line with its label, and the row she picks
   opens its words under it. Everything is the agent's own words, cut, never rewritten. */
const unticked = (t) => String(t ?? '').replace(/`/g, '');
const sentence1 = (t) => unticked(t).split(/(?<=[.!?])\s+/)[0];
/** The notes as lines: each paragraph or "- " item, with its bold label (or its file, or its first words) and its words. */
export function noteLines(text) {
  const out = [];
  let group = null;
  for (const raw of String(text ?? '').split('\n')) {
    const line = raw.trim();
    if (!line) {
      group = null;
      continue;
    }
    const item = /^[-*]\s+/.test(line);
    const body = line.replace(/^[-*]\s+/, '');
    // "Files created (nothing else changed):" heads the items under it
    if (!item && /:$/.test(body) && !/\*\*/.test(body)) {
      group = body.replace(/:$/, '');
      continue;
    }
    if (!item && !/^\s/.test(raw)) group = null;
    const bold = body.match(/^\*\*(.+?)\*\*:?\s*(.*)$/);
    const file = body.match(/^`([^`]+)`(?:\s*\([^)]*\))?:\s*(.*)$/);
    const named = !bold && !file ? body.match(/^([A-Z][\w -]{1,24}):\s+(.+)$/) : null;
    const label = bold ? bold[1].replace(/[.:]$/, '') : file ? file[1].split('/').pop() : named ? named[1] : null;
    const words = (bold ? bold[2] : file ? file[2] : named ? named[2] : body).replace(/\*\*/g, '');
    // "- **Biggest findings:**" with nothing after it heads the items under it
    if (label && !words.trim()) {
      group = label;
      continue;
    }
    const short = label ?? unticked(words).split(/\s+/).slice(0, 7).join(' ').replace(/[.,:;]$/, '') + (unticked(words).split(/\s+/).length > 7 ? '…' : '');
    out.push({ label: group && !label ? `${group}: ${short}` : short, named: !!label, words: unticked(words), group, ask: /your say|want you|should I|if you want|say if|\?\s*$/i.test(words), stuck: /could not|couldn.t|not done|not inspected|blocked/i.test(`${group ?? ''} ${label ?? ''} ${words}`) });
  }
  return out;
}

function shapeNotes(t) {
  const text = String(t ?? '').trim();
  if (!text) return null;
  const lines = noteLines(text);
  const sentences = unticked(text.split(/\n\s*\n/)[0]).split(/(?<=[.!?])\s+/).filter(Boolean);
  const verdict = sentences[0] ?? '';
  const rest = lines.slice(1);
  const questions = rest.filter((l) => l.ask).map((l) => ({ label: l.label, line: sentence1(l.words) }));
  // the three that matter first: what it asks, what it could not do, then the rest in its own order; Applied and Changed
  // are the report's footer, never a summary point
  const footer = (l) => /^(applied|changed)\b/i.test(l.label) || /^(applied|changed):/i.test(l.words);
  const pick = [...rest.filter((l) => l.ask), ...rest.filter((l) => !l.ask && l.stuck), ...rest.filter((l) => !l.ask && !l.stuck && !footer(l))];
  const bullets = [...new Set(pick.map((l) => (l.named ? `**${l.label}**: ${sentence1(l.words)}` : sentence1(l.words))))];
  // too few lines: the lead's next sentences say it
  for (const x of sentences.slice(1)) if (bullets.length < 3) bullets.push(x);
  // the words that say the outcome, by the same rule as History (the marker marks what matters, 22 Nov)
  const key = keyPhrases(verdict, { max: 1 })[0];
  const bold = key ? `${verdict.slice(0, key.at)}**${key.text}**${verdict.slice(key.at + key.text.length)}` : verdict;
  return { verdict: bold, bullets: bullets.slice(0, 3), questions, lines: rest.length ? lines : [] };
}

function Notes({ summary, onAnswer }) {
  const n = shapeNotes(summary);
  const [picked, setPicked] = useState(null);
  if (!n) return null;
  return (
    <Flow gap={8}>
      <SectionHead title="Agent notes" titleLevel={3} />
      <AnswerLines shaped={n} />
      {n.questions.length && onAnswer ? (
        <Flow direction="row" gap={8} wrap aria-label="Add what the agent asked">
          {n.questions.map((q) => (
            <ActionChip key={q.label} onClick={() => onAnswer(q)}>
              {n.questions.length === 1 ? 'Yes, add it' : `Add: ${q.label}`}
            </ActionChip>
          ))}
        </Flow>
      ) : null}
      {n.lines.length ? (
        <Disclosure flush title="Every line of the notes" summary={plural(n.lines.length, 'line')}>
          {/* History's pattern: pick a line and it explains itself under it */}
          <Flow gap={4} as="ul" aria-label="The agent’s notes, a line at a time">
            {n.lines.map((l, i) => (
              <Fragment key={i}>
                <ListRow layout="stacked" divider title={l.label} selected={picked === i} onClick={() => setPicked(picked === i ? null : i)} />
                {picked === i && l.words ? (
                  <li aria-live="polite" style={{ listStyle: 'none' }}>
                    <TextStack body={<Words text={l.words} />} />
                  </li>
                ) : null}
              </Fragment>
            ))}
          </Flow>
        </Disclosure>
      ) : null}
    </Flow>
  );
}

/* A fix waiting on a reviewer, from a check (review card) or an agent run. */
function useItem(item, tick) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    if (!item || item.kind === 'terminal' || item.kind === 'github') return undefined;
    let live = true;
    setError(null);
    fetch(item.kind === 'run' ? `/runs/${encodeURIComponent(item.id)}` : `/review/${encodeURIComponent(item.check)}`)
      .then(said)
      .then((d) => live && setData(d))
      .catch((e) => live && setError(e.message));
    return () => {
      live = false;
    };
  }, [item, tick]);
  return { data, error };
}

/* The drawer's words and actions for one fix, in one shape for checks and runs. */
function shapeOf(item, d) {
  if (item.kind === 'run') {
    const waiting = d.status === 'passed';
    const failed = d.status === 'failed' || d.status === 'login';
    // finished without changing a file: a result, not a failure (26 Nov); its own body (templates/RunBodies.jsx)
    const nochange = changedNothing(d);
    const going = ['starting', 'running', 'gate'].includes(d.status);
    return {
      title: d.title,
      status: ['Agent', d.model && d.model !== 'claude' ? `model ${d.model.replace(/^(local|openrouter):/, '')}` : null, d.from ? `from ${d.from}` : null, d.startedAt ? `${going ? 'started' : 'ran'} ${when(d.startedAt)}` : null].filter(Boolean).join(' · '),
      going,
      nochange,
      run: d,
      // the outcome in one plain line: a gate stop names its tests and file; the agent's notes fold, whole
      outcome: failed ? (d.gate && d.gate.passed === false ? gateReason(d).line : `${plainStop(d.error ?? 'The run stopped before it finished')}. **Nothing was kept.**`) : d.status === 'kept' ? 'Accepted: **the branch is kept**.' : d.status === 'passed' ? (firstLine(d.summary) ? `**Gate passed**: ${firstLine(d.summary)}` : '**The gate passed.**') : d.status === 'closed' ? `**Closed**: ${d.closedWhy ?? 'nothing is left to decide'}.` : null,
      gate: d.gate?.passed ? `Gate passed · ${d.sha ? '1 commit' : 'no commit'}` : failed && d.gate && d.gate.passed === false ? gateReason(d).facts : null,
      notes: d.summary ?? null,
      // what to do about a run that stopped, from its record
      todo: failed ? d.todo ?? null : null,
      // what the change shows, in one line: what the agent wrote and what the gate made of it
      proves: `The agent ${failed ? 'wrote' : 'made'} ${plural(parseDiff(d.diff).length, 'file')}${d.gate ? (d.gate.passed ? '; BELLA’s gate ran on them and passed.' : '; BELLA’s gate didn’t pass them, so none of it is kept.') : '.'}`,
      // a run that changed nothing starts again only from here, its own record (the server asks which record)
      again: (failed || nochange) && d.brief ? { brief: d.brief, title: d.title, from: d.from, ...(nochange ? { again: d.id } : {}), ...(failed && d.otherModel ? { after: d.model ?? 'claude' } : {}) } : null,
      id: d.id,
      diff: d.diff ?? null,
      branch: d.branch,
      can: waiting ? 'decide' : going ? 'stop' : null,
      kept: d.status === 'kept',
      after: afterSteps(d),
    };
  }
  const decide = d.state === 'accepted' && !d.kept;
  return {
    title: d.title ?? d.check,
    status: ['From CHIP’s checks', d.ranAt ? `ran ${when(d.ranAt)}` : null].filter(Boolean).join(' · '),
    // CHIP never merges: the primary keeps the branch for a maintainer to merge (audit, 21 Nov)
    merge: decide,
    gate: d.state === 'accepted' ? `Gate passed · ${d.sha ? '1 commit' : 'no commit'}` : null,
    outcome: decide ? `**The gate passed.** The fix is on its own branch, ${d.branch}.` : d.state === 'accepting' ? 'Making the fix on its own branch. About 3 minutes.' : d.failure ?? d.summary ?? null,
    why: d.why ?? null,
    change: d.change?.sentence ?? null,
    files: d.change?.files ?? [],
    branch: d.branch,
    can: decide ? 'decide' : (d.state === 'failed' || d.state === 'improve') && d.change ? 'run' : null,
    kept: !!d.kept,
    thisWill: d.thisWill,
  };
}

function FixDrawer({ item, onClose, onNotice, onChanged, onAccepted }) {
  const [tick, setTick] = useState(0);
  const [busy, setBusy] = useState(null);
  const { data, error } = useItem(item, tick);
  // a run that is going is read again every 3 s, so its step and its Stop stay current
  // after her Accept it keeps reading until the last after-Accept step (specs, docs, commit, Storybook, Figma, sync)
  const going = item.kind === 'run' && (['starting', 'running', 'gate'].includes(data?.status) || afterSteps(data)?.state === 'working');
  const follow = useRunFollowUp(item.kind === 'run' && ['passed', 'kept', 'nochange', 'closed'].includes(data?.status) ? data : null);
  useEffect(() => {
    if (!going) return undefined;
    const t = setInterval(() => setTick((n) => n + 1), 3000);
    return () => clearInterval(t);
  }, [going]);
  const shell = (label, status, body, footer, footerNote) => (
    <ReadingDrawer open onClose={onClose} label={label} status={status} footer={footer} footerNote={footerNote}>
      {body}
    </ReadingDrawer>
  );
  // a poll that fails while she is watching keeps what is on screen; the next one catches up
  if (error && !data) return shell('Fix', undefined, <Flow inset><EmptyState size="lane" title="Couldn’t open this one" line="CHIP didn’t answer just now. Close it and try again." /></Flow>);
  if (!data) return shell('Fix', undefined, <Flow inset><EmptyState size="lane" title="Opening it" line="Reading the fix from CHIP." /></Flow>);
  const s = shapeOf(item, data);
  const act = async (verb, done) => {
    setBusy(verb);
    try {
      const base = item.kind === 'run' ? `/runs/${encodeURIComponent(item.id)}` : `/review/${encodeURIComponent(item.check)}`;
      await said(await fetch(`${base}/${verb}`, POST));
      onNotice({ tone: 'success', title: done.title, message: done.message });
      // Accept: the drawer closes and the card leaves the board (motion item 6)
      // Accept on a run: the drawer stays open on its after-Accept steps; anything else leaves the board
      if (verb === 'keep' && onAccepted && item.kind !== 'run') return onAccepted();
      onChanged();
      setTick((t) => t + 1);
    } catch (e) {
      onNotice({ tone: 'danger', title: 'That didn’t go through', message: `${e.message.replace(/\.$/, '')}. Nothing changed.` });
    } finally {
      setBusy(null);
    }
  };
  // a failed run goes again with its own brief: its plan opens first (approve, edit or close), then a new run
  const again = async (a) => {
    setBusy('again');
    try {
      const run = await planRun({ ...a, subtitle: `${a.after ? 'Run it on another model' : 'Run again'} · the same brief, on a new branch` });
      if (run) {
        onChanged();
        onClose();
      }
    } catch (e) {
      if (!e.shown) onNotice({ tone: 'danger', title: 'Not started', message: `${e.message}.` });
    } finally {
      setBusy(null);
    }
  };
  const footer =
    s.can === 'decide' ? (
      <>
        {follow?.marked ? follow.footer : null}
        <Button variant="secondary" disabled={!!busy} onClick={() => act('undo', { title: 'Undone', message: `The branch ${s.branch} is gone; nothing else changed.` })}>
          {busy === 'undo' ? 'Undoing…' : 'Undo'}
        </Button>
        <Button variant="primary" disabled={!!busy} onClick={() => act('keep', { title: s.merge ? 'Kept for merging' : 'Accepted', message: `${s.branch} is kept. Merging it is a maintainer’s step in git.` })}>
          {busy === 'keep' ? (s.merge ? 'Keeping…' : 'Accepting…') : s.merge ? 'Keep branch' : 'Accept'}
        </Button>
      </>
    ) : s.can === 'stop' ? (
      // a running run keeps its footer (her review, 24 Nov): Open on board (its card with the live steps) and Stop;
      // nothing is kept on Stop, the branch stays for a look
      <>
        {s.id ? (
          <Button variant="tertiary" onClick={() => (onClose?.(), (window.location.hash = `#/work?card=${encodeURIComponent(s.id)}`))}>
            Open on board
          </Button>
        ) : null}
        <Button variant="secondary" disabled={!!busy} onClick={() => act('stop', { title: 'Stopped', message: `${s.title}: the agent stopped. Nothing was kept.` })}>
          {busy === 'stop' ? 'Stopping…' : 'Stop'}
        </Button>
      </>
    ) : s.nochange ? (
      <>
        {follow?.footer ?? null}
        {s.again && !follow?.footer ? (
          <Button variant="tertiary" disabled={!!busy} onClick={() => again(s.again)}>
            {busy === 'again' ? 'Opening…' : 'Start again'}
          </Button>
        ) : null}
        {/* Done: she has read it, so the notice at the top of the page goes too */}
        <Button variant={follow?.footer ? 'secondary' : 'primary'} onClick={() => (clearRunNotice(s.id), onClose())}>
          Done
        </Button>
      </>
    ) : s.again ? (
      <Button variant="primary" disabled={!!busy} onClick={() => again(s.again)}>
        {busy === 'again' ? 'Starting…' : s.again.after ? 'Run on another model' : 'Run again'}
      </Button>
    ) : s.kept && follow?.footer ? (
      follow.footer
    ) : s.can === 'run' ? (
      <>
        <Button variant="primary" disabled={!!busy} onClick={() => act('accept', { title: 'Started', message: 'CHIP is making the fix on its own branch. It shows here when the gate has passed.' })}>
          {busy === 'accept' ? 'Starting…' : 'Run the fix'}
        </Button>
      </>
    ) : null;
  // what the footer's action does, at the left of its row (23 Nov evening: drawer actions in the footer, one row)
  const footerNote =
    s.can === 'decide'
      ? `${s.merge ? 'Keep branch' : 'Accept'} keeps the branch; Undo deletes it.`
      : s.can === 'stop'
        ? 'Running; Stop keeps nothing.'
        : s.nochange
          ? follow?.footerNote ?? 'Nothing was changed or committed.'
          : s.kept && follow?.footer
            ? follow.footerNote
            : s.again
          ? 'Opens the same plan; nothing runs until you approve it.'
          : undefined;
  // Add it: a new run on the same brief with the agent's question and her answer added
  const answer = item.kind === 'run' && data.brief ? (q) => again({ title: `${data.title}: ${q.label}`, from: data.from, brief: `${data.brief}\n\n---\nThe last run asked: ${q.label}. ${q.line}\nElleta's answer: add it.` }) : undefined;
  // by how the run stands: live while it works, why and the notes when nothing was needed, else the fix to review
  const body = s.going ? (
    <RunLive run={s.run} />
  ) : s.nochange ? (
    <RunNothing run={s.run}>{follow?.body}</RunNothing>
  ) : (
    <FixBody s={s} onAnswer={answer} follow={follow} />
  );
  return shell(s.title, s.status, body, footer ?? undefined, footer ? footerNote : undefined);
}

/* The approved drawer's order (Flow 12, 791:264033): the outcome in one strong line with its facts
   under it, what changed, then the agent's notes. */
function FixBody({ s, onAnswer, follow }) {
  // one left edge with the sheet's title (audit 4, item 5): each block takes the inset; the questions' groups bring theirs
  return (
    <Flow gap={24}>
      {s.outcome || s.kept ? (
        <Flow gap={4} inset>
          {s.outcome ? <TextStack body={<Words text={s.outcome} />} /> : null}
          {s.gate ? <TextStack subtitle={s.gate} /> : null}
          {s.todo ? <TextStack body={<Words text={`**What to do**: ${s.todo}.`} />} /> : null}
          {s.kept ? <TextStack body={s.run?.landed === true ? 'Accepted, and its change is in BELLA.' : 'Merging and pushing stay with a maintainer.'} /> : null}
        </Flow>
      ) : null}
      {follow?.body}
      <Flow gap={24} inset>
      {s.after ? (
        // after Accept: what CHIP does next, live, one numbered step each, until the last one
        <Flow gap={8}>
          <Progress label={s.after.state === 'done' ? `All ${s.after.total} after-Accept steps done` : s.after.state === 'error' ? `Stopped at step ${s.after.done + 1} of ${s.after.total}` : `${s.after.done} of ${s.after.total} after-Accept steps done`} fill={Math.round((100 * s.after.done) / Math.max(s.after.total, 1))} tone={s.after.state === 'error' ? 'danger' : s.after.state === 'done' ? 'success' : 'info'} />
          <Flow as="ol" gap={0} aria-label="After Accept">
            {[
              ...s.after.finished.map((t) => ({ t, state: 'done' })),
              ...(s.after.state !== 'done' && s.after.now ? [{ t: s.after.now, state: s.after.state === 'error' ? 'failed' : 'current' }] : []),
              ...(s.after.state === 'working' ? s.after.left.map((t) => ({ t, state: 'pending' })) : []),
            ].map((x, i, all) => (
              <Step key={i} layout="vertical" number={i + 1} title={x.t} state={x.state} selected={x.state === 'current'} showLineAbove={i > 0} showConnector={i < all.length - 1} />
            ))}
          </Flow>
        </Flow>
      ) : null}
      {s.why ? (
        <Flow gap={8}>
          <SectionHead title="Why" titleLevel={3} />
          <TextStack body={s.why} />
        </Flow>
      ) : null}
      {s.change ? (
        <Flow gap={8}>
          <SectionHead title="What changed" titleLevel={3} />
          <TextStack body={s.change} subtitle={s.files?.length ? s.files.join(' · ') : undefined} />
        </Flow>
      ) : null}
      {s.diff ? <Change diff={s.diff} proves={s.proves} branch={s.branch} /> : null}
      {/* a run whose questions CHIP asks above has one place to answer them, never a second "add it" start */}
      {s.notes ? <Notes summary={s.notes} onAnswer={s.run?.questions?.length ? undefined : onAnswer} /> : null}
      {s.merge ? <TextStack subtitle="CHIP doesn’t merge. Keep branch marks it ready for a maintainer to merge in git; Undo deletes it." /> : null}
      {s.can === 'run' && s.thisWill ? <TextStack subtitle={`Run the fix will ${s.thisWill}`} /> : null}
      </Flow>
    </Flow>
  );
}

// CHIP never types a push: a push is outward-facing, so she types it herself (click test, 22 Nov)
const NO_TYPE = /\bgit\s+push\b/;

/* A GitHub card's View (26 Nov): readable by a designer first and a developer second. The drawer template: title,
   one-line answer, a picture (the pull request's own when it has one, else the amount), then the groups in this order
   (what changes for the people using it, why, what it touches, the risk, how to undo it, what cannot happen), one open
   at a time, and the branch, commits, files and diff only behind "For developers". The button is in the footer at the
   right edge, its one-line helper at the left. Everything is read from the commits; where CHIP cannot tell, it says Not
   measured. */
const HEAD = {
  push: (v) => `Save ${v.name} to GitHub?`,
  accept: (v) => (v.intoMain ? v.title : `Accept “${v.title}” into ${v.base}?`),
  update: (v) => `Get ${v.name}’s latest from GitHub?`,
  undo: (v) => `Take back your last save of ${v.name}?`,
  revert: (v) => `Take back pull request #${v.number}?`,
  close: (v) => `Close ${v.count === 1 ? 'the old pull request' : `${v.count} old pull requests`}?`,
  reopen: (v) => `Open ${v.count === 1 ? 'the pull request' : `${v.count} pull requests`} again?`,
};
const FIRST = 10; // a long list shows ten and the way to the rest, with the way back at its head
function Bullets10({ list, label }) {
  const [all, setAll] = useState(false);
  const shown = all ? list : list.slice(0, FIRST);
  return (
    <Flow gap={8}>
      {list.length > FIRST ? (
        <Flow direction="row" justify="end">
          <Button variant="tertiary" onClick={() => setAll((a) => !a)}>
            {all ? 'Show fewer' : `Show all ${list.length}`}
          </Button>
        </Flow>
      ) : null}
      <Flow as="ul" gap={4} bullets aria-label={label}>
        {shown.map((b, i) => (
          <li key={i}>
            <TextStack body={/\*\*/.test(b) ? <Words text={b} /> : <Keyed text={b} />} />
          </li>
        ))}
      </Flow>
    </Flow>
  );
}
const bullets = (list, label) => <Bullets10 list={list} label={label} />;
const hitLine = (h) => `**${h.what.replace(/^\w/, (c) => c.toUpperCase())}** in ${h.place ?? h.where}. ${h.fix}`;
const UNDO_WORDS = {
  push: 'Undo puts **one new change** on GitHub that takes these back out; nothing is erased.',
  accept: 'Undo opens a **new pull request** that takes it back; Accept that one to finish.',
  close: 'Undo **opens them again** on GitHub, as they were.',
  update: 'Nothing on GitHub changes. **A developer** can move this Mac back if needed.',
  undo: '**Push** the same changes again from a new card.',
  revert: '**Close** the new pull request if you change your mind.',
  reopen: '**Close** them again from the card.',
};
// a pull request into main: CHIP reads it and can close it; the merge is made on GitHub
const UNDO_MAIN = 'CHIP merges nothing here. If you **Close** it, **Undo** opens it again.';
/** What cannot happen, in words true for this button, and what the scan found. */
function cannotOf(v) {
  const act = v.act;
  const n = v.scan?.checked;
  const files = v.scan?.binary ? `**Pictures** and other binary files (${v.scan.binary}) are checked by name only.` : null;
  const scan = v.scan ? (v.scan.ok ? `Scan: **clear**, ${n} ${n === 1 ? 'change' : 'changes'} checked.` : null) : null;
  if (act === 'push' || act === 'undo')
    return ['**Never main**: only this branch is sent.', '**Never forced**: GitHub’s history is never overwritten.', '**Nothing private**: every change is scanned for private words, keys, personal folders and emails before it goes.', scan ?? 'Scan: runs **when you press** the button; anything private stops it.', files];
  if (act === 'accept' && v.intoMain) return ['**No merge into main** from CHIP: main is merged on GitHub.', '**Close** merges nothing: the branch and work stay.', scan, files];
  if (act === 'accept') return ['**Only this pull request**, and only the version scanned.', '**Never forced**, and its branch stays on GitHub.', '**Nothing unchecked**: it waits until every check has passed.', scan, files];
  if (act === 'update') return ['**Nothing is sent** to GitHub.', 'Update only **adds** GitHub’s changes; if this Mac and GitHub both moved, it stops and says so.'];
  return ['**Nothing is merged or deleted**: branches and work stay.', 'Only the **pull requests listed here** are touched.', 'Scan: **nothing new** goes to GitHub but a short note.'];
}
export function githubGroups(v) {
  const t = v.touches ?? { parts: [], pages: [], other: [] };
  const stopped = v.scan && !v.scan.ok;
  const changes = [...(v.changes?.length ? v.changes : ['Not measured: the changes say nothing about it.']), v.pictures ? null : 'Pictures: **Not measured**. No before and after travels with these changes.'].filter(Boolean);
  const why = v.why?.length ? v.why : ['**Not measured**: the changes give no reason in their first sentence.'];
  const touches = [t.parts.length ? `**Parts**: ${t.parts.join(', ')}` : null, t.pages.length ? `**Pages**: ${t.pages.join(', ')}` : null, t.other.length ? `Also: ${t.other.join(', ')}` : null].filter(Boolean);
  const last = (stopped ? v.scan.hits.map(hitLine) : cannotOf(v)).filter(Boolean);
  // a group's count is how many lines it holds (BranchGroup draws it)
  const group = (name, list, label) => ({ name, count: list.length, body: bullets(list, label) });
  const groups = [
    group('What changes for people using it', changes, 'What changes'),
    group('Why', why, 'Why'),
    group('What it touches', touches.length ? touches : ['Not measured'], 'What it touches'),
    group(`Risk: ${v.risk?.word ?? 'Not measured'}`, [v.risk?.wrong ?? 'Not measured'], 'Risk'),
    group('How to undo it', [v.act === 'accept' && v.intoMain ? UNDO_MAIN : UNDO_WORDS[v.act]], 'How to undo it'),
    group(stopped ? 'What must be fixed first' : 'What can’t happen', last, 'What can’t happen'),
  ];
  // when something stops it, that group comes first, so it is the one open
  return stopped ? [groups[5], ...groups.slice(0, 5)] : groups;
}
function DevFold({ v }) {
  const d = v.dev ?? {};
  const toMain = v.act === 'accept' && v.intoMain;
  const goes = toMain ? `Branch ${d.branch} waits to be merged into ${d.to}` : v.act === 'accept' ? `Branch ${d.branch} is merged into ${d.to}` : v.act === 'update' ? `${d.to} comes to branch ${d.branch}` : `Branch ${d.branch} goes to ${d.to}`;
  const never = toMain ? 'CHIP never runs a merge into main.' : v.act === 'accept' ? 'gh pr merge --merge --match-head-commit; never --admin.' : v.act === 'update' ? 'Fast-forward only.' : 'No --force; main is never pushed from here.';
  return (
    <Flow inset>
      <Disclosure flush title="For developers" summary={d.prs ? `${d.prs.length} pull ${d.prs.length === 1 ? 'request' : 'requests'}` : `${d.branch} → ${d.to}`}>
        <Flow gap={12}>
          {d.prs ? (
            bullets(d.prs.map((p) => `#${p.number} ${p.title}${p.branch ? ` (${p.branch})` : ''}: ${typeof p.by === 'number' ? `replaced by #${p.by}` : p.by == null ? 'not merged' : v.act === 'revert' ? `in ${p.by}` : `already in ${p.by}`}`), 'Pull requests')
          ) : (
            <>
              <TextStack body={`${goes}${d.github ? ` on github.com/${d.github}` : ''}. ${never}`} />
              {v.scan && !v.scan.ok ? bullets(v.scan.hits.map((h) => `Found in ${h.where}`), 'Where the scan found it') : null}
              {bullets((d.commits ?? []).map((c) => `${c.sha} · ${when(c.date)} · ${c.subject}`), 'Commits')}
              {d.stat ? <CodeBlock code={d.stat} language="plain" title={`${d.files?.length ?? 0} ${d.files?.length === 1 ? 'file' : 'files'}`} lineNumbers={false} /> : null}
              {d.patch ? <CodeBlock code={d.patch} language="diff" title={d.patchCut ? 'Diff (first 400 lines)' : 'Diff'} /> : null}
            </>
          )}
        </Flow>
      </Disclosure>
    </Flow>
  );
}
function GitHubDrawer({ item, onClose, onNotice, onOpen }) {
  const [v, setV] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [tick, setTick] = useState(0); // read again after a refusal, so the drawer shows what stopped it
  useEffect(() => {
    let live = true;
    fetch(viewUrl(item))
      .then(async (r) => {
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw Object.assign(new Error(j.why ?? 'CHIP could not read it.'), { fix: j.fix });
        return j;
      })
      .then((j) => live && (setV(j), setError(null)))
      .catch((e) => live && setError({ why: e.message, fix: e.fix ?? 'Check CHIP and the connection, then try again.' }));
    return () => {
      live = false;
    };
  }, [item.act, item.repo, item.project, String(item.numbers), tick]);
  const act = item.act;
  // into main the View has no Accept: its one button closes the pull request (while it is still open)
  const toMain = act === 'accept' && !!v?.intoMain;
  const press = toMain ? 'close' : act;
  const blocked = toMain ? !v.open : !v || (v.scan && !v.scan.ok) || v.main || !!v.blocked || (act === 'update' && v.ff === false) || !v.count;
  const go = async () => {
    setBusy(true);
    // head: only the version shown here goes; newer changes mean reading View again
    const r = await githubAndTell({ act: press, repo: item.repo, branch: v?.dev?.branch ?? item.branch, head: v?.dev?.head, project: item.project, numbers: item.numbers }, { onNotice: (n) => onNotice?.(n), onOpen });
    setBusy(false);
    if (r.ok) onClose();
    else setTick((t) => t + 1);
  };
  const n = v?.count ?? 0;
  const changes = `${n} ${n === 1 ? 'change' : 'changes'}`;
  const where = v?.github ? `GitHub’s copy (${v.github})` : 'GitHub';
  const answer = !v
    ? null
    : {
        push: `**${changes}** ${n === 1 ? 'goes' : 'go'} to ${where}, on this branch only; **Undo** takes ${n === 1 ? 'it' : 'them'} back.`,
        accept: v.intoMain ? `${MAIN_LINE}: **${changes}** ${n === 1 ? 'waits' : 'wait'} for it there.` : `**${changes}** ${n === 1 ? 'goes' : 'go'} into **${v.base}**; **Undo** opens a pull request that takes ${n === 1 ? 'it' : 'them'} back.`,
        update: `**${changes}** from GitHub ${n === 1 ? 'comes' : 'come'} to this Mac; nothing on GitHub changes.`,
        undo: `**${changes}** from your last save ${n === 1 ? 'is' : 'are'} taken back in **one new change**.`,
        revert: `A **new pull request** takes ${changes} back; ${v.intoMain ? `nothing changes until you merge it on GitHub.` : 'nothing changes until you Accept it.'}`,
        close: `Closing changes **nothing in the app**; **Undo** opens ${n === 1 ? 'it' : 'them'} again.`,
        reopen: `**${n} pull ${n === 1 ? 'request' : 'requests'}** ${n === 1 ? 'opens' : 'open'} again on GitHub.`,
      }[act];
  const helper = !v
    ? ''
    : toMain
      ? v.open
        ? 'Close takes it off without merging.'
        : `${v.blocked.why} ${v.blocked.fix}`
      : v.main
      ? 'Main is never pushed from a card.'
      : v.blocked
        ? `${v.blocked.why} ${v.blocked.fix}`
        : v.scan && !v.scan.ok
          ? 'Fix what the scan found first.'
          : act === 'update' && v.ff === false
            ? 'This Mac and GitHub both moved; a developer combines them.'
            : !n
              ? 'Nothing left to do.'
              : { push: 'Scans again first; stops on anything private.', accept: 'Scans again; merges only what you read.', close: v.dev?.prs?.every((p) => p.by == null) ? 'Closes it without merging.' : 'Adds a note saying what replaced them.', undo: 'Scanned and saved the same way.', revert: 'Opens a pull request; merges nothing.', update: 'Adds GitHub’s changes only; never mixes.', reopen: 'Opens them as they were.' }[act];
  const measure = v ? (
    <StatCard icon="GitBranch" tone={v.scan && !v.scan.ok ? 'danger' : v.risk?.word === 'High' ? 'warning' : 'info'} title={toMain ? 'Waiting for main' : act === 'close' || act === 'reopen' ? 'Pull requests' : act === 'update' ? 'Coming from GitHub' : act === 'revert' ? 'Taken back' : 'Going to GitHub'} value={n} unit={act === 'close' || act === 'reopen' ? (n === 1 ? 'pull request' : 'pull requests') : n === 1 ? 'change' : 'changes'} context={`Risk: ${v.risk?.word ?? 'Not measured'}`} chart="none" />
  ) : undefined;
  return (
    <ReadingDrawer
      open
      onClose={onClose}
      label={v ? HEAD[act](v) : item.title ?? 'GitHub'}
      status={v ? [v.name ?? v.project, act === 'close' || act === 'reopen' ? `${n} pull ${n === 1 ? 'request' : 'requests'}` : changes].filter(Boolean).join(' · ') : undefined}
      answer={answer ? <Words text={answer} /> : undefined}
      picture={v?.pictures?.[0] ? <img src={v.pictures[0]} alt={`What ${v.title ?? 'this'} changes`} loading="lazy" /> : measure}
      footer={
        v ? (
          <Button variant="primary" disabled={blocked || busy} onClick={go}>
            {busy ? 'Working…' : actLabel[press]}
          </Button>
        ) : error ? (
          <Button variant="primary" onClick={() => (setError(null), setTick((t) => t + 1))}>
            Try again
          </Button>
        ) : undefined
      }
      footerNote={helper || undefined}
    >
      {error ? (
        <Flow inset>
          <EmptyState size="lane" title="Couldn’t read it" line={`${error.why} ${error.fix}`} />
        </Flow>
      ) : null}
      {!v && !error ? (
        <Flow inset>
          <EmptyState size="lane" title="Reading it" line={act === 'close' || act === 'reopen' || act === 'revert' ? 'Reading the pull requests on GitHub.' : 'Reading what changes and scanning it.'} />
        </Flow>
      ) : null}
      {v ? (
        <>
          <ReadingGroups key={v.scan?.ok === false ? 'stopped' : 'ok'} single openFirst label="What this does" groups={githubGroups(v)} />
          <DevFold v={v} />
        </>
      ) : null}
    </ReadingDrawer>
  );
}

function SessionDrawer({ item, onClose }) {
  const c = item.card;
  const steps = c.steps ?? [];
  const p = c.progress;
  return (
    <ReadingDrawer open onClose={onClose} label={c.title} status={c.line}>
      <Flow gap={16} inset>
        {p?.total ? <Progress label={`${p.done} of ${p.total} steps done`} fill={Math.round((100 * p.done) / p.total)} tone={p.state === 'done' ? 'success' : 'info'} /> : null}
        {steps.length ? (
          <Flow as="ol" gap={0} aria-label="Steps">
            {steps.map((s, i) => (
                <Step key={i} layout="vertical" number={i + 1} title={s.text} state={STEP_STATE[s.status] ?? 'pending'} selected={s.status === 'in_progress'} tag={s.status === 'completed' ? 'Done' : s.status === 'in_progress' ? 'Now' : 'Left'} showLineAbove={i > 0} showConnector={i < steps.length - 1} />
            ))}
          </Flow>
        ) : (
          <EmptyState size="lane" {...markOf('📝')} title="No steps yet" line="This session hasn’t listed its plan. Its steps show here once it does." />
        )}
        <TextStack subtitle="Read from the session’s own plan in the Claude app. CHIP shows it; it can’t stop or steer the session." />
      </Flow>
    </ReadingDrawer>
  );
}

/** item: { kind: 'session', card } | { kind: 'review', check } | { kind: 'run', id } | { kind: 'github', act, repo | project, numbers }
 *  | { kind: 'terminal', repo, command, title }; null = closed. onOpen(item) opens another item (a toast's Undo opens its View). */
export default function WorkDrawer({ item, onClose, onNotice, onChanged, onAccepted, onFloat, onOpen }) {
  if (!item) return null;
  if (item.kind === 'session') return <SessionDrawer key={item.card.id} item={item} onClose={onClose} />;
  if (item.kind === 'github') return <GitHubDrawer key={`${item.act}-${item.repo ?? item.project}-${item.numbers ?? ''}`} item={item} onClose={onClose} onNotice={onNotice} onOpen={onOpen} />;
  if (item.kind === 'terminal') return <TermDrawer key={`${item.repo}-${item.command}`} item={item} onClose={onClose} onFloat={onFloat} />;
  return <FixDrawer key={item.id ?? item.check} item={item} onClose={onClose} onNotice={onNotice} onChanged={onChanged} onAccepted={onAccepted} />;
}
