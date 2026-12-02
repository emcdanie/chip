// What may leave this Mac (26 and 27 Nov 2026: private and NDA work never goes to a third-party model). Everything sent
// to OpenRouter is read here first: the private-words list (whole words, any case), keys and tokens, and private paths.
// A hit refuses, and what is said back names the kind only, never the word. No list readable: refused too.
import { SECRETS, ndaTerms } from './github-actions.mjs';
import { privateTest } from './client-records.mjs';

// "On this Mac" means it: Ollama at a loopback address, and not one of its cloud models (they run on Ollama's servers)
export const LOOPBACK = /^http:\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d+)?(\/|$)/;
export const isCloud = (name) => /[:-]cloud$/i.test(String(name));

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// a home folder with a name in it, in any file or brief
const HOME = new RegExp(`${['', 'Users', '[A-Za-z][\\w.-]*'].join('\\/')}|${['', 'home', '[a-z][\\w.-]*', ''].join('\\/')}`);
// paths that name private places; asked of the brief only (BELLA's own documents may say "~/" about any folder)
const PRIVATE = /(^|[\s"'`(=:])~\/|docs\/reference\b|(^|[\s"'`(\/])\.env\b|\bdata\/(notion|index|playground|projects)\b|\.claude\//;

/** The first reason `text` may not be sent, or null. `brief`: the stricter reading, private paths included. */
export function blocked(text, { terms = ndaTerms(), brief = false } = {}) {
  if (!terms?.length) return 'the private-words list on this Mac could not be read, or is empty';
  const t = String(text ?? '');
  if (terms.some((w) => new RegExp(`(?<![A-Za-z0-9_])${esc(w)}(?![A-Za-z0-9_])`, 'i').test(t))) return 'it holds a word from your private-words list';
  const key = SECRETS.find(([, re]) => re.test(t));
  if (key) return `it holds what looks like ${key[0]}`;
  if (privateTest()(t)) return 'it holds a private client’s name or folder (if the name is an everyday word, remove that client and add it under a more exact one)';
  if (HOME.test(t) || (brief && PRIVATE.test(t))) return 'it names a private folder or file on this Mac';
  return null;
}
