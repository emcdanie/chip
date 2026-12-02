// Drift's plans, in one place (26 Nov 2026): the one plan on Health, a part's own plan, the New drawer's drift job and
// the studio's parity fixes all say the same direction. The code as built on 24 Nov is the right design and Figma is
// behind it (CHIP rules, Figma, 25 Nov), so a difference is closed in Figma, never by changing code to match old Figma.
// Her own Figma edits stay (22 Nov) and are listed for her. Pure: the pages add the scope buttons and the run time.

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** What every brief that touches a Figma difference tells the agent. */
export const FIGMA_RULES = [
  'The code is the decided design: close a Figma difference by changing Figma to match the code. Never change src/, tokens/, contracts or stories to match Figma.',
  "Elleta's own Figma edits are the decision. A value changed in Figma since the code was built, in a version not named 'Agent · …', is hers: keep it and list it under 'For Elleta to decide'. If you cannot tell who changed it, treat it as hers.",
  "Check each difference before listing it. A token on a layer that is another part's instance belongs to that part, and a shadow, size or retired variable name can be the same value under another name: leave those and say how many.",
  "Figma is written only through the Desktop Bridge, one writer at a time, ending in a saved version named 'Agent · <what changed> · <date>'. A headless run cannot write Figma: list each Figma change under 'For the parts session'.",
  'Rebuild a spec only after Figma is level, from a fresh Figma read: node scripts/spec-build.mjs <Name> --figma <read>.json, then npm run spec:names -- --write <Name>. A spec that holds a Figma read is never rebuilt without one, which would drop the read.',
];

/** Where a part's picked fixes are sent by default: Figma parity alone goes to Figma, other fixes to the code. */
export const defaultTarget = (fixes) => {
  const parity = fixes.filter((f) => f.id.startsWith('parity-')).length;
  return !parity ? 'code' : parity === fixes.length ? 'figma' : 'both';
};

/** A part's drift in one line. */
export const driftLine = (p) =>
  p.noSpec
    ? 'No spec yet'
    : [p.differ ? plural(p.differ, 'Figma difference') : p.compared ? 'Matches Figma' : 'Not read from Figma', p.specBehind.length ? `spec behind on ${plural(p.specBehind.length, 'prop')}` : null].filter(Boolean).join(' · ');

const toRead = (p) => `- ${p.name}: no spec. Run node scripts/spec-build.mjs ${p.name} and keep the generated file.`;
// the direction comes first: the plan sheet shows the start of each line
const toLevel = (p) => `- ${p.name}: bring Figma level with the code on ${p.fields.join('; ')}.`;
// a spec with a Figma read waits for a fresh one; a spec never read can be rebuilt from the code alone
const toRebuild = (p) =>
  p.compared
    ? `- ${p.name}: the spec is behind the code (${p.specBehind.join('; ')}). Bring Figma level, then rebuild the spec from a fresh Figma read; with no read, list it under 'For the parts session'.`
    : `- ${p.name}: the spec is behind the code (${p.specBehind.join('; ')}). Rebuild it with node scripts/spec-build.mjs ${p.name}.`;
const linesFor = (p, scope) => {
  if (p.noSpec) return [toRead(p)];
  const figma = p.compared && p.differ ? [toLevel(p)] : [];
  const behind = p.specBehind.length ? [toRebuild(p)] : [];
  return scope === 'figma' ? figma : scope === 'behind' ? behind : [...figma, ...behind];
};
const outlineFor = (p, scope) => {
  if (p.noSpec) return `${p.name}: write its spec from the code`;
  if (scope !== 'behind' && p.compared && p.differ) return `${p.name}: bring Figma level with the code on ${plural(p.fields.length, 'field')}`;
  return `${p.name}: rebuild its spec${p.compared ? ' after a fresh Figma read' : ''}, behind on ${plural(p.specBehind.length, 'prop')}`;
};

/** The parts each scope covers. */
export function driftScopes(d) {
  const nospec = d.parts.filter((p) => p.noSpec);
  const behind = d.parts.filter((p) => !p.noSpec && p.specBehind.length);
  const figma = d.parts.filter((p) => p.compared && p.differ);
  return { nospec, behind, figma, all: [...new Map([...nospec, ...behind, ...figma].map((p) => [p.name, p])).values()] };
}

/** The one plan for Drift: what the scope covers, the brief for the agent, and what she does and gets. */
export function driftBatch(d, scope) {
  const scopes = driftScopes(d);
  const pick = scopes[scope] ?? [];
  const n = plural(pick.length, 'part');
  const title = {
    figma: `Bring Figma level with the code on ${n}`,
    behind: `Bring ${plural(pick.length, 'spec')} up to the code`,
    nospec: `Write the spec of ${n}`,
    all: `Close the drift of ${n}, in Figma and the specs`,
  }[scope];
  const summary = {
    figma: `${pick.length} of ${d.compared} parts read from Figma differ. Figma is brought level with the code.`,
    behind: `${pick.length} of ${d.total} parts have a spec behind their code. The spec follows the code.`,
    nospec: `${pick.length} of ${d.total} parts have no spec. Each is written from its code.`,
    all: `${pick.length} of ${d.total} parts differ. Figma and the specs follow the code.`,
  }[scope];
  const touchesFigma = pick.some((p) => p.compared && (p.differ || p.specBehind.length));
  return {
    title,
    from: 'Health · Drift',
    summary,
    options: [
      { value: 'nospec', label: `No spec ${scopes.nospec.length}`, n: scopes.nospec.length },
      { value: 'behind', label: `Spec behind ${scopes.behind.length}`, n: scopes.behind.length },
      { value: 'figma', label: `Differ from Figma ${scopes.figma.length}`, n: scopes.figma.length },
      { value: 'all', label: 'All', n: scopes.all.length },
    ].filter((o) => o.n),
    brief: [`${title}. The code stays as it is:`, ...pick.flatMap((p) => linesFor(p, scope)), ...(touchesFigma ? FIGMA_RULES : []), 'Follow BELLA AGENTS.md; no new tokens.'].join('\n'),
    // one line per part to read; the brief above lists every field and is what runs
    outline: [...pick.map((p) => outlineFor(p, scope)), 'The code stays as it is', ...(touchesFigma ? ['Your own Figma edits are kept and listed for you to decide'] : [])],
    youDo: touchesFigma ? 'press Start, approve the plan, then decide any value listed as your own Figma edit.' : undefined,
    expect: touchesFigma ? 'a card on Work with the Figma changes listed for the parts session; this run writes no Figma and no code; nothing is pushed.' : 'a card on Work; works on a copy of BELLA; the gate runs first; nothing is pushed.',
  };
}

/** One part's own plan. */
export function driftPlan(p) {
  const level = !p.noSpec && p.compared && p.differ > 0;
  const steps = [];
  if (p.noSpec) steps.push({ id: 'spec', title: `Write ${p.name}'s spec from its code` });
  if (level) steps.push({ id: 'figma', title: `List what brings Figma level with ${p.name}'s code on ${plural(p.differ, 'difference')}` }, { id: 'hers', title: 'Keep your own Figma edits and list them for you to decide' });
  if (!p.noSpec && p.specBehind.length) steps.push({ id: 'spec', title: `Rebuild ${p.name}'s spec${p.compared ? ' after a fresh Figma read' : ''}: it is behind on ${plural(p.specBehind.length, 'prop')}` });
  const touchesFigma = p.compared && (p.differ > 0 || p.specBehind.length > 0);
  const brief = [`Close ${p.name}'s drift. The code stays as it is:`, ...linesFor(p, 'all'), ...(touchesFigma ? FIGMA_RULES : []), 'Follow BELLA AGENTS.md; no new tokens.'].join('\n');
  return { title: level ? `Bring Figma level with ${p.name}'s code` : `Fix ${p.name}'s spec`, from: 'Health · Drift', brief, steps };
}
