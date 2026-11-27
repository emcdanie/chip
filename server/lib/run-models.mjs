// The models a run may use, for its plan (27 Nov 2026: when Claude cannot run a job, CHIP offers another model). CHIP
// picks one by the job and a maintainer may change it; each says where it runs, what it may do and what it costs,
// measured from saved runs or "not measured yet".
import { listModels } from './llm.js';
import { CHIP_CLAUDE_MODEL, CHIP_EMBED_MODEL } from './config.mjs';
import { OPENROUTER_MODELS, state as openrouterState } from './openrouter-settings.mjs';
import { isCloud } from './outbound.mjs';

export const CAN = {
  claude: 'edit files and run the build in a copy. No commit or push.',
  local: 'edit styles, specs and docs in a copy. No component code, scripts, push or Figma.',
  openrouter: 'edit styles, specs and docs; no code. Scanned before it leaves this Mac.',
};
export const placeOf = (id) => (id?.startsWith('local:') ? 'local' : id?.startsWith('openrouter:') ? 'openrouter' : 'claude');
export const labelOf = (id) => (!id || id === 'claude' ? 'Claude' : id.slice(id.indexOf(':') + 1).split('/').pop());
const sizeOf = (n) => Number(String(n).match(/(\d+(?:\.\d+)?)b\b/i)?.[1] ?? 0);

/** "Not measured yet", or what finished runs on this model cost and how many passed. Pure. */
export function measured(id, runs = []) {
  const mine = runs.filter((r) => (r.model ?? 'claude') === id && ['passed', 'kept', 'failed', 'nochange'].includes(r.status));
  const passed = mine.filter((r) => r.status === 'passed' || r.status === 'kept').length;
  const costs = mine.map((r) => r.cost).filter((n) => Number.isFinite(n) && n > 0);
  return {
    cost: costs.length ? `about $${(costs.reduce((a, b) => a + b, 0) / costs.length).toFixed(2)} a run, from ${costs.length} ${costs.length === 1 ? 'run' : 'runs'}` : 'not measured yet',
    record: mine.length ? `${passed} of ${mine.length} runs passed the gate` : 'not measured yet',
  };
}

const COST = { claude: (m) => `Uses your Claude plan; cost ${m.cost}${m.cost === 'not measured yet' ? '' : ' at API prices'}`, local: () => 'Free: it runs on this Mac', openrouter: (m) => `Paid per use, up to the key’s cap; cost ${m.cost}` };

/** { models, pick }. `after`: the model of the run that failed, when this plan offers another one. Pure. */
export function runModelsFrom({ local = [], openrouter = { ready: false }, routed = OPENROUTER_MODELS, runs = [], after = null } = {}) {
  const make = (id, available, why = null) => {
    const place = placeOf(id);
    const m = measured(id, runs);
    const small = place === 'local' && sizeOf(id.slice(6)) > 0 && sizeOf(id.slice(6)) < 20;
    return { id, label: labelOf(id), place, available, why, can: `${CAN[place]}${small ? ' A small model: it may stop with no change.' : ''}`, cost: COST[place](m), record: m.record };
  };
  const models = [
    make('claude', true),
    // the largest first: editing code is the harder job, and every one of them is free
    ...local.filter((n) => !isCloud(n)).sort((a, b) => sizeOf(b) - sizeOf(a)).map((n) => make(`local:${n}`, true)),
    ...routed.map((n) => make(`openrouter:${n}`, openrouter.ready, openrouter.ready ? null : 'OpenRouter is not set up')),
  ];
  // Claude unless it has just failed; then a free model on this Mac, then OpenRouter
  const other = models.find((m) => m.available && m.id !== after && m.place !== 'claude');
  return { models, pick: after ? (other?.id ?? null) : 'claude' };
}

export async function runModels({ runs = [], after = null } = {}) {
  const names = ((await listModels()) ?? []).filter((n) => !n.startsWith(CHIP_EMBED_MODEL));
  return { ...runModelsFrom({ local: names, openrouter: openrouterState(), runs, after }), claudeModel: CHIP_CLAUDE_MODEL };
}
