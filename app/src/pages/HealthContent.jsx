// Health · content: the code twin of the Figma slot fill (CHIP Dashboard
// 601:111049). States as a prop, as in Figma: the gate run (none, running,
// passed, failed); "all clear" follows from the data (nothing left to fix).
// BELLA parts and the template's Flow only; no page CSS.
//
// Stand-ins and gaps (parts-dev):
// - Fix actions run an agent: Figma's model menu needs a button-with-menu
//   part; plain buttons until then.
// - Needs you cards: Figma draws a brain icon well; no brain icon in BELLA.
import Marker from '@bella/components/Marker/Marker';
import Notification from '@bella/components/Notification/Notification';
import Card from '@bella/components/Card/Card';
import SectionHead from '@bella/components/SectionHead/SectionHead';
import StatCard from '@bella/components/StatCard/StatCard';
import Progress from '@bella/components/Progress/Progress';
import SystemHealth from '@bella/components/SystemHealth/SystemHealth';
import EmptyState from '@bella/components/EmptyState/EmptyState';
import Button from '@bella/components/Button/Button';
import Link from '@bella/components/Link/Link';
import LineChart from '@bella/components/LineChart/LineChart';
import TextStack from '@bella/components/TextStack/TextStack';
import ListRow, { ListRowGroup } from '@bella/components/ListRow/ListRow';
import { glide } from '../templates/glide.js';
import { planRun } from '../templates/RunPlan.jsx';
import { markLead, measuredMinutes, useFixPlan } from '../templates/FixPlan.jsx';
import AuditReading from './AuditReading.jsx';
import ReadingDrawer, { Facts, Inset, ReadingGroups, ReadingTable, drawerOf, setDrawerUrl, useDrawerUrl } from '../templates/ReadingDrawer.jsx';
import { auditTone } from './auditReport.js';
import SegmentedControl from '@bella/components/SegmentedControl/SegmentedControl';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Flow from '../templates/Flow.jsx';
import useCached from '../templates/useCached.js';
import useNarrow from '../templates/useNarrow.js';
import { TARGET, handOff } from './healthModel.js';
import { accessibilityPlan, onePartPlan } from './accessibilityPlan.js';
import { explainRun, gateAnswer, gateSlots } from './gateSlots.js';
import BarChart from '@bella/components/BarChart/BarChart';
import Toast from '@bella/components/Toast/Toast';
import LastRun from '@bella/components/LastRun/LastRun';
import { clockWords, tookWords } from '../runClock.js';
import Toasts from '../templates/Toasts.jsx';
import { markOf } from '../templates/marks.js';
import Loading from '../templates/Loading.jsx';

export const GATE_RUNS = ['none', 'running', 'passed', 'failed'];

/* The gate banner, Figma's words per state. `run` carries the live numbers. */
function GateBanner({ run }) {
  if (!run || run.state === 'none') return null;
  if (run.state === 'running')
    return <Notification tone="info" title="The gate" message={`Running: ${run.done} of ${run.of} checks done, now ${run.now}. You can keep working.`} />;
  if (run.state === 'passed') return <Notification tone="success" title="The gate" message={`Passed: ${run.of} of ${run.of} checks, just now.`} />;
  return <Notification tone="danger" title="The gate" message={`Failed on ${run.failed}: ${run.why}`} />;
}

/* A card CHIP has no data for: no number before a measure, the empty bar, and the footer saying why
   with its action (StatCard chart="empty", 22 Nov 19:08). */
/* Gate runs: every recorded run in a slot of the range picked (the chart holds its range, we hand it that range's slots).
   Under the title, the question the card answers and its answer from the recorded runs (Elleta, 23 Nov: "explain to me
   why it helps"); nothing else under the chart: a red bar (click or Enter) opens the drawer with its failures in plain
   words ("remove all this under the chart its too much": a long list under a chart lives in a drawer). */
const PER = { day: 'half hour', week: 'day', month: 'day', year: 'month' };
const WHEN = { day: 'today', week: 'this week', month: 'this month', year: 'this year' };
const gDay = (d) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
const clockOf = (d) => d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
const firstLine = (t) => String(t ?? '').split(/(?<=[.!?])\s/)[0].trim();
function GateBars({ runs, readAt }) {
  const [range, setRange] = useState('day');
  const [open, setOpen] = useState(null);
  const raw = gateSlots(runs, range);
  // a failed bar is labelled on the axis, so you can see which one it is without hovering (second pass); where the chart had no axis labels of its own every bar keeps its label
  const anyTick = raw.some((s) => s.axisLabel !== undefined);
  const slots = raw.map((s) => (s.failed ? { ...s, axisLabel: s.label } : anyTick ? s : { ...s, axisLabel: s.label }));
  const a = gateAnswer(runs);
  const trend = a?.trend == null ? null : `${a.trend > 0 ? '↑' : a.trend < 0 ? '↓' : '→'} ${Math.abs(a.trend)} points against the 30 days before`;
  return (
    <Flow gap={16}>
      {a ? (
        <Flow gap={4}>
          <TextStack title="Can you trust a green gate?" />
          <TextStack
            body={
              <>
                {`${a.passed} of ${a.total}`} {`CI runs passed since ${gDay(a.since)}.`}
                {a.last ? ` The last failure was ${gDay(a.last.at)}: ${firstLine(a.last.title) || a.last.cause}.` : ' None has failed.'}
                {trend ? ` ${trend}.` : ''}
              </>
            }
          />
          {a.most ? <TextStack subtitle={`Failing most often: ${a.most.name} (${a.most.n})`} /> : null}
        </Flow>
      ) : null}
      <BarChart
        title="Passed and failed"
        showViewToggle={false}
        range={range}
        onRangeChange={setRange}
        slots={slots}
        label="Passed"
        unit="Runs"
        axisUnit={`Runs per ${PER[range]}`}
        calloutText={(slot) => `${slot.passed + slot.failed} runs · ${slot.failed} failed · ${slot.passed} passed`}
        onSlotSelect={(slot) => slot.failedRuns?.length && setOpen(slot.failedRuns)}
        context="GitHub CI and CHIP's own runs · only what was recorded"
        summary={(() => {
          const n = slots.reduce((t, x) => t + x.passed + x.failed, 0);
          const f = slots.reduce((t, x) => t + x.failed, 0);
          return `${f} of ${n} runs failed ${WHEN[range]}. Each bar is the runs in that ${PER[range]}; a red cross means at least one failed. Press a bar with a cross to see what failed.`;
        })()}
      />
      <Flow direction="row" gap={8} align="center" wrap>
        <TextStack subtitle={`GitHub CI and CHIP's own runs${readAt ? ` · read ${clockOf(new Date(readAt))}` : ''}`} />
        <How id="gate-runs" />
      </Flow>
      <ReadingDrawer
        open={Boolean(open?.length)}
        onClose={() => setOpen(null)}
        label={open?.length > 1 ? `${open.length} failed runs` : 'A failed run'}
        source={open?.length ? { from: open[0].source === 'ci' ? "GitHub's CI run" : "CHIP's gate log", commit: open.length === 1 ? open[0].sha : null } : undefined}
        subtitle={open?.length ? `${gDay(open[0].at)} ${clockOf(open[0].at)}${open.length > 1 ? ` · ${open.length} runs` : ` · ${open[0].source === 'ci' ? 'GitHub CI' : 'CHIP'}`}` : undefined}
        footer={
          <Button variant="primary" onClick={() => (setOpen(null), (window.location.hash = `#/system/history${open?.length === 1 && open[0].sha ? `?q=${encodeURIComponent(open[0].sha)}` : ''}`))}>
            Open the commit in History
          </Button>
        }
      >
        {/* each failed run as label and value lines, not four headings (drawer template, 23 Nov); its commit sits behind the source link */}
        {(() => {
          const fact = (run) => {
            const why = explainRun(run, runs);
            return (
              <Facts
                label={`The run at ${clockOf(run.at)}`}
                facts={[
                  { label: 'What failed', value: `${why.what[0].toUpperCase()}${why.what.slice(1)}.` },
                  { label: 'Why it matters', value: why.why ? `${why.why[0].toUpperCase()}${why.why.slice(1)}.` : null },
                  { label: 'Cause', value: why.cause ?? 'Not recorded.' },
                  { label: 'Fixed', value: why.fixed ? `${why.fixed}.` : 'No later run has passed yet.' },
                ]}
              />
            );
          };
          const list = open ?? [];
          return list.length > 1 ? (
            <ReadingGroups openFirst label="The failed runs" groups={list.map((run, k) => ({ name: `Run ${k + 1} · ${clockOf(run.at)} · ${run.source === 'ci' ? 'GitHub CI' : 'CHIP'}`, count: '', body: fact(run) }))} />
          ) : list[0] ? (
            <Inset>{fact(list[0])}</Inset>
          ) : null;
        })()}
      </ReadingDrawer>
    </Flow>
  );
}

/* "How was this measured?" (Elleta, 23 Nov, "Prove it": every headline number says where it comes from and when it was read).
   One small control per card sends the card's id; one reading drawer on the page answers: the source, how the number is made,
   and when it was read. The words are the ones CHIP's own reads support; nothing here is a number typed in. */
function How({ id }) {
  return (
    <Button variant="tertiary" size="sm" onClick={() => window.dispatchEvent(new CustomEvent('chip:how', { detail: id }))}>
      How was this measured?
    </Button>
  );
}
function howOf(id, { model, audits }) {
  const h = model?.health;
  if (id.startsWith('audit:')) {
    const a = (audits ?? []).find((x) => x.id === id.slice(6));
    if (!a) return null;
    return { title: `${a.title} audit`, n: a.value != null ? `${a.value} ${a.unit ?? ''}`.trim() : null, source: `The saved ${a.title} audit report, written by its last run on ${dayOf(a.ran)}.`, how: `The score is the report's own "Overall" line${a.red == null ? '' : `; the ${a.red} failing and ${a.yellow} need-work counts are its Failing and Needs work headings`}. CHIP reads the report; it does not re-run the audit.` };
  }
  const g = model?.gate;
  return {
    health: { title: 'System health', n: h ? `${h.passed} of ${h.total}` : null, source: "BELLA's component data, which CHIP builds from every part's spec, code, stories, contract and accessibility notes.", how: `Every part is checked for the same set of things; the number is the checks that pass out of the checks run, against the ${TARGET}% target.` },
    checks: { title: 'Checks', n: g ? `${g.ok} of ${g.of}` : null, source: "CHIP's gate check results and their log, written each time a check runs.", how: 'The gate is the set of checks BELLA must pass before a commit. A check shows its last recorded result; a check that has not run says so.' },
    drift: { title: 'Drift from BELLA', n: null, source: "Each part's spec file in BELLA, which lists where Figma, the spec and the code differ.", how: 'A part differs when its spec lists a mismatch or is behind its code. Parts whose spec was never read from Figma are counted separately, not as matching.' },
    gaps: { title: 'Gaps', n: null, source: "BELLA's own brief of what is specified and not yet in code.", how: 'A part is a gap when its brief says something is specified and missing. CHIP adds nothing to the list.' },
    contrast: { title: 'Contrast coverage', n: model?.contrast ? `${model.contrast.pass} of ${model.contrast.of}` : null, source: "BELLA's declared contrast pairs for each part.", how: 'A part counts once it declares the pairs of text and background colours it uses.' },
    lowest: { title: 'Lowest contrast', n: model?.lowest?.ratio != null ? `${model.lowest.ratio}:1` : null, source: "BELLA's own pairs check, run against every declared pair in every theme.", how: `For each pair CHIP works out the contrast ratio of text on its background and shows the lowest, against the ${model?.lowest?.bar ?? 7}:1 target${model?.lowest?.checked ? ` (${model.lowest.checked} checks${model.lowest.declared ? ` across ${model.lowest.declared} pairs in 4 themes` : ''})` : ''}.` },
    'gate-runs': { title: 'Gate runs', n: null, source: "GitHub's CI runs for BELLA's repository and CHIP's own gate log.", how: 'Every finished run is counted once, in the half hour, day or month it ran. A cancelled run is neither a pass nor a failure and is left out.' },
  }[id] ?? null;
}
/* How was this measured? on the template (her screenshot, 23 Nov: "I just want it to be legible and it's too long"): one
   branch row per number whose head says the number, so a closed one still answers; inside, two inline lead-ins (From,
   Made by), not three headings; when it was read is said once, in the status line. */
function HowDrawer({ model, checked }) {
  const [id, setIdState] = useState(() => (drawerOf()?.startsWith('how-') ? drawerOf().slice(4) : null));
  const setId = (next) => (setDrawerUrl(`how-${next ?? id}`, Boolean(next)), setIdState(next));
  const audits = useCached(['/audits']).data?.[0] ?? null;
  useEffect(() => {
    const on = (e) => setId(e.detail);
    window.addEventListener('chip:how', on);
    return () => window.removeEventListener('chip:how', on);
  }, []);
  const ALL = ['health', 'checks', 'drift', 'gaps', 'contrast', 'lowest', 'gate-runs'];
  // 'all' is every number on the page; 'audits' every audit, from the Audits section's sentence
  const many = id === 'all' || id === 'audits';
  const ids = id === 'all' ? ALL : id === 'audits' ? (audits ?? []).filter((a) => a.ran).map((a) => `audit:${a.id}`) : id ? [id] : [];
  const list = ids.map((k) => howOf(k, { model, audits })).filter(Boolean);
  const f = list[0] ?? null;
  const read = id === 'gate-runs' ? 'Read when CI last answered' : checked ? `Read at ${checked}, again every minute while open` : 'Read when this page opened';
  const facts = (x) => <Facts label={`How ${x.title} is measured`} facts={[{ label: 'From', value: x.source }, { label: 'Made by', value: x.how }]} />;
  return (
    <ReadingDrawer
      open={Boolean(f)}
      onClose={() => setId(null)}
      label={many ? 'How was this measured?' : `How ${f?.title ?? ''} is measured`}
      status={read}
      answer={many ? <>Where each <Marker>{id === 'audits' ? 'audit score' : 'number on Health'}</Marker> comes from and how it is made. Open one.</> : f?.n ? <><Marker>{f.n}</Marker>{` is the number on the card.`}</> : undefined}
    >
      {many ? (
        <ReadingGroups label="Each number on Health" groups={list.map((x) => ({ name: x.title, count: x.n ?? '', body: facts(x) }))} />
      ) : f ? (
        <Inset>{facts(f)}</Inset>
      ) : null}
    </ReadingDrawer>
  );
}

/* Contrast coverage: a finding that ends in a plan (Elleta, 23 Nov: "suggestion, how can we get to 100"). */
function ContrastCoverage({ contrast }) {
  const [open, setOpen] = useDrawerUrl('contrast');
  const runs = useCached(['/runs']).data?.[0]?.runs ?? [];
  const names = (contrast.missing ?? []).map((m) => m.name ?? m);
  const plan = {
    title: `Declare contrast pairs for ${names.length} ${names.length === 1 ? 'part' : 'parts'}`,
    // what is true once it lands, said in the drawer and the toast (her review, 24 Nov)
    doneSays: `all ${contrast.of} parts have a contrast pair`,
    from: 'Health · Contrast coverage',
    summary: names.length ? `${contrast.pass} of ${contrast.of} parts declare the contrast pairs they use. Declaring the other ${names.length} takes coverage to 100%.` : 'Every part declares its pairs: coverage is 100%.',
    // the brief names the file and the check (24 Nov: a run on four colourless parts changed nothing, rightly; a pair
    // lives in PAIRS in scripts/contrast-pairs.mjs and only a part with colour tokens of its own has one)
    brief: [`Add the missing contrast pairs for ${names.length} parts in BELLA, one commit. A pair is a line in PAIRS in scripts/contrast-pairs.mjs: [label, text token, surface token, minimum ratio].`, ...names.map((n) => `- ${n}: if src/components/${n}/${n}.module.css sets a text colour and a background of its own, add that text-on-surface pair to PAIRS; if it sets none (layout only, currentColor, or decorative), add nothing.`), 'Then run node scripts/contrast-pairs.mjs; it must pass in all four themes.', 'Follow BELLA AGENTS.md; no new tokens. Say in your summary which parts had no colours.'].join('\n'),
    minutes: measuredMinutes(runs),
    expect: 'a card on Work; works on a copy of BELLA; the pairs check runs first; nothing is pushed.',
  };
  const fix = useFixPlan(names.length ? plan : null, () => setOpen(false));
  return (
    <>
      <StatCard
        title="Contrast coverage"
        icon="Palette"
        tone={contrast.pct >= TARGET ? 'success' : 'warning'}
        value={contrast.pct}
        unit="%"
        chart="bar"
        meter={{ fill: contrast.pct, target: TARGET, showTargetLabel: false }}
        context={`${contrast.pass} of ${contrast.of} have pairs${contrast.toGo ? ` · ${contrast.toGo} to go` : ''}`}
        caption={names.length ? `Without pairs: ${names.slice(0, 2).join(', ')}${names.length > 2 ? ` +${names.length - 2}` : ''}` : undefined}
        onOpen={() => setOpen(true)}
      />
      <ReadingDrawer
        open={open}
        onClose={() => setOpen(false)}
        label="Contrast coverage"
        status={`${contrast.pass} of ${contrast.of} parts declare their pairs`}
        answer={names.length ? <><Marker>{`${names.length} of ${contrast.of} parts`}</Marker>{` still need their pairs declared; that takes coverage from ${contrast.pct}% to 100%.`}</> : 'Every part declares its pairs: coverage is 100%.'}
        picture={<Progress label="Parts that declare their contrast pairs" value={`${contrast.pass} of ${contrast.of}`} fill={contrast.pct} target={TARGET} targetLabel={`${TARGET}% target`} tone={contrast.pct >= TARGET ? 'success' : 'attention'} />}
        source={{ from: "BELLA's declared contrast pairs for each part" }}
        footer={fix.footer}
        footerNote={fix.footerNote}
        notice={fix.notice}
      >
        {names.length ? (
          <ReadingTable
            caption="Parts that declare no contrast pair"
            unit="parts"
            density="compact"
            rows={names.map((n) => ({ key: n, part: n }))}
            columns={[{ key: 'part', label: 'Part with no pair declared' }]}
          />
        ) : null}
        {fix.body}
      </ReadingDrawer>
    </>
  );
}

function NoData({ title, icon, context, caption, button }) {
  return <StatCard title={title} icon={icon} tone="neutral" chart="empty" context={context} caption={caption} button={button} />;
}

/* Drift from BELLA, in one place (her note, 22 Nov: "we have drift in two places"; her whole presentation):
   every code part, what differs between Figma, its spec and its code, read from BELLA's own files (/drift), so
   it needs no Figma key. Figma: the spec's own Figma-vs-code mismatches (a token name with the same value in
   Chip is not counted). Spec: props the spec is behind on. A part with no spec is named too. The card counts;
   ↗ opens every part, the most differences first, each opening its part. */
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const driftLine = (p) =>
  p.noSpec
    ? 'No spec yet'
    : [p.differ ? plural(p.differ, 'Figma difference') : p.compared ? 'Matches Figma' : 'Not read from Figma', p.specBehind.length ? `spec behind on ${plural(p.specBehind.length, 'prop')}` : null].filter(Boolean).join(' · ');
/* The plan for one part's drift: the code is the truth for its spec (rebuild it); a Figma difference is fixed in
   code where the code is behind Figma, and listed for the parts session where Figma is behind the code. */
/* Why the count is what it is and why it moved (Elleta, 23 Nov: "the score is worse than before, why?"): the first and the last
   snapshots CHIP kept of the specs, in words. Only what the snapshots hold; nothing is typed. */
const when = (iso) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) + ' ' + new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
function whyMoved(hist, d) {
  // the end of the story is what the specs say now, not the last snapshot kept; one line, each number saying of what
  const first = hist[0];
  const now = <Marker>{`${d.differing} of ${d.total} parts`}</Marker>;
  if (!first || !d.at || first.at === d.at || first.differing === d.differing) return <>{now}{' differ now. The plan to close them is below.'}</>;
  const day = new Date(first.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  const grew = first.total && first.total < d.total ? ` BELLA grew from ${first.total} parts, and a new part with no spec counts as differing.` : '';
  return <>{`${first.differing}${first.total ? ` of ${first.total}` : ''} parts differed on ${day}; `}{now}{` differ now.${grew}`}</>;
}

/* The one plan for Drift: what the scope covers, the brief for the agent, and the facts she asked for. */
function driftBatch(d, scope, setScope, runs) {
  const noSpec = d.parts.filter((p) => p.noSpec);
  const behind = d.parts.filter((p) => !p.noSpec && p.specBehind.length);
  const figma = d.parts.filter((p) => p.compared && p.differ);
  const pick = { nospec: noSpec, behind, figma, all: [...new Map([...noSpec, ...behind, ...figma].map((p) => [p.name, p])).values()] }[scope] ?? [];
  const lines = pick.map((p) => (scope === 'figma' ? `- ${p.name}: Figma and code differ on ${p.fields.join('; ')}. Change the code where Figma is the decided look; where the code is right, list it under "For the parts session".` : p.noSpec ? `- ${p.name}: no spec. Run node scripts/spec-build.mjs ${p.name} and keep the generated file.` : p.specBehind.length ? `- ${p.name}: the spec is behind the code (${p.specBehind.join('; ')}). Rebuild it with node scripts/spec-build.mjs ${p.name}.` : `- ${p.name}: Figma and code differ on ${p.fields.join('; ')}. Change the code where Figma is the decided look; where the code is right, list it under "For the parts session".`));
  const what = { nospec: 'have no spec', behind: 'have a spec behind their code', figma: 'differ from Figma', all: 'drift in one way or another' }[scope];
  return {
    title: `Close the drift of ${pick.length} ${pick.length === 1 ? 'part' : 'parts'}`,
    from: 'Health · Drift',
    summary: `${pick.length} of ${scope === 'figma' ? `${d.compared} parts read from Figma` : `${d.total} parts`} ${what}. One agent run on one branch can close them all, and the gate must pass before anything is kept.`,
    scope: { value: scope, onChange: setScope, options: [{ value: 'nospec', label: `No spec ${noSpec.length}`, n: noSpec.length }, { value: 'behind', label: `Spec behind ${behind.length}`, n: behind.length }, { value: 'figma', label: `Differ from Figma ${figma.length}`, n: figma.length }, { value: 'all', label: 'All', n: 1 }].filter((o) => o.n) },
    brief: [`Close the drift of ${pick.length} parts in BELLA, one commit:`, ...lines, 'Follow BELLA AGENTS.md; no new tokens; ask before changing a public API.'].join('\n'),
    // one line per part to read; the brief above lists every field and is what runs
    outline: [
      ...pick.map((p) => (scope === 'figma' || (!p.noSpec && !p.specBehind.length) ? `${p.name}: bring the code in line with Figma on ${plural(p.fields.length, 'field')}` : p.noSpec ? `${p.name}: write its spec from the code` : `${p.name}: rebuild its spec, behind on ${plural(p.specBehind.length, 'prop')}`)),
      'Follow BELLA AGENTS.md; no new tokens; ask before changing a public API.',
    ],
    minutes: measuredMinutes(runs),
    expect: 'a card on Work; works on a copy of BELLA; the gate runs first; nothing is pushed.',
  };
}

function driftPlan(p) {
  const steps = [];
  if (p.noSpec) steps.push({ id: 'spec', title: `Write ${p.name}'s spec from its code (node scripts/spec-build.mjs ${p.name})` });
  else if (p.specBehind.length) steps.push({ id: 'spec', title: `Rebuild ${p.name}'s spec: it is behind on ${plural(p.specBehind.length, 'prop')}` });
  if (p.differ) steps.push({ id: 'figma', title: `Bring ${p.name}'s code in line with Figma on ${plural(p.differ, 'difference')}; list any that Figma should change for the parts session` });
  const brief = [
    `Close ${p.name}'s drift in BELLA. For each:`,
    ...(p.noSpec ? [`- ${p.name} has no spec: run node scripts/spec-build.mjs ${p.name} and keep the generated file.`] : []),
    ...(p.specBehind.length ? [`- The spec is behind the code: ${p.specBehind.join('; ')}. Rebuild it with node scripts/spec-build.mjs ${p.name}.`] : []),
    ...(p.differ ? [`- Figma and code differ on: ${p.fields.join('; ')}. Change the code where Figma is the decided look (Figma first); where the code is right, list the field under "For the parts session" in your summary and leave it.`] : []),
    'Follow BELLA AGENTS.md; no new tokens; ask before changing a public API.',
  ].join('\n');
  return { title: `Fix ${p.name}'s drift`, from: 'Health · Drift', brief, steps };
}

/* The recorded checks that changed the count (the first, each change, the last), labelled short: the day where the day
   starts, the time after it, so a 640 drawer and a phone both keep their axis readable. */
function driftPoints(hist) {
  const keep = hist.filter((x, i) => i === 0 || i === hist.length - 1 || x.differing !== hist[i - 1].differing);
  let lastDay = null;
  return keep.map((x) => {
    const t = new Date(x.at);
    const day = t.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
    const label = day === lastDay ? t.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : day;
    lastDay = day;
    return { label, value: x.differing };
  });
}

function DriftCard({ components, d }) {
  const [open, setOpen] = useDrawerUrl('drift');
  // what the drawer shows: 'summary', 'table', or a part (its detail); closing returns to the summary
  const [view, setView] = useState('summary');
  const closed = () => (setOpen(false), setView('summary'));
  const [picked, setScope] = useState(null);
  const runs = useCached(['/runs']).data?.[0]?.runs ?? [];
  const hist = d?.history ?? [];
  const prev = hist.length > 1 ? hist.at(-2) : null;
  // the headline counts every part that differs; the rows below split it, each against what it can be counted against
  const unread = d?.parts?.filter((p) => !p.noSpec && !p.compared).length ?? 0;
  // one base scale for every bar, all of BELLA's parts (second-pass review: the bars mixed "of 43" and "of 102"); not read
  // from Figma is unknown, so it is grey (Progress neutral), never the yellow of a warning
  const kinds = d?.total
    ? [
        { label: 'Differ from Figma', n: d.drifting, tone: 'attention' },
        { label: 'Spec behind the code', n: d.specBehind, tone: 'attention' },
        { label: 'No spec', n: d.noSpec, tone: 'attention' },
        { label: 'Not read from Figma yet (unknown)', n: unread, tone: 'neutral' },
      ]
    : [];
  // the plan opens on a group that has parts: the largest of the three kinds, never an empty one
  const scope = picked ?? ['behind', 'figma', 'nospec'].map((k) => [k, k === 'behind' ? d?.specBehind : k === 'figma' ? d?.drifting : d?.noSpec]).sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'all';
  const fix = useFixPlan(d?.total && view === 'summary' ? driftBatch(d, scope, setScope, runs) : null, closed);
  if (!d?.total) return <NoData title="Drift from BELLA" icon="Activity" context="Parts that differ from Figma, spec or code" caption={d ? 'No parts found' : 'Reading the specs'} />;
  const idOf = (name) => components.find((c) => c.name === name)?.id ?? name.replace(/(?<=[a-z])(?=[A-Z])/g, '-').toLowerCase();
  const day = d.at ? new Date(d.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : null;
  const differs = (p) => p.noSpec || p.specBehind.length || (p.compared ? p.differ : true);
  const rows = d.parts.filter(differs).map((p) => ({ name: p.name, figma: p.differ ?? 0, behind: p.specBehind?.length ?? 0, p }));
  const diffCount = (p) => (p.compared ? p.differ : 0) + p.specBehind.length + (p.noSpec ? 1 : 0);
  const tenMost = d.parts.map((p) => ({ p, n: diffCount(p) })).filter((x) => x.n).sort((a, b) => b.n - a.n).slice(0, 10);
  return (
    <>
      <StatCard
        title="Drift from BELLA"
        icon="Activity"
        tone={d.differing ? 'warning' : 'success'}
        chart="none"
        value={d.differing}
        unit={`of ${d.total}`}
        context="Differ from Figma, spec or code"
        caption={
          <>
            {day ? `Specs from ${day} · ` : ''}
            {`${d.total - d.compared} not read from Figma`}
          </>
        }
        onOpen={() => setOpen(true)}
      />
      {/* Drift on the template, her pick C: the answer and the plan first (about one screen), the table of every part
          one click behind with the filter chips above it, a part's detail one more click, Back to each step before */}
      <ReadingDrawer
        open={open}
        onClose={closed}
        label={view === 'summary' ? 'Drift from BELLA' : view === 'table' ? 'Parts that differ' : view.name}
        status={view === 'summary' || view === 'table' ? `${d.differing} of ${d.total} parts differ` : driftLine(view)}
        onBack={view === 'summary' ? undefined : () => setView(view === 'table' ? 'summary' : 'table')}
        backLabel={view === 'table' ? 'Back to the summary' : 'Back to all parts'}
        answer={view === 'summary' ? whyMoved(hist, d) : undefined}
        picture={
          view === 'summary' ? (
            <Flow gap={12} as="ul" aria-label="The kinds of drift, most first">
              {kinds.map((k) => (
                <li key={k.label}>
                  <Progress label={k.label} value={`${k.n} of ${d.total} parts`} fill={(k.n / d.total) * 100} tone={k.tone} showTarget={false} />
                </li>
              ))}
            </Flow>
          ) : undefined
        }
        source={view === 'summary' ? { from: "Each part's spec file in BELLA", when: day ? `specs from ${day}` : null } : undefined}
        footer={
          typeof view === 'object' ? (
            <>
              <Button variant="secondary" onClick={() => ((window.location.hash = `#/system/components/${encodeURIComponent(idOf(view.name))}`), closed())}>
                Open the part
              </Button>
              <Button variant="primary" onClick={() => (closed(), setTimeout(() => planRun(driftPlan(view)).catch(() => {}), 150))}>
                Plan this fix
              </Button>
            </>
          ) : view === 'summary' ? fix.footer : undefined
        }
        footerNote={typeof view === 'object' ? 'Opens the plan; nothing runs until you approve it.' : view === 'summary' ? fix.footerNote : undefined}
        notice={view === 'summary' ? fix.notice : undefined}
      >
        {view === 'summary' ? (
          <>
            {/* the plan right under the picture, so it is read without scrolling (second-pass review D4) */}
            {fix.body}
            {/* the drift chart is sorted bars (her chart rule; health-fixes 17b1f65): the ten parts with the most differences,
                counted from the same parts (Figma differences read from Figma, props the spec is behind on, a missing spec as one).
                Under the plan, so the plan stays at the top (second-pass review D4); every part is in the table behind See all */}
            {tenMost.length ? (
              <Inset gap={12}>
                <SectionHead size="card" titleLevel={3} title="Parts with the most differences" description={`The ten most, of ${rows.length} that differ`} showDescription showInfo={false} />
                <Flow gap={12} as="ul" aria-label="Parts with the most differences">
                  {tenMost.map(({ p, n: c }) => (
                    <li key={p.name}>
                      <Progress label={p.name} value={plural(c, 'difference')} fill={(c / tenMost[0].n) * 100} tone="attention" showTarget={false} />
                    </li>
                  ))}
                </Flow>
                <Flow direction="row" justify="end">
                  <Button variant="tertiary" size="sm" onClick={() => glide('grow', () => setView('table'))}>{`See all ${rows.length} parts`}</Button>
                </Flow>
              </Inset>
            ) : null}
          </>
        ) : view === 'table' ? (
          <ReadingTable
            unit="parts"
            caption="Every part that differs: its Figma differences, and the props its spec is behind on"
            rowKey="name"
            rows={rows}
            defaultSort={{ key: 'figma', direction: 'descending' }}
            filters={[
              { value: 'all', label: 'All' },
              { value: 'figma', label: 'Differ from Figma', test: (r) => r.p.compared && r.figma > 0 },
              { value: 'behind', label: 'Spec behind', test: (r) => r.behind > 0 },
              { value: 'nospec', label: 'No spec', test: (r) => r.p.noSpec },
              { value: 'unread', label: 'Not read from Figma', test: (r) => !r.p.noSpec && !r.p.compared },
            ]}
            columns={[
              { key: 'name', label: 'Part', sortable: true },
              { key: 'figma', label: 'Differences', numeric: true, sortable: true, sortValue: (r) => (r.p.compared ? r.figma : -1), render: (r) => (r.p.compared ? r.figma : 'Not read') },
              { key: 'behind', label: 'Spec behind', numeric: true, sortable: true },
            ]}
            onOpen={(name) => setView(rows.find((r) => r.name === name).p)}
          />
        ) : (
          <Inset>
            <Facts
              label={`What differs in ${view.name}`}
              facts={[
                { label: 'Figma', value: markLead(view.noSpec ? 'No spec, so nothing to compare yet.' : !view.compared ? 'Not read from Figma yet: it counts as differing until it is.' : view.differ ? `${plural(view.differ, 'field')} differ: ${view.fields.slice(0, 7).join('; ')}${view.fields.length > 7 ? `; and ${view.fields.length - 7} more` : ''}.` : 'Matches Figma.') },
                { label: 'Spec', value: markLead(view.noSpec ? 'No spec yet: CHIP can write it from the code.' : view.specBehind.length ? (() => {
                  // "labelPosition (in code, not in the spec)" said once for the list, not after every prop
                  const NOT = ' (in code, not in the spec)';
                  const all = view.specBehind.every((x) => x.endsWith(NOT));
                  const names = view.specBehind.map((x) => (all ? x.slice(0, -NOT.length) : x));
                  return `${plural(view.specBehind.length, 'prop')} ${all ? 'in the code, not in the spec' : 'behind the code'}: ${names.slice(0, 7).join(', ')}${names.length > 7 ? ` and ${names.length - 7} more` : ''}.`;
                })() : 'Up to date with the code.') },
              ]}
            />
          </Inset>
        )}
      </ReadingDrawer>
    </>
  );
}

/* Gaps: what BELLA can't do yet (her presentation, 22 Nov), measured from BELLA itself (/bella-gaps): parts drawn
   and specified that have no code yet, and the parts AGENTS.md lists as not in BELLA. ↗ opens both lists; the
   specified ones can be built: Plan the build opens the plan, and nothing runs until it is approved. */
function GapsCard({ g }) {
  const [open, setOpen] = useDrawerUrl('gaps');
  // the plan opens once this drawer has closed, so it sits on top
  const planNext = useRef(false);
  if (!g) return <NoData title="Gaps" icon="WarningCircle" context="What BELLA can't do yet" caption="Reading BELLA" />;
  const total = g.notInCode.length + g.notInBella.length;
  const brief = ['Build these BELLA parts in code from their specs (specs/components/<Name>.spec.yaml), one at a time, each with a story:', ...g.notInCode.map((n) => `- ${n}`), 'Follow BELLA AGENTS.md; no new tokens; ask before changing a public API.'].join('\n');
  const plan = () => ((planNext.current = true), setOpen(false));
  const closed = () => {
    setOpen(false);
    if (!planNext.current) return;
    planNext.current = false;
    planRun({ title: `Build ${plural(g.notInCode.length, 'part')} from their specs`, from: 'Health · Gaps', brief, steps: g.notInCode.map((n) => ({ id: n, title: `Build ${n} from its spec` })) }).catch(() => {});
  };
  return (
    <>
      <StatCard
        title="Gaps"
        icon="WarningCircle"
        tone={total ? 'warning' : 'success'}
        chart={total ? 'bar' : 'none'}
        meter={total ? { parts: [{ value: (g.notInCode.length / total) * 100, label: 'have a spec but no code yet' }, { value: (g.notInBella.length / total) * 100, label: 'are not in BELLA at all', tone: 'info' }], valueText: `${g.notInCode.length} have a spec but no code yet, ${g.notInBella.length} are not in BELLA at all` } : undefined}
        value={total}
        unit={total === 1 ? 'part' : 'parts'}
        context={`${g.notInCode.length} have a spec but no code yet; ${g.notInBella.length} are not in BELLA at all`}
        caption="What BELLA can't do yet"
        onOpen={() => setOpen(true)}
      />
      <ReadingDrawer
        open={open}
        onClose={closed}
        label="Gaps"
        status={`${plural(total, 'part')} BELLA can't give yet`}
        answer={<><Marker>{`${g.notInCode.length} of ${total}`}</Marker>{` have a spec and can be built now; the other ${g.notInBella.length} need your yes first (BELLA's AGENTS.md).`}</>}
        picture={
          <Flow gap={12} as="ul" aria-label="Gaps by kind">
            <li><Progress label="A spec, no code yet" value={`${g.notInCode.length} of ${total}`} fill={total ? (g.notInCode.length / total) * 100 : 0} tone="info" showTarget={false} /></li>
            <li><Progress label="Not in BELLA at all" value={`${g.notInBella.length} of ${total}`} fill={total ? (g.notInBella.length / total) * 100 : 0} tone="attention" showTarget={false} /></li>
          </Flow>
        }
        source={{ from: "BELLA's own brief of what is specified and not yet in code", when: 'no earlier reading kept, so no trend yet' }}
        footer={g.notInCode.length ? <Button variant="primary" onClick={plan}>Plan the build</Button> : undefined}
        footerNote={g.notInCode.length ? 'Opens the plan; nothing runs until you approve it.' : undefined}
      >
        {/* one compact table with the two kinds as filter chips above it (23 Nov evening, her pick for long lists of parts:
            "the table with filter buttons above it"; drawer-data-types.md, component list): a row is the part, its state
            on one line (the state word says where it is written: a spec, or BELLA's AGENTS.md) */}
        <ReadingTable
          caption="Parts BELLA can't give yet"
          unit="parts"
          density="compact"
          rows={[
            ...g.notInCode.map((n) => ({ key: n, kind: 'spec', part: n, state: 'Spec, no code' })),
            ...g.notInBella.map((n) => ({ key: n, kind: 'bella', part: n, state: 'Not in BELLA at all' })),
          ]}
          columns={[
            { key: 'part', label: 'Part' },
            { key: 'state', label: 'State', stackUnder: true, byFilter: true },
          ]}
          filters={[
            { value: 'all', label: 'All' },
            { value: 'spec', label: 'A spec, no code yet', test: (r) => r.kind === 'spec' },
            { value: 'bella', label: 'Not in BELLA at all', test: (r) => r.kind === 'bella' },
          ]}
        />
      </ReadingDrawer>
    </>
  );
}

function GateCard({ gate, run, onOpen }) {
  const [reading, setReading] = useDrawerUrl('checks');
  const runs = useCached(['/runs']).data?.[0]?.runs ?? [];
  // the plan when a check fails or has not run; its Start and Execute now sit in the drawer's footer
  const fix = useFixPlan(
    gate && run?.state !== 'running' && (gate.failing.length || gate.notRun.length)
      ? ((of) => ({
        title: `Get the gate to ${of} of ${of}`,
        doneSays: `all ${of} gate checks pass`,
        from: 'Health · Checks',
        summary: `${gate.failing.length ? `${gate.failing.length} failing` : ''}${gate.failing.length && gate.notRun.length ? ' and ' : ''}${gate.notRun.length ? `${gate.notRun.length} not run yet` : ''}: one agent run can fix what fails and run the rest.`,
        brief: ['Make every BELLA gate check pass, one commit:', ...gate.failing.map((n) => `- ${n}: find why it fails and fix it.`), ...gate.notRun.map((n) => `- ${n}: run it and report the result.`), 'Follow BELLA AGENTS.md; ask before changing a public API.'].join('\n'),
        minutes: measuredMinutes(runs),
        expect: 'a card on Work; the gate runs first; nothing is pushed.',
      }))(run && run.state !== 'none' ? run.of : gate.of)
      : null,
    () => setReading(false),
  );
  if (!gate) return <NoData title="Checks" icon="ShieldCheck" context="Gate checks that pass" caption="No gate runs yet" />;
  if (run?.state === 'running')
    return <StatCard title="Checks" icon="ShieldCheck" tone="info" value={run.done} unit={`of ${run.of} so far`} chart="segments" meter={{ segments: run.of, done: run.done }} context={`Running ${run.now}`} caption="Started just now" />;
  const failed = run?.state === 'failed';
  const ok = failed ? run.of - 1 : run?.state === 'passed' ? run.of : gate.ok;
  const of = run && run.state !== 'none' ? run.of : gate.of;
  return (
    // "Gate" means one thing per word (audit 4, item 2): this card counts the gate's checks,
    // the Gate runs view counts commits, the board's lane counts tasks at the gate
    <>
    <StatCard
      title="Checks"
      icon="ShieldCheck"
      tone={ok === of ? 'success' : 'warning'}
      value={ok}
      unit={`of ${of}`}
      chart="segments"
      meter={{ segments: of, done: ok }}
      context={
        run && run.state !== 'none'
          ? 'Last run just now'
          : gate.when
            ? `Gate checks · last run ${gate.when}${gate.behind?.length ? ` · ${gate.behind.length} on an older commit` : ''}`
            : 'Gate checks'
      }
      // of what: the checks that didn't pass, by name (one source with System map and Connectors)
      caption={failed ? run.why : gate.failing.length ? `Failing: ${gate.failing.join('; ')}` : gate.notRun.length ? `Not run yet: ${gate.notRun.join('; ')}` : gate.running?.length ? `Running now: ${gate.running.length} of ${of}` : `All ${of} pass`}
      onOpen={() => setReading(true)}
    />
      {/* Checks drawer on the template (23 Nov: "I thought we were fixing the drawers"): the answer, the five checks as a
          picture, the checks grouped by state, the plan when one fails, the source line with the commit behind a link */}
      <ReadingDrawer
        open={reading}
        onClose={() => setReading(false)}
        label="Checks"
        status={`${ok} of ${of} gate checks pass`}
        answer={
          gate.failing.length ? (
            <><Marker>{`${gate.failing.length} of ${of} fail`}</Marker>{`: ${gate.failing.join(', ')}. The plan below fixes them.`}</>
          ) : gate.notRun.length ? (
            <><Marker>{`${gate.notRun.length} of ${of} not run yet`}</Marker>{`: ${gate.notRun.join(', ')}.`}</>
          ) : gate.running?.length ? (
            <><Marker>{`${gate.running.length} of ${of} running now`}</Marker>{`: ${gate.running.join(', ')}. ${ok} pass so far.`}</>
          ) : (
            <>All <Marker>{`${of} of ${of} pass`}</Marker>: BELLA accepts a commit. Nothing to fix.</>
          )
        }
        picture={<Progress shape="segments" label="Gate checks that pass" value={`${ok} of ${of}`} segments={of} done={ok} tone={ok === of ? 'success' : 'attention'} />}
        source={{ from: "BELLA's gate, run before each commit", when: gate.when ? `oldest check ran ${gate.when}` : null, commit: gate.head }}
        footer={fix.footer}
        footerNote={fix.footerNote}
        notice={fix.notice}
      >
        {/* the gate's checks as one compact table, state words as filter chips (23 Nov evening: tighter rows, one line each) */}
        <ReadingTable
          caption="The gate checks"
          unit="checks"
          density="compact"
          rows={(gate.members ?? []).map((m) => ({
            key: m.name,
            check: m.name,
            state: ['failed', 'waiting'].includes(m.status) ? 'Failing' : m.status === 'not-run' ? 'Not run yet' : m.status === 'passed' ? 'Passing' : 'Running',
            when: m.status === 'not-run' ? 'No recorded run' : `${m.when ?? ''}${m.commit && gate.head && m.commit !== gate.head ? ', older commit' : ''}` || '—',
          }))}
          columns={[
            { key: 'check', label: 'Check' },
            { key: 'state', label: 'State', stackUnder: true, byFilter: true },
            { key: 'when', label: 'Last run' },
          ]}
          filters={[
            { value: 'all', label: 'All' },
            ...['Failing', 'Not run yet', 'Passing'].map((w) => ({ value: w, label: w, test: (r) => r.state === w })),
          ]}
        />
        {fix.body}
      </ReadingDrawer>
    </>
  );
}

/* Figma's views of the Component checks card: coverage per check, the gate per day, drift from Figma. */
const CHECK_VIEWS = [
  { value: 'coverage', label: 'Coverage' },
  { value: 'gate', label: 'Gate runs' },
];

/* Audits, all in one place (CHIP rule 22 Nov): one card per audit, read from the report it saved in
   docs/reference/audit/<date>/ (/audits). An audit with no saved report says Not run. The card: score and trend,
   the day it ran, failing and needs work; ↗ opens the report read in the drawer, explained (AuditReading.jsx). Run all opens a plan first. */
const dayOf = (d) => new Date(`${d}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
const AUDIT_ICON = { product: 'ViewGrid', figma: 'Palette', ds: 'ShieldCheck', tokens: 'Key', a11y: 'Eye', agents: 'Brain' };
function AuditCard({ a }) {
  const [open, setOpen] = useDrawerUrl(`audit-${a.id}`);
  if (!a.ran) return <NoData title={a.title} icon={AUDIT_ICON[a.id] ?? 'Activity'} context={`${a.skill}`} caption="Not run: no saved report yet" />;
  const lights = a.red == null ? 'State not counted in this report' : `${a.red} failing · ${a.yellow} need work`;
  // a sentence in the reading face, only its numbers in the number face (Elleta, 23 Nov: mono is for numbers only)
  const lightsNode = a.red == null ? lights : <><b>{a.red}</b> failing · <b>{a.yellow}</b> need work</>;
  const was = a.prev ? ` · was ${a.prev.value} on ${dayOf(a.prev.day)}` : '';
  return (
    <>
      <StatCard
        title={a.title}
        icon={AUDIT_ICON[a.id] ?? 'Activity'}
        tone={auditTone(a)}
        chart="none"
        value={a.value ?? '–'}
        unit={(a.unit ?? '').replace(/^average of (\d+) screens$/, 'avg of $1')}
        context={lightsNode}
        contextSentence
        caption={`Ran ${dayOf(a.ran)}${was}`}
        onOpen={() => setOpen(true)}
      />
      {/* the drawer sits on the page, not inside the Audits card, so no card holds a panel that opens past its edge */}
      {createPortal(<AuditReading a={a} day={dayOf(a.ran)} lights={lights} open={open} onClose={() => setOpen(false)} />, document.body)}
    </>
  );
}

function AuditsSection() {
  const { data } = useCached(['/audits'], { live: true });
  const audits = data?.[0] ?? null;
  if (!audits) return <Loading place="section" title="Reading the audits" sources={[{ url: '/audits', label: "each audit's saved report" }]} />;
  const runAll = () =>
    planRun({
      title: `Run all ${audits.length} audits`,
      from: 'Health · Audits',
      subtitle: 'Plan ready · read only',
      summary: 'Read only: nothing changes except each audit saving its report. Cost in plan usage: not measured, each is a long read, so check your plan limit first. Nothing runs until you approve.',
      brief: ['Run each audit read only and save its report to docs/reference/audit/<today>/ :', ...audits.map((a) => `- ${a.title}: ${a.skill}`), 'Change no repo, Figma or config file other than the reports.'].join('\n'),
      steps: audits.map((a) => ({ id: a.id, title: `${a.title}: ${a.skill}, read only`, line: a.ran ? `Last ran ${dayOf(a.ran)}` : 'Not run yet' })),
    }).catch(() => {});
  return (
    <Flow span={12} gap={24}>
      <Card>
        <Flow gap={24}>
          <SectionHead
            icon="ShieldCheck"
            iconTone="info"
            title="Audits"
            showInfo={false}
            description={
              /* How was this measured? sits in the sentence, not on each card (template plan, 23 Nov) */
              <>
                {`${plural(audits.filter((a) => a.ran).length, 'audit')} with a saved report. `}
                <Button variant="tertiary" size="sm" onClick={() => window.dispatchEvent(new CustomEvent('chip:how', { detail: 'audits' }))}>
                  How was this measured?
                </Button>{' '}
                <Link href="#/health/audits">See the full report</Link>
              </>
            }
            action={<Button variant="secondary" size="sm" onClick={runAll}>Run all audits</Button>}
          />
          <Flow cards gap={24}>
            {audits.map((a) => (
              <AuditCard key={a.id} a={a} />
            ))}
          </Flow>
        </Flow>
      </Card>
    </Flow>
  );
}

export default function HealthContent({ model, run, checked, last, note, stale, onCheck, loading, view: startView = 'coverage' }) {
  const narrow = useNarrow();
  // on a phone a check row's count moves into its line (26 Nov, 320 look)
  const phone = useNarrow(480);
  const [view, setView] = useState(startView);
  // the Component checks row whose fixes are open in the drawer
  const [check, setCheck] = useState(null);
  const [notice, setNotice] = useState(null);
  // Check again ends with a toast that says what it found (feedback on the control plus a toast)
  const wasLoading = useRef(false);
  useEffect(() => {
    if (wasLoading.current && !loading && model?.health) setNotice({ tone: 'success', text: `Checked ${checked ?? ''}: ${model.health.pct}% healthy, ${model.health.needsWork} ${model.health.needsWork === 1 ? 'part needs' : 'parts need'} work.` });
    wasLoading.current = !!loading;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading]);
  if (!model) return <Loading title="Reading BELLA" sources={[{ url: '/data/bella.json', label: 'the parts' }, { url: '/gaps', label: 'the gaps' }, { url: '/contrast-pairs', label: 'the contrast pairs' }, { url: '/checks', label: 'the checks' }, { url: '/drift', label: 'the drift' }, { url: '/bella-gaps', label: 'what BELLA lacks' }]} />;
  const { health, contrast, rows, n } = model;
  return (
    <>
      {/* Control bar, as on Work: the last check and Check again, one group on the left. */}
      <Flow direction="row" gap={8} align="center" wrap>
        {stale ? <TextStack subtitle={stale} /> : last ? <LastRun when={clockWords(last.at)} took={tookWords(last.tookMs)} result={last.found} /> : checked ? <TextStack subtitle={`Updated ${checked}`} /> : null}
        {note ? <span aria-live="polite"><TextStack subtitle={`Changed ${note}`} /></span> : null}
        <How id="all" />
        <Button variant="tertiary" size="sm" icon="Play" leadingIcon href="#/present/1">Present</Button>
        {/* busy while the check runs: the icon turns and clicks wait (Button busy, parts-dev 99a021d) */}
        <Button variant="tertiary" size="sm" icon="RefreshDouble" leadingIcon busy={!!loading} onClick={onCheck}>
          {loading ? 'Checking…' : 'Check again'}
        </Button>
      </Flow>
      <GateBanner run={run} />
      <HowDrawer model={model} checked={checked} />
      {notice ? (
        <Toasts>
          <Toast tone={notice.tone} onClose={() => setNotice(null)}>
            {notice.text}
          </Toast>
        </Toasts>
      ) : null}
      {/* System health is two rows tall beside four of the figures and Lowest contrast takes the last row, so every row spans the content width with no empty strip or dead space (Elleta, 23 Nov: "too much space") */}
      <Flow span={12} gap={24} cards="bento">
        {health ? (
          <SystemHealth
            subtitle="Component checks that pass"
            value={health.pct}
            status={health.pct >= TARGET ? 'Healthy' : 'Below target'}
            target={TARGET}
            lowLabel="0%"
            highLabel="100%"
            countUp={false}
            passed={`${health.passed} of ${health.total} pass`}
            // the failing checks show once, in Component checks below with their fix (user test 21 Nov, item 6)
            why={
              <>
                {`Healthy means ${TARGET}% or more pass (the blue tick). `}
                {health.failing.length ? (
                  <>
                    {/* a count that looks like a link is one (second pass, S13): it opens the parts that fail */}
                    <Link href="#/system/components?filter=needs">{`${health.failing.reduce((s, r) => s + r.missing.length, 0)} checks still fail`}</Link>
                    {'; each is in Component checks below.'}
                  </>
                ) : (
                  'Every check passes.'
                )}
              </>
            }
            // the way to the parts themselves: Components on Needs work, the same count it shows there
            failing={health.needsWork ? [{ name: 'Parts that need work', count: health.needsWork, ofTotal: `of ${n} parts`, href: '#/system/components?filter=needs' }] : []}
          />
        ) : (
          <NoData title="System health" icon="Activity" context="Component checks that pass" caption="No components yet: point CHIP at BELLA" />
        )}
        {/* ↗ opens the gate's recorded runs in Component checks and brings that card into view (click test 22 Nov: it switched the view out of sight, so it read as doing nothing) */}
        <GateCard gate={model.gate} run={run} onOpen={model.gateDays.length ? () => (setView('gate'), requestAnimationFrame(() => [...document.querySelectorAll('[role="heading"], h2, h3')].find((h) => /^(Component checks|Gate runs)$/.test(h.textContent))?.scrollIntoView({ block: 'start', behavior: 'smooth' }))) : undefined} />
        <DriftCard components={model.components ?? []} d={model.drift} />
        <GapsCard g={model.bellaGaps} />
        {contrast ? <ContrastCoverage contrast={contrast} /> : null}
        {model.lowest ? (
          <StatCard
            title="Lowest contrast"
            icon="HalfMoon"
            tone={model.lowest.below ? 'warning' : 'success'}
            value={model.lowest.ratio.toFixed(2)}
            unit=":1"
            chart="bar"
            meter={{ fill: Math.round((model.lowest.ratio / 21) * 100), target: Math.round((model.lowest.bar / 21) * 100), targetText: `${model.lowest.bar}:1`, showTargetLabel: false, valueText: `${model.lowest.ratio.toFixed(2)}:1` }}
            context={model.lowest.below ? `${model.lowest.below} text pairs below ${model.lowest.bar}:1` : `Every pair clears ${model.lowest.bar}:1`}
            caption={`Scale 0 to 21:1 · ${model.lowest.checked ? `${model.lowest.checked} checks${model.lowest.declared ? ` across ${model.lowest.declared} pairs in 4 themes` : ''}` : model.lowest.failing ? `The pairs check fails (${model.lowest.failing})` : 'not counted'}`}
            // opens Foundations, whose alert leads to the token problems in Tokenized with one plan (her review, 24 Nov)
            href="#/system/foundations"
          />
        ) : (
          <NoData title="Lowest contrast" icon="HalfMoon" context="The weakest text pair" caption="No pairs measured yet" />
        )}
      </Flow>
      <Card>
        <Flow gap={24}>
          {(() => {
            const all = model.gateRuns;
            const runs = all.length;
            const first = all[0]?.at;
            // what the view reports, each number once
            const line =
              view === 'gate' ? `${runs} recorded ${runs === 1 ? 'run' : 'runs'}${first ? ` · since ${gDay(first)}` : ''} · GitHub CI and CHIP`
              // one row per check with its count on the bar; the target is the thin tick, said once here (no pips, so no "each block is 5 parts")
              : `${n} parts · target ${TARGET}%`;
            // her 21 Nov pick (question 1 A, "the control at teh top right and the feedback under?"): the
            // switch at the head's right end, and what the view reports in the line under the title
            return (
              <SectionHead
                icon="ShieldCheck"
                iconTone="info"
                title={view === 'gate' ? 'Gate runs' : 'Component checks'}
                showInfo={false}
                description={line}
                action={<SegmentedControl options={CHECK_VIEWS} value={view} onChange={setView} label="Component checks view" />}
              />
            );
          })()}
          {view === 'gate' && !model.gateDays.length ? (
            <EmptyState size="lane" {...markOf('🚦')} title="No run recorded" line="Neither GitHub CI nor CHIP has a gate run on record yet." />
          ) : view === 'gate' ? (
            // her pick "C · Apple style" (22 Nov): bars per half hour, failures red with a cross, a callout on hover or
            // the arrow keys, D W M Y; BELLA's BarChart draws it from the runs CHIP and GitHub recorded
            <GateBars runs={model.gateRuns} readAt={model.gateReadAt} />
          ) : (
            // her pick "C · Weather rows" (22 Nov): one row per check, a block per 5 parts against the dashed
            // target, the count at the right; no divider under the last row. Each failing check's fix is in
            // Needs you below, so a row carries no action of its own.
            // plain bars with the count on them; a check below the target is red, the target is a thin tick (second pass)
            // every row opens its check: the parts that miss it, one plan, Send all (her review, 24 Nov: "every row opens
            // the fixes for that check with a batch plan and Send all"); BELLA ListRow makes the whole row the target,
            // the same Progress bar in its Below slot
            <ListRowGroup ariaLabel="Component checks">
              {rows.map((r) => (
                <ListRow
                  key={r.id}
                  as="div"
                  layout="inline"
                  title={r.short ?? r.title}
                  // the state word in the sentence, never a colour (chart rules, 26 Nov): "Failing: 30 parts to go" beside "80 of 110";
                  // on a phone the count joins the line ("Failing · 80 of 110") so "Accessibility" fits beside its arrow at 320
                  description={phone ? `${r.state} · ${r.pass} of ${n}` : r.missing.length ? `${r.state}: ${r.missing.length} ${r.missing.length === 1 ? 'part' : 'parts'} to go` : `${r.state}: all ${n} parts pass`}
                  value={phone ? undefined : `${r.pass} of ${n}`}
                  progress={<Progress label={`${r.short ?? r.title}: ${r.pass} of ${n} parts, ${r.state}`} showLabel={false} fill={r.fill} tone={r.fill >= TARGET ? 'success' : 'danger'} target={TARGET} showTarget showTargetLabel={false} />}
                  onClick={r.missing.length ? () => setCheck(r) : undefined}
                  trailing={r.missing.length ? true : undefined}
                />
              ))}
            </ListRowGroup>
          )}
        </Flow>
      </Card>
      {/* Accessibility and Contrast open one plan (26 Nov); the other checks keep their own drawer */}
      {check && (check.id === 'a11y' || check.id === 'contrast') ? <AccessibilityDrawer rows={rows} n={n} onClose={() => setCheck(null)} /> : <CheckDrawer row={check} n={n} onClose={() => setCheck(null)} />}
      <AuditsSection />
    </>
  );
}

/* Accessibility and Contrast, one plan (26 Nov): why the two counts are short, every part that misses either as one
   compact table (part, what is missing, who), and ONE recommended plan, easiest first (accessibilityPlan.js). Start opens
   the plan to approve; nothing runs before that, and the card then shows on Work. */
function AccessibilityDrawer({ rows, n, onClose }) {
  const got = useCached(['/gaps']).data?.[0];
  const runs = useCached(['/runs']).data?.[0]?.runs ?? [];
  const a = got?.gaps ? accessibilityPlan({ gaps: got.gaps, rows, n }) : null;
  const fix = useFixPlan(a?.plan ? { ...a.plan, minutes: measuredMinutes(runs) } : null, onClose);
  // said in the footer, where she is looking: why a row started no run
  const [note, setNote] = useState(null);
  const openOne = (name) => {
    const part = a.parts.find((p) => p.part === name);
    const plan = onePartPlan(part);
    if (!plan) return setNote(part.group === 'remove' ? `${name} is to be removed, so no run touches it.` : `${name} waits for your answer, so no run starts yet.`);
    onClose(); // the drawer closes first, so the plan sheet opens on top, never under it
    setTimeout(() => planRun(plan).catch(() => {}), 150);
  };
  const a11y = rows.find((r) => r.id === 'a11y');
  const contrast = rows.find((r) => r.id === 'contrast');
  const G = a?.groups;
  const since = got?.recordSince;
  const count = (k) => `${k} ${k === 1 ? 'part' : 'parts'}`;
  const verb = (k, one, many) => (k === 1 ? one : many);
  return (
    <ReadingDrawer
      open
      onClose={onClose}
      label="Accessibility"
      status={`${n} parts · target ${TARGET}%`}
      answer={
        a ? (
          <>
            <Marker>{count(a.a11yMissing)}</Marker>
            {` ${verb(a.a11yMissing, 'has', 'have')} no accessibility record and `}
            <Marker>{count(a.contrastMissing)}</Marker>
            {` no contrast pair.`}
            {since ? ` All ${count(since.parts)} added after ${new Date(since.after).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} came with a record.` : ''}
          </>
        ) : (
          'Reading which parts miss what.'
        )
      }
      picture={
        <Flow as="ul" gap={12} aria-label="The two counts">
          <li><Progress label={`Accessibility record: ${a11y.state}`} value={`${a11y.pass} of ${n} parts`} fill={a11y.fill} tone={a11y.fill >= TARGET ? 'success' : 'danger'} target={TARGET} showTarget showTargetLabel={false} /></li>
          <li><Progress label={`Contrast pair: ${contrast.state}`} value={`${contrast.pass} of ${n} parts`} fill={contrast.fill} tone={contrast.fill >= TARGET ? 'success' : 'danger'} target={TARGET} showTarget showTargetLabel={false} /></li>
        </Flow>
      }
      source={{ from: "BELLA's contracts, declared contrast pairs and git history" }}
      footer={fix.footer}
      footerNote={note ?? fix.footerNote}
      notice={fix.notice}
    >
      {a ? (
        <>
          <Inset>
            <Flow as="ul" gap={8} bullets aria-label="Who closes what">
              {G.draft.length ? <li><TextStack body={<><strong>Agent drafts:</strong> <Marker>{count(G.draft.length)}</Marker> from their code.</>} /></li> : null}
              {G.contract.length ? <li><TextStack body={<><strong>Contract first:</strong> <Marker>{count(G.contract.length)}</Marker> {verb(G.contract.length, 'needs', 'need')} a contract to hold the record.</>} /></li> : null}
              {G.decide.length ? <li><TextStack body={<><strong>You decide:</strong> <Marker>{count(G.decide.length)}</Marker> {verb(G.decide.length, 'waits', 'wait')} for your answer{a.draftedToo.length ? `; ${a.draftedToo.map((p) => p.part).join(', ')} still ${verb(a.draftedToo.length, 'gets', 'get')} a draft` : ''}.</>} /></li> : null}
              {G.remove.length ? <li><TextStack body={<><strong>To remove:</strong> <Marker>{count(G.remove.length)}</Marker> {verb(G.remove.length, 'leaves', 'leave')} BELLA once you have seen the list; with your answers, both then reach {a.stays} of {a.stays}.</>} /></li> : null}
            </Flow>
          </Inset>
          {/* a row opens the plan for that part alone, as the other checks' rows do (24 Nov) */}
          <ReadingTable
            caption="Parts that miss either; open one for its own plan"
            unit="parts"
            density="compact"
            rows={a.parts}
            onOpen={openOne}
            filters={[
              { value: 'all', label: 'All' },
              { value: 'draft', label: 'Drafts', test: (p) => p.group === 'draft' },
              { value: 'contract', label: 'Contract', test: (p) => p.group === 'contract' },
              { value: 'decide', label: 'Yours', test: (p) => p.group === 'decide' },
              { value: 'remove', label: 'Remove', test: (p) => p.group === 'remove' },
            ]}
            columns={[
              { key: 'part', label: 'Part', sortable: true },
              { key: 'missing', label: 'What is missing', stackUnder: true },
              { key: 'who', label: 'Who', sortable: true },
            ]}
          />
          {fix.body}
        </>
      ) : (
        <Loading title="Reading which parts miss what" place="section" sources={[{ url: '/gaps', label: "each part's checks" }]} />
      )}
    </ReadingDrawer>
  );
}

/* One check's fixes (her review, 24 Nov): the parts that miss it in one table, and Send all, which opens one plan for
   every one of them (handOff: BELLA's brief per part); nothing runs until she approves it. Opened from its row. */
function CheckDrawer({ row, n, onClose }) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(null);
  const sendAll = async () => {
    setBusy(true);
    setNote(null);
    try {
      onClose();
      await handOff(row);
    } catch (e) {
      if (!e.shown) setNote(`Not sent: ${e.message}.`);
    } finally {
      setBusy(false);
    }
  };
  const sendOne = async (part) => {
    try {
      onClose();
      await handOff({ ...row, missing: [part] });
    } catch (e) {
      if (!e.shown) setNote(`Not sent: ${e.message}.`);
    }
  };
  if (!row) return null;
  return (
    <ReadingDrawer
      open
      onClose={onClose}
      label={row.title}
      status={`${row.missing.length} of ${n} parts miss it`}
      answer={<><Marker>{`${row.missing.length} parts`}</Marker>{` ${row.some}.`}</>}
      picture={<Progress label={`Parts that pass ${row.short ?? row.title}`} value={`${row.pass} of ${n}`} fill={row.fill} tone={row.fill >= TARGET ? 'success' : 'danger'} target={TARGET} showTarget showTargetLabel={false} />}
      footer={row.action ? <Button variant="primary" busy={busy} onClick={busy ? undefined : sendAll}>{`Send all ${row.missing.length}`}</Button> : undefined}
      footerNote={note ?? (row.action ? 'Or open one part for its own plan.' : undefined)}
      source={{ from: "BELLA's own check of every part" }}
    >
      {/* a part's row opens the plan for that part alone (24 Nov, the demo: one part, a real change, a run that passes) */}
      <ReadingTable caption={`Parts that miss ${row.short ?? row.title}`} unit="parts" rows={row.missing.map((p) => ({ key: p, part: p }))} columns={[{ key: 'part', label: 'Part' }]} onOpen={row.action ? (p) => sendOne(p) : undefined} />
    </ReadingDrawer>
  );
}

