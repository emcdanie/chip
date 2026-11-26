// Health's Accessibility and Contrast counts open one plan (26 Nov): why the counts are what they are, every part that
// misses either as one compact table (the part, what is missing, who closes it), and ONE recommended plan, easiest
// first. Each part's group, what it misses and who closes it come from /gaps (server/lib/gaps.mjs planOf), read from
// BELLA's source and contracts; nothing here is typed per part. No imports, so the server tests can read it.

const GROUP = {
  draft: { order: 1, who: 'Agent' },
  contract: { order: 2, who: 'Agent' },
  decide: { order: 3, who: 'You' },
  remove: { order: 4, who: 'You' },
};
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

const LABEL = { a11y: 'Accessibility', contrast: 'Contrast' };
const drafts = (l) => l.group === 'draft' || l.group === 'contract';

/* The run's brief line for one thing an agent writes: a part's record, its contract and record, or its pairs. */
const writeLine = (name, l) => {
  if (l.check === 'contrast') return `- ${l.how ?? `${name}: add its contrast pairs to PAIRS in scripts/contrast-pairs.mjs.`}`;
  if (l.group === 'contract') return `- ${name}: write its Tier 3 contract from the exported Props first (contract-parity must pass), then draft $extensions.bella.a11y in it.`;
  return `- ${name}: draft $extensions.bella.a11y in tokens/contracts.json from its .tsx, CSS and tokens (${l.need.toLowerCase()}).`;
};

/* The run is headless and its prompt says "nobody will answer: decide". What is hers is therefore said in so many words:
   write nothing for it, ask in the summary. Parts with no colours of their own are one question for all of them. */
function askLines(parts) {
  const ask = parts.flatMap((p) => p.lines.filter((l) => l.group === 'decide').map((l) => ({ name: p.part, ...l })));
  const colourless = ask.filter((l) => l.noColour).map((l) => l.name);
  const rest = ask.filter((l) => !l.noColour);
  return [
    ...rest.map((l) => `- Question, ${l.name} (${LABEL[l.check]}): ${l.need}`),
    colourless.length ? `- Question, one for ${colourless.join(', ')}: no colours of their own. How should a contract say so? Propose a field CHIP's Contrast count can read; add no pair and no field.` : null,
  ].filter(Boolean);
}

function briefOf({ intro, parts, leave = [] }) {
  const write = parts.flatMap((p) => p.lines.filter(drafts).map((l) => writeLine(p.part, l)));
  const asks = askLines(parts);
  return [
    intro,
    'One change; CHIP commits it through BELLA\'s gate. Never push.',
    'Date each record "Drafted <date>", never "Verified": take ratios with the maths in scripts/contrast-pairs.mjs and target sizes from the CSS, and say that no browser or screen reader checked them.',
    ...write,
    asks.length ? 'Do not decide the next ones, even though nobody answers during the run: write nothing for them and end your summary with each question.' : null,
    ...asks,
    'Then npm run build so bella.dsds.yaml records what changed, and node scripts/contrast-pairs.mjs must pass in all four themes.',
    leave.length ? `Leave ${leave.join(', ')} alone: to be removed, which waits for her to see that list.` : null,
    'Follow BELLA AGENTS.md; no new tokens; leave every other part alone.',
  ].filter(Boolean).join('\n');
}

/** gaps: /gaps .gaps; rows: Health's check rows (ids a11y and contrast); n: parts in BELLA. */
export function accessibilityPlan({ gaps = {}, rows = [], n = 0 }) {
  const a11y = rows.find((r) => r.id === 'a11y');
  const contrast = rows.find((r) => r.id === 'contrast');
  const byName = new Map();
  for (const [check, row] of [['a11y', a11y], ['contrast', contrast]]) {
    for (const name of row?.missing ?? []) {
      const it = gaps[check]?.[name];
      const plan = it?.plan ?? { group: 'draft', who: 'agent', need: check === 'a11y' ? 'Its accessibility record' : 'Its contrast pairs', size: 'S' };
      const line = { check, ...plan };
      // a part that misses both: one row, the harder group wins (remove > decide > contract > draft)
      if (!byName.has(name)) byName.set(name, { name, lines: [line] });
      else byName.get(name).lines.push(line);
    }
  }
  const parts = [...byName.values()].map((p) => {
    const lead = [...p.lines].sort((a, b) => GROUP[b.group].order - GROUP[a.group].order)[0];
    const mixed = lead.group === 'decide' && p.lines.some(drafts);
    return {
      key: p.name,
      part: p.name,
      group: lead.group,
      lines: p.lines,
      missing: p.lines.length > 1 && lead.group !== 'remove' ? p.lines.map((l) => `${LABEL[l.check]}: ${l.need}`).join('. ') : lead.need,
      who: mixed ? 'Agent and you' : GROUP[lead.group].who,
    };
  });
  parts.sort((a, b) => GROUP[a.group].order - GROUP[b.group].order || a.part.localeCompare(b.part));
  const of = (g) => parts.filter((p) => p.group === g);
  const draft = of('draft');
  const contract = of('contract');
  const decide = of('decide');
  const remove = of('remove');
  const keep = parts.filter((p) => p.group !== 'remove');
  const names = (list) => list.map((p) => p.part).join(', ');
  const stays = n - remove.length;
  // counted per line, not per row: a part waiting on a question can still have its record drafted
  const having = (check, test) => keep.filter((p) => p.lines.some((l) => l.check === check && test(l)));
  const records = having('a11y', drafts);
  const behindContract = having('a11y', (l) => l.group === 'contract');
  const pairs = having('contrast', drafts);
  const written = keep.filter((p) => p.lines.some(drafts));
  const questions = askLines(keep).length;
  const draftedToo = decide.filter((p) => p.lines.some(drafts));
  const wrote = [records.length && plural(records.length, 'record'), pairs.length && `contrast pairs for ${plural(pairs.length, 'part')}`].filter(Boolean).join(' and ');
  const reach = a11y ? a11y.pass + records.length : 0;
  // the plan, easiest first; short step titles (a Step bolds its title), each with its size
  const outline = [
    records.length - behindContract.length > 0 && `Draft ${plural(records.length - behindContract.length, 'record')} from code · S`,
    pairs.length && `Add contrast pairs for ${plural(pairs.length, 'part')} · S`,
    behindContract.length && `Contracts for ${names(behindContract)}, then their records · M`,
    questions && `Ask you ${plural(questions, 'question')} in its summary · S`,
    'Pass BELLA’s gate; you Accept or Undo · S',
  ].filter(Boolean);
  const plan = written.length
    ? {
        title: `Accessibility and contrast for ${plural(keep.length, 'part')}`,
        from: 'Health · Accessibility',
        doneSays: `${wrote} drafted${questions ? `; ${plural(questions, 'question')} ${questions === 1 ? 'waits' : 'wait'} for your answer` : ''}`,
        summary: `An agent can draft ${wrote}${questions ? `; ${plural(questions, 'question')} ${questions === 1 ? 'needs' : 'need'} your answer` : ''}.`,
        outline,
        brief: briefOf({ intro: `Close BELLA's Accessibility and Contrast gaps for ${plural(keep.length, 'part')}.`, parts: keep, leave: remove.map((p) => p.part) }),
        steps: written.map((p) => ({ id: p.part, title: `Draft: ${p.part}` })),
        youDo: `read the drafts when the run ends, then Accept or Undo${questions ? `; answer its ${plural(questions, 'question')}` : ''}.`,
        expect: `a card on Work${records.length ? `; Accessibility then reads ${reach} of ${n}` : ''}; no question is decided for you; nothing is pushed.`,
      }
    : null;
  return {
    parts,
    groups: { draft, contract, decide, remove },
    draftedToo,
    a11yMissing: a11y?.missing?.length ?? 0,
    contrastMissing: contrast?.missing?.length ?? 0,
    stays,
    plan,
  };
}

/** One part's own plan, from its row (24 Nov: one part, a real change, a run that passes). Null when nothing about it
 *  can be drafted yet: it waits on her answer, or it is to be removed. */
export function onePartPlan(part) {
  if (!part || part.group === 'remove' || !part.lines.some(drafts)) return null;
  const what = part.lines.filter(drafts).map((l) => LABEL[l.check].toLowerCase()).join(' and ');
  return {
    title: `${part.part}: draft its ${what}`,
    from: 'Health · Accessibility',
    doneSays: `${part.part}'s ${what} is drafted`,
    brief: briefOf({ intro: `Close BELLA's ${what} gap for ${part.part}.`, parts: [part] }),
    // no summary: the sheet then says that nothing runs until she approves, and the step says what is missing
    steps: [{ id: part.part, title: `Draft: ${part.part}`, line: part.missing }],
  };
}
