// Health's Accessibility and Contrast counts open one plan (26 Nov): why the counts are what they are, every part that
// misses either as one compact table (the part, what is missing, who closes it), and ONE recommended plan, easiest
// first. Each part's group, what it misses and who closes it come from /gaps (server/lib/gaps.mjs planOf), read from
// BELLA's source and contracts; nothing here is typed per part. No imports, so the server tests can read it.

const GROUP = {
  draft: { order: 1, who: 'Agent', label: 'Agent drafts' },
  contract: { order: 2, who: 'Agent', label: 'Contract first' },
  decide: { order: 3, who: 'You', label: 'You decide' },
  remove: { order: 4, who: 'You', label: 'To remove' },
};
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** gaps: /gaps .gaps; rows: Health's check rows (ids a11y and contrast); n: parts in BELLA. */
export function accessibilityPlan({ gaps = {}, rows = [], n = 0 }) {
  const a11y = rows.find((r) => r.id === 'a11y');
  const contrast = rows.find((r) => r.id === 'contrast');
  const byName = new Map();
  for (const [check, row] of [['a11y', a11y], ['contrast', contrast]]) {
    for (const name of row?.missing ?? []) {
      const it = gaps[check]?.[name];
      const plan = it?.plan ?? { group: 'draft', who: 'agent', need: check === 'a11y' ? 'Its accessibility record' : 'Its contrast pairs', size: 'S' };
      const was = byName.get(name);
      const line = { check, ...plan };
      // a part that misses both: one row, the harder group wins (remove > decide > contract > draft)
      if (!was) byName.set(name, { name, lines: [line] });
      else was.lines.push(line);
    }
  }
  const parts = [...byName.values()].map((p) => {
    const lead = [...p.lines].sort((a, b) => GROUP[b.group].order - GROUP[a.group].order)[0];
    const checks = p.lines.map((l) => (l.check === 'a11y' ? 'Accessibility' : 'Contrast'));
    return {
      key: p.name,
      part: p.name,
      group: lead.group,
      missing: p.lines.length > 1 && lead.group !== 'remove' ? p.lines.map((l) => l.need).join('; ') : lead.need,
      checks: checks.join(' and '),
      who: GROUP[lead.group].who,
      size: lead.size,
    };
  });
  parts.sort((a, b) => GROUP[a.group].order - GROUP[b.group].order || a.part.localeCompare(b.part));
  const of = (g) => parts.filter((p) => p.group === g);
  const draft = of('draft');
  const contract = of('contract');
  const decide = of('decide');
  const remove = of('remove');
  const names = (list) => list.map((p) => p.part).join(', ');
  const stays = n - remove.length;
  // a part with no colours of its own is one decision for all of them (how its contract says so), not one per part
  const noColour = decide.filter((p) => /no colours of its own/i.test(p.missing));
  const questions = decide.length - noColour.length + (noColour.length ? 1 : 0);
  // the plan, easiest first; short step titles (a Step bolds its title), each with its size
  const outline = [
    draft.length && `Draft ${plural(draft.length, 'record')} from code · S`,
    contract.length && `Contracts for ${names(contract)} · M`,
    questions && `Answer ${plural(questions, 'question')} in Needs you · S`,
    (draft.length || contract.length || decide.length) && 'Review every draft in one pass · S',
    'Land in BELLA, rebuild the spec · S',
    `Both bars at ${stays} of ${stays}${remove.length ? ` once ${plural(remove.length, 'part')} ${remove.length === 1 ? 'goes' : 'go'}` : ''}`,
  ].filter(Boolean);
  const brief = [
    `Close BELLA's Accessibility and Contrast gaps for ${plural(parts.length - remove.length, 'part')}, in one branch and one commit through BELLA's gate. Never push.`,
    ...draft.map((p) => `- ${p.part}: draft $extensions.bella.a11y in tokens/contracts.json from its .tsx, CSS and tokens (${p.missing.toLowerCase()}). Measure ratios with scripts/contrast-pairs.mjs maths and the target in the browser; date it "Drafted <date>", never "Verified".`),
    ...contract.map((p) => `- ${p.part}: write its Tier 3 contract from the exported Props first (contract-parity must pass), then draft its a11y record as above.`),
    ...decide.filter((p) => !noColour.includes(p)).map((p) => `- ${p.part}: do not write it yet. Post one Needs you question: ${p.missing}`),
    noColour.length ? `- ${names(noColour)}: no colours of their own. Post ONE Needs you question with a proposed contract field that says so, which CHIP's Contrast count reads; add no pair.` : null,
    'Post every draft as one Needs you card for review; land only what she accepts. Then npm run build so bella.dsds.yaml records it, and node scripts/contrast-pairs.mjs must pass in all four themes.',
    remove.length ? `Leave ${names(remove)} alone: they are to be removed, which waits for her to see that list.` : null,
    'Follow BELLA AGENTS.md; no new tokens.',
  ].filter(Boolean).join('\n');
  return {
    parts,
    groups: { draft, contract, decide, remove },
    a11yMissing: a11y?.missing?.length ?? 0,
    contrastMissing: contrast?.missing?.length ?? 0,
    stays,
    plan: {
      title: `Accessibility records for ${plural(parts.length - remove.length, 'part')}`,
      from: 'Health · Accessibility',
      doneSays: `every part BELLA keeps has its accessibility record and contrast pairs`,
      summary: `${plural(draft.length + contract.length, 'part')} can be drafted by an agent; ${plural(questions, 'question')} ${questions === 1 ? 'needs' : 'need'} your answer first.`,
      outline,
      brief,
      steps: [...draft, ...contract, ...decide].map((p) => ({ id: p.part, title: `${p.group === 'decide' ? 'Ask' : 'Draft'}: ${p.part}` })),
      youDo: questions ? `answer ${plural(questions, 'question')} and review the drafts in Needs you, then Accept.` : 'review the drafts in Needs you, then Accept.',
      expect: 'a card on Work; drafts wait for your review in Needs you; works on a copy of BELLA; nothing is pushed.',
    },
  };
}
