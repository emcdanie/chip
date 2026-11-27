// Errors in plain words (Elleta, 22 Nov: "when i ask questions in the chat its unclear whats an error it just says
// yaml.. i dont get it"). Every error that reaches a page is three lines: what failed, why in one clause, and what
// she can do. The raw exception goes to the server log and never to the page.
const KINDS = [
  { id: 'yaml', test: /yaml|YAMLException|bad indentation|duplicated mapping key|unidentified alias|end of the stream or a document separator/i, what: "I couldn't read one of BELLA's spec files.", why: "it isn't valid YAML, so nothing could be read from it", can: ['try-again', 'ask-agent', 'open-file'] },
  { id: 'model-off', test: /ECONNREFUSED|fetch failed|11434|ollama|not reachable/i, what: "The local model isn't running.", why: "Ollama didn't answer on this Mac", can: ['try-again'] },
  { id: 'no-index', test: /no index/i, what: "I can't search BELLA's docs yet.", why: "they haven't been indexed on this Mac", can: ['try-again', 'ask-agent'] },
  { id: 'login', test: /not signed in|login|not installed/i, what: "Claude isn't available.", why: 'Claude Code is not signed in on this Mac', can: ['try-again'] },
  { id: 'timeout', test: /timed? ?out|took longer|ETIMEDOUT|aborted/i, what: 'That took too long.', why: 'the answer did not come back in time and was stopped', can: ['try-again'] },
  { id: 'missing', test: /ENOENT|no such file|not found/i, what: "I couldn't find a file I needed.", why: 'it is not where CHIP looks for it', can: ['try-again', 'ask-agent', 'open-file'] },
  { id: 'json', test: /JSON|Unexpected token/i, what: "I couldn't read a data file.", why: "it isn't valid JSON", can: ['try-again', 'ask-agent', 'open-file'] },
  { id: 'origin', test: /origin not allowed/i, what: 'CHIP refused that request.', why: 'it came from a page that is not CHIP', can: [] },
];
const FALLBACK = { id: 'unknown', what: "That didn't work.", why: 'CHIP hit a problem it has no plain word for yet; the details are in the server log', can: ['try-again', 'ask-agent'] };
const FILE = /((?:[\w.-]+\/)+[\w.-]+\.(?:ya?ml|json|md|mjs|jsx?))/;

/** An error whose words are CHIP's own and already plain (what is wrong, why, what to do): it reaches the page as
 *  it is. Without this the fallback below replaced them with "no plain word for yet". */
export const said = (text, more = {}) => Object.assign(new Error(text), { said: true }, more);

/* Why a run stopped, from what Claude Code, git or the gate answered: the reason in one line and what to do about it.
   The first match wins. */
// `model`: the model itself could not do the job, so another model can (27 Nov 2026)
const RUN_KINDS = [
  { model: true, test: /usage limit|hit (?:your|the)(?: [\w-]+)? limit|limit reached|rate.?limit|\b429\b|quota|credit balance/i, error: 'Claude’s usage limit is reached', todo: 'Run it now on another model, or again after the limit resets' },
  { model: true, test: /not signed in|invalid api key|\/login|authentication_error|\b401\b|oauth token/i, error: 'Claude Code is not signed in', todo: 'Run it on another model, or type claude /login in the terminal and run it again' },
  { model: true, test: /overloaded|\b529\b|API Error:? 5\d\d|internal server error|service unavailable/i, error: 'Claude’s service was busy', todo: 'Run it on another model, or wait a few minutes and run it again' },
  { model: true, test: /ENOTFOUND|ECONNRESET|ECONNREFUSED|ETIMEDOUT|network|fetch failed|connection error/i, error: 'Claude could not be reached from this Mac', todo: 'Run it on a model on this Mac, or check the internet connection and run it again' },
  { model: true, test: /longer than 20 minutes/i, error: 'The agent took longer than 20 minutes, so CHIP stopped it', todo: 'Run it again with a smaller brief, or on another model' },
  { model: true, test: /max.?turns/i, error: 'The agent used all its turns before it finished', todo: 'Run it again with a smaller brief, or on another model' },
  { model: true, test: /could not start/i, error: 'Claude Code could not start on this Mac', todo: 'Run it on another model, or check Claude Code is installed and run it again' },
  { hook: true, test: /NDA term/i, error: 'BELLA’s private-word scan found a term in the change', todo: 'Take the private word out of the brief, then run it again' },
  { hook: true, test: /NDA scan cannot run/i, error: 'BELLA’s private-word scan could not run: its list of terms is missing', todo: 'Put the terms file back, then run it again' },
];
/* The same for a run on a model on this Mac or on OpenRouter: none of these is about Claude. */
const OTHER_KINDS = [
  { model: true, test: /away from this Mac/, error: 'That model does not run on this Mac, so CHIP did not use it', todo: 'Run it on another model' },
  { model: true, test: /Ollama not reachable/, error: 'The model on this Mac did not answer: Ollama is not running', todo: 'Start Ollama, or run it on another model' },
  { model: true, test: /Ollama.*does not support tools/i, error: 'That model on this Mac cannot use tools, so it cannot change files', todo: 'Run it on another model' },
  { model: true, test: /Ollama/, error: 'The model on this Mac stopped with an error', todo: 'Run it on another model' },
  { model: true, test: /OpenRouter (401|403)/, error: 'OpenRouter refused the key', todo: 'Set the key up again in Connectors, or run it on a model on this Mac' },
  { model: true, test: /OpenRouter 402/, error: 'The OpenRouter key’s spending cap is used up', todo: 'Raise the cap at OpenRouter, or run it on a model on this Mac' },
  { model: true, test: /OpenRouter 404/, error: 'OpenRouter has no host for this model that keeps no data', todo: 'Run it on another model' },
  { model: true, test: /OpenRouter 429/, error: 'OpenRouter’s rate limit is reached', todo: 'Wait a few minutes, or run it on another model' },
  { model: true, test: /Not sent to OpenRouter/, error: 'CHIP stopped before sending something private to OpenRouter', todo: 'Run it on a model on this Mac' },
  { model: true, test: /OpenRouter/, error: 'OpenRouter did not answer', todo: 'Run it on another model' },
  { model: true, test: /longer than 20 minutes/i, error: 'The model took longer than 20 minutes, so CHIP stopped it', todo: 'Run it again with a smaller brief, or on another model' },
  { model: true, test: /turns without finishing/i, error: 'The model used all its turns before it finished', todo: 'Run it again with a smaller brief, or on another model' },
];
/** Can another model get round this failure? Read from a saved run's reason (older records carry no flag). */
export const modelSide = (error) => {
  const t = String(error ?? '');
  const all = [...RUN_KINDS, ...OTHER_KINDS].filter((k) => k.model);
  return /^The agent stopped and said|^Claude Code stopped before/.test(t) || all.some((k) => t.startsWith(k.error)) || (/^Claude/.test(t) && all.some((k) => k.test.test(t)));
};
const GATE_FIX = {
  'BELLA checkout': 'Put BELLA back on chip/parts-dev',
  Packages: 'Run npm ci in bella-parts',
  'Claude Code signed in': 'Type claude /login in the terminal',
  'Port 6006 free': 'Stop the Storybook on port 6006',
  'Gate port': 'Ask an agent to repair BELLA’s commit hook',
  'wait-on': 'Run npm ci in bella-parts',
};
const GATE_NAME = { 'BELLA checkout': 'BELLA is not on the right branch', Packages: 'BELLA’s packages are missing', 'Claude Code signed in': 'Claude Code is not signed in', 'Port 6006 free': 'port 6006 is in use', 'Gate port': 'the commit hook gives no port', 'wait-on': 'the gate cannot reach its port' };
// "resets 3pm (Europe/Madrid)", or the older "limit reached|<seconds>"
const reset = (t) => {
  const at = t.match(/\|(\d{10})\b/)?.[1];
  if (at) return `at ${new Date(at * 1000).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`;
  return t.match(/\bresets?(?: at| on)? ([^·∙|\n.]{1,40})/i)?.[1]?.trim() ?? null;
};
const sentence = (t) => String(t).replace(/^Claude stopped: /, '').replace(/\*\*|`/g, '').split('\n').find((l) => l.trim())?.trim().replace(/(?<=\.)\s.*$/, '').replace(/\.$/, '').slice(0, 160) ?? '';

/** A run that stopped -> { error, todo }: why in one line, and what to do. `raw` is what was answered, `step` the step it
 *  was on. `claude` marks words Claude Code wrote for a person; `gate` a refused commit; `checks` a gate not ready. */
export function runReason(raw, { step = null, claude = false, gate = null, checks = null, model = 'claude' } = {}) {
  const text = String(raw ?? '');
  if (checks?.length) {
    const names = checks.map((c) => GATE_NAME[c.name] ?? c.name);
    return { error: `The gate is not ready: ${names.join('; ')}`, todo: `${[...new Set(checks.map((c) => GATE_FIX[c.name]).filter(Boolean))].join('; ') || 'Ask an agent to check the gate'}, then run it again` };
  }
  // a refused commit carries the gate's whole output, whose test lines must not read as a Claude or network fault
  const kinds = model === 'claude' || gate ? RUN_KINDS : OTHER_KINDS;
  const kind = kinds.find((k) => (!gate || k.hook) && k.test.test(gate ? gate.out ?? '' : text));
  if (kind) {
    const when = /usage limit/.test(kind.error) ? reset(text) : null;
    return { error: when ? `${kind.error}; it resets ${when}` : kind.error, todo: kind.todo, otherModel: !!kind.model };
  }
  if (gate) {
    const n = Number(gate.log?.match(/Test Suites:\s*(\d+) failed/)?.[1] ?? 0);
    const why = gate.suites?.length ? `${gate.suites.join(', ')} no longer match their approved pictures` : n ? `${n} story ${n === 1 ? 'test' : 'tests'} failed` : 'one of its checks failed';
    return { error: `BELLA’s gate refused the commit: ${why}`, todo: 'Open the run to see what the gate said, then run it again' };
  }
  if (claude && sentence(text)) return { error: `The agent stopped and said: ${sentence(text)}`, todo: 'Run it again or on another model; if it stops the same way, change the brief', otherModel: true };
  const exit = text.match(/Claude Code exited (\d+)/)?.[1];
  if (exit) return { error: `Claude Code stopped before it answered (exit ${exit})`, todo: 'Run it on another model, or run it again; if it stops again, ask an agent to read the server log', otherModel: true };
  return { error: `CHIP stopped at “${step ?? 'getting started'}” on an error it does not recognise`, todo: 'Run it again; if it stops again, ask an agent to read the server log' };
}

/** Raw error (Error or text) -> { id, what, why, can: ['try-again' | 'ask-agent' | 'open-file'], file, text }. Logs the raw one. */
export function plainError(err, { log = true, where = '' } = {}) {
  const raw = String(err?.stack ?? err?.message ?? err ?? '');
  const msg = String(err?.message ?? err ?? '');
  if (log) console.error(`[CHIP error${where ? ` · ${where}` : ''}]`, raw.split('\n').slice(0, 6).join('\n'));
  if (err?.said) return { id: 'said', what: msg, why: null, can: [], file: null, text: msg };
  const kind = KINDS.find((k) => k.test.test(msg)) ?? FALLBACK;
  const file = msg.match(FILE)?.[1] ?? null;
  const can = kind.can.filter((c) => c !== 'open-file' || file);
  const text = `${kind.what} Why: ${kind.why}.`;
  return { id: kind.id, what: kind.what, why: kind.why, can, file, text };
}
