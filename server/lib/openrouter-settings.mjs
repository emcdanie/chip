// OpenRouter's setting on this Mac (27 Nov 2026): the key a maintainer types into CHIP's Set up drawer, kept in
// server/openrouter.local.json (gitignored, readable by this user only, outside every folder the server serves). It is
// never put in the environment (so no process CHIP starts inherits it), never sent back to the page, logged or put in
// an error. It counts as set up only once Test it has found a spending cap on the key.
import { chmodSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Router } from 'express';
import { ROOT } from './config.mjs';

export const SETTINGS = process.env.CHIP_OPENROUTER_FILE || join(ROOT, 'server', 'openrouter.local.json');
const OFFICIAL = 'https://openrouter.ai/api/v1';
/** The key goes to OpenRouter or to a stand-in on this Mac (tests), nowhere else. */
export function baseUrl(want = process.env.CHIP_OPENROUTER_URL) {
  return want && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/.test(want) ? want.replace(/\/$/, '') : OFFICIAL;
}
// the recommended three (read 21 Nov 2026); CHIP_OPENROUTER_MODELS replaces them
export const OPENROUTER_MODELS = (process.env.CHIP_OPENROUTER_MODELS || 'deepseek/deepseek-v4-flash,openai/gpt-oss-120b,qwen/qwen3-235b-a22b-2507').split(',').map((m) => m.trim()).filter(Boolean);
// every request: only hosts that keep no prompt or answer, and none that trains on it. There is no switch to turn it off.
export const PRIVACY = Object.freeze({ zdr: true, data_collection: 'deny' });

const read = (file) => {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return {};
  }
};
const write = (file, v) => {
  writeFileSync(file, JSON.stringify(v), { mode: 0o600 });
  chmodSync(file, 0o600);
};
export const keyOf = (file = SETTINGS) => read(file).key ?? null;
/** What a page may know: never the key. */
export function state(file = SETTINGS) {
  const s = read(file);
  const cap = Number.isFinite(s.test?.cap) ? s.test.cap : null;
  return { key: Boolean(s.key), savedAt: s.savedAt ?? null, testedAt: s.test?.at ?? null, cap, left: s.test?.left ?? null, ready: Boolean(s.key) && cap !== null && !(s.test.left !== null && s.test.left <= 0) };
}
export function saveKey(text, { file = SETTINGS, now = new Date() } = {}) {
  const key = String(text ?? '').trim();
  if (!/^sk-or-[A-Za-z0-9_-]{16,200}$/.test(key)) throw new Error('That does not look like an OpenRouter key. It starts with sk-or- and has no spaces.');
  write(file, { key, savedAt: now.toISOString() });
  return state(file);
}
export const removeKey = (file = SETTINGS) => (existsSync(file) && rmSync(file), state(file));

/** Asks OpenRouter about the key itself (no model is called, nothing is spent) -> { ok, says, ...state }. */
export async function testKey({ file = SETTINGS, base = baseUrl(), now = new Date() } = {}) {
  const s = read(file);
  const no = (says) => ({ ok: false, says, ...state(file) });
  if (!s.key) return no('No key is saved yet. Paste it in step 3, then test.');
  let r;
  try {
    r = await fetch(`${base}/key`, { headers: { authorization: `Bearer ${s.key}` }, signal: AbortSignal.timeout(8000), redirect: 'error' });
  } catch {
    return no('OpenRouter did not answer. Check the internet connection, then test again.');
  }
  if (r.status === 401 || r.status === 403) return write(file, { ...s, test: null }), no('OpenRouter refused the key. Paste a new one.');
  if (!r.ok) return no(`OpenRouter answered ${r.status}. Wait a moment, then test again.`);
  const d = (await r.json().catch(() => null))?.data;
  if (!d) return no('OpenRouter’s answer could not be read. Test again.');
  const cap = typeof d.limit === 'number' ? d.limit : null;
  const left = typeof d.limit_remaining === 'number' ? d.limit_remaining : null;
  write(file, { ...s, test: { at: now.toISOString(), cap, left } });
  if (cap === null) return no('This key has no spending cap, so CHIP will not use it. Set a credit limit on the key at OpenRouter, then test again.');
  if (left !== null && left <= 0) return no(`The key’s cap of $${cap} is used up. Raise it at OpenRouter, then test again.`);
  return { ok: true, says: `The key works. Cap $${cap}${left === null ? '' : `, $${+left.toFixed(2)} left`}.`, ...state(file) };
}

/** Asked before every run: the cap may have been taken off the key, or used up, since the last Test it. */
export async function capProblem(opts) {
  const t = await testKey(opts);
  return t.ok ? null : `OpenRouter was not used. ${t.says}`;
}

/** A request body that is not JSON may hold the key: neither echoed back nor logged. */
export function quietBadBody(err, _req, res, next) {
  if (err?.type !== 'entity.parse.failed') return next(err);
  res.status(400).json({ error: 'CHIP could not read that request.' });
}

/** GET /openrouter, POST /openrouter/key, /test, /remove. Every changing route refuses other websites. */
export function openrouterRoutes({ origins, file = SETTINGS, base } = {}) {
  const r = Router();
  const ours = (req, res) => {
    if (origins.has(req.get('origin'))) return true;
    res.status(403).json({ error: 'origin not allowed' });
    return false;
  };
  r.get('/openrouter', (_req, res) => res.json(state(file)));
  r.post('/openrouter/key', (req, res) => {
    if (!ours(req, res)) return;
    try {
      res.json(saveKey(req.body?.key, { file }));
    } catch (e) {
      // only CHIP's own words go back; a write failure never echoes what was typed
      res.status(400).json({ error: /OpenRouter key/.test(e.message) ? e.message : 'CHIP could not save the key on this Mac.' });
    }
  });
  r.post('/openrouter/test', async (req, res) => {
    if (!ours(req, res)) return;
    res.json(await testKey({ file, base: base ?? baseUrl() }));
  });
  r.post('/openrouter/remove', (req, res) => {
    if (!ours(req, res)) return;
    res.json(removeKey(file));
  });
  return r;
}
