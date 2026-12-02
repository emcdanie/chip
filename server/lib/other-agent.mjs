// A run on a model that is not Claude: one on this Mac (Ollama) or one on OpenRouter (ported from chip/chat-models,
// 21 Nov). CHIP runs the loop: the model asks for a tool, CHIP runs it in the run's own copy (limited-tools.mjs), until
// the model stops asking. For OpenRouter, everything is read by outbound.mjs before it leaves, every request asks for
// hosts that neither keep nor train on it, and no name or header says who sent it.
import { userInfo } from 'node:os';
import { CHIP_NUM_CTX, OLLAMA_URL } from './config.mjs';
import { TOOL_SPECS, runTool } from './limited-tools.mjs';
import { LOOPBACK, blocked, isCloud } from './outbound.mjs';
import { PRIVACY, baseUrl, keyOf } from './openrouter-settings.mjs';
import { said } from './plain-error.mjs';
import { mayLeave, privateTest } from './client-records.mjs';

const SYSTEM = `You are an agent working in a copy of a design-system project. Nobody will answer questions: decide, using AGENTS.md if there is one.
Work in small steps with the tools: list and read files first, then edit. Paths are relative to the project's top folder.
You cannot run builds or scripts, commit or push. The project's gate checks your change afterwards.
End with a short summary: one line per file changed and why, then anything you could not do.`;

const safeJson = (s) => {
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
};
async function* lines(body) {
  const dec = new TextDecoder();
  let buf = '';
  for await (const part of body) {
    buf += dec.decode(part, { stream: true });
    let nl;
    while ((nl = buf.indexOf('\n')) >= 0) {
      yield buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
    }
  }
  if (buf.trim()) yield buf.trim();
}

/* one model turn: { text, calls: [{ id, name, args }], usage: { prompt, output, cost } } */
export async function ollamaTurn({ model, history, signal, url = OLLAMA_URL }) {
  const messages = history.map((m) =>
    m.role === 'tool'
      ? { role: 'tool', content: m.content, tool_name: m.name }
      : m.calls?.length
        ? { role: 'assistant', content: m.content ?? '', tool_calls: m.calls.map((c) => ({ function: { name: c.name, arguments: c.args } })) }
        : { role: m.role, content: m.content },
  );
  let res;
  try {
    res = await fetch(`${url}/api/chat`, { method: 'POST', signal, redirect: 'error', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model, messages, tools: TOOL_SPECS, stream: true, think: false, options: { num_ctx: Math.max(CHIP_NUM_CTX, 16384), temperature: 0.2 } }) });
  } catch (e) {
    if (signal?.aborted) throw e;
    throw new Error('Ollama not reachable');
  }
  if (!res.ok) throw new Error(`Ollama ${res.status}: ${(await res.text()).slice(0, 200)}`);
  let text = '';
  const calls = [];
  const usage = { prompt: 0, output: 0, cost: null };
  for await (const line of lines(res.body)) {
    const m = safeJson(line);
    if (!m) continue;
    if (m.error) throw new Error(`Ollama: ${m.error}`);
    text += m.message?.content ?? '';
    for (const c of m.message?.tool_calls ?? []) calls.push({ id: `call_${history.length}_${calls.length + 1}`, name: c.function?.name, args: typeof c.function?.arguments === 'string' ? (safeJson(c.function.arguments) ?? {}) : (c.function?.arguments ?? {}) });
    if (m.done) Object.assign(usage, { prompt: m.prompt_eval_count ?? 0, output: m.eval_count ?? 0 });
  }
  return { text, calls, usage };
}

/** Throws unless this model really runs on this Mac: asked of Ollama too, as a cloud model can be copied to any name. */
export async function onThisMac({ model, signal, url = OLLAMA_URL }) {
  const away = () => said('Ollama would run that model away from this Mac, so CHIP did not use it. Pick another model.');
  if (!LOOPBACK.test(url) || isCloud(model)) throw away();
  let res;
  try {
    res = await fetch(`${url}/api/show`, { method: 'POST', signal, redirect: 'error', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model }) });
  } catch (e) {
    if (signal?.aborted) throw e;
    throw new Error('Ollama not reachable');
  }
  if (!res.ok) throw new Error(`Ollama ${res.status}`);
  const d = await res.json().catch(() => null);
  if (!d || d.remote_host || d.remote_model) throw away();
}

// the name this Mac's user signs in with never goes out with a request
const unnamed = (t, who = userInfo().username) => (t && who ? String(t).replace(new RegExp(`\\b${who.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'gi'), 'a maintainer') : t);
export async function openrouterTurn({ model, history, signal, url = baseUrl(), key = keyOf(), terms }) {
  if (!key) throw said('OpenRouter has no key. Set it up in Connectors.');
  const messages = history.map((m) =>
    m.role === 'tool'
      ? { role: 'tool', tool_call_id: m.callId, content: m.content }
      : m.calls?.length
        ? { role: 'assistant', content: m.content || null, tool_calls: m.calls.map((c) => ({ id: c.id, type: 'function', function: { name: c.name, arguments: JSON.stringify(c.args) } })) }
        : { role: m.role, content: m.content },
  ).map((m) => (typeof m.content === 'string' ? { ...m, content: unnamed(m.content) } : m));
  // the last guard: the whole of what would be sent, read once more
  const why = blocked(messages.map((m) => `${m.content ?? ''}\n${(m.tool_calls ?? []).map((c) => c.function.arguments).join('\n')}`).join('\n'), terms === undefined ? {} : { terms });
  if (why) throw new Error(`Not sent to OpenRouter: ${why}`);
  let res;
  try {
    res = await fetch(`${url}/chat/completions`, { method: 'POST', signal, redirect: 'error', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' }, body: JSON.stringify({ model, messages, tools: TOOL_SPECS, stream: true, temperature: 0.2, provider: PRIVACY }) });
  } catch (e) {
    if (signal?.aborted) throw e;
    throw new Error('OpenRouter not reachable');
  }
  // the status only: an error body could repeat what was sent
  if (!res.ok) throw new Error(`OpenRouter ${res.status}`);
  let text = '';
  const parts = []; // by index: { id, name, args (text, in pieces) }
  const usage = { prompt: 0, output: 0, cost: null };
  for await (const line of lines(res.body)) {
    if (!line.startsWith('data:')) continue; // ":" lines keep the connection alive
    const chunk = safeJson(line.slice(5).trim());
    if (!chunk) continue;
    if (chunk.error) throw new Error(`OpenRouter ${chunk.error.code ?? 'error'}`);
    const d = chunk.choices?.[0]?.delta ?? {};
    text += d.content ?? '';
    for (const t of d.tool_calls ?? []) {
      const p = (parts[t.index ?? 0] ??= { id: '', name: '', args: '' });
      if (t.id) p.id = t.id;
      if (t.function?.name) p.name += t.function.name;
      if (t.function?.arguments) p.args += t.function.arguments;
    }
    if (chunk.usage) Object.assign(usage, { prompt: chunk.usage.prompt_tokens ?? 0, output: chunk.usage.completion_tokens ?? 0, cost: Number.isFinite(chunk.usage.cost) ? chunk.usage.cost : null });
  }
  const calls = parts.filter(Boolean).map((p, i) => ({ id: p.id || `call_${i + 1}`, name: p.name, args: safeJson(p.args) ?? {} }));
  return { text, calls, usage };
}

/** Runs `prompt` on 'local:<name>' or 'openrouter:<name>' in cwd -> { summary, cost, usage }. onTool({ name, args }) as
 *  each tool call starts. Throws when it stops without finishing. */
export async function runOther({ model: id, prompt, cwd, signal, onTool, maxTurns = 30, turnOpts = {} }) {
  const [host, ...rest] = String(id).split(':');
  const model = rest.join(':');
  const turn = host === 'local' ? ollamaTurn : host === 'openrouter' ? openrouterTurn : null;
  if (!turn || !model) throw said(`CHIP has no model called ${id}.`);
  const away = host === 'openrouter';
  mayLeave(prompt);
  const history = [{ role: 'system', content: SYSTEM }, { role: 'user', content: prompt }];
  const usage = { prompt: 0, output: 0 };
  let cost = away ? null : 0;
  if (!away) await onThisMac({ model, signal, url: turnOpts.url });
  for (let i = 0; i < maxTurns; i++) {
    const r = await turn({ model, history, signal, ...turnOpts });
    usage.prompt += r.usage.prompt;
    usage.output += r.usage.output;
    if (away && r.usage.cost != null) cost = (cost ?? 0) + r.usage.cost;
    history.push({ role: 'assistant', content: r.text, calls: r.calls });
    if (!r.calls.length) return { summary: r.text.trim(), cost, usage };
    for (const c of r.calls) {
      if (signal?.aborted) throw new Error('Stopped');
      // a call or a file naming a private client reaches no model and no record of the run
      const priv = privateTest();
      const asked = priv(JSON.stringify(c.args));
      onTool?.(asked ? { ...c, args: {} } : c);
      let out = (await runTool(cwd, c.name, c.args)).text;
      if (asked || priv(out)) {
        out = 'CHIP held that back: it names a private client.';
        c.args = {};
      }
      // a file that may not leave this Mac is held back, and the model is told only that
      if (away && blocked(`${out}\n${JSON.stringify(c.args)}`, turnOpts.terms === undefined ? {} : { terms: turnOpts.terms })) {
        out = 'CHIP held that back: it may not leave this Mac.';
        c.args = {};
      }
      history.push({ role: 'tool', callId: c.id, name: c.name, content: out });
    }
  }
  throw new Error(`Stopped after ${maxTurns} turns without finishing`);
}
