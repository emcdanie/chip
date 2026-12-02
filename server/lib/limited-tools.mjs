// The only tools a model other than Claude gets during a run (ported from chip/chat-models, narrowed 27 Nov: a new
// model starts with limited tools and earns more). It may list, search and read files in the run's own copy, edit or
// make styles, specs and docs, and read git status and diff. No commands of its own, no web, no push, no Figma. It may
// not write anything the gate or this Mac would run. No component or story code: BELLA's gate builds and opens every
// story in a browser with the network on, and its build would copy any file on this Mac into that page.
import { execFile } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';

const CAP = 20_000; // characters back to the model per tool call
const cap = (s) => (s.length > CAP ? `${s.slice(0, CAP)}\n… (cut at ${CAP} characters)` : s);
// any case: this Mac's disk treats .ENV and .env as one file
const BLOCKED = /(^|\/)(\.git|node_modules)(\/|$)|(^|\/)\.env(\.|$)/i;
// where writing is allowed, which kinds of file (data only, never code), and what stays closed even there. Names are
// plain ASCII, so no look-alike letter can name a closed file. tokens/figma steers which files the token build reads.
const WRITABLE = /^(src\/[\w$./-]*\.(css|json|md)|(specs|docs|contracts|tokens)\/[\w$./-]*\.(json|ya?ml|md))$/;
const NEVER = /(^|\/)\.|(^|\/)(package(-lock)?\.json|[tj]sconfig[^/]*\.json|_config\.ya?ml|AGENTS\.md|CLAUDE\.md)$|(^|\/)__mocks__\/|^tokens\/figma\/|\.config\./i;
export const mayWrite = (rel) => WRITABLE.test(rel) && !NEVER.test(rel);
// a stylesheet that loads something: the build would copy a file from this Mac in, or the page would call out
const CSS_LOADS = /url\s*\(|@import|@plugin|:import\b|\bfrom\s*["']|image-set\s*\(|\bsrc\s*\(|\\/i;

export const COMMANDS = {
  'git status': ['git', ['status', '--short']],
  'git diff': ['git', ['diff', '--no-ext-diff', '--no-textconv']],
};

export const TOOL_SPECS = [
  { name: 'list_files', description: 'List files under a folder of the project (default: the top).', parameters: { type: 'object', properties: { path: { type: 'string' } } } },
  { name: 'read_file', description: 'Read one text file of the project.', parameters: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] } },
  { name: 'search', description: 'Find lines matching a regular expression in the project’s tracked files.', parameters: { type: 'object', properties: { pattern: { type: 'string' }, path: { type: 'string' } }, required: ['pattern'] } },
  { name: 'edit_file', description: 'Replace one exact, unique piece of text in a file that is a style (src, .css), spec or doc (.json, .yaml, .md). Not code.', parameters: { type: 'object', properties: { path: { type: 'string' }, old: { type: 'string' }, new: { type: 'string' } }, required: ['path', 'old', 'new'] } },
  { name: 'write_file', description: 'Create a file, or replace all of it: a style (src, .css), spec or doc (.json, .yaml, .md). Not code.', parameters: { type: 'object', properties: { path: { type: 'string' }, content: { type: 'string' } }, required: ['path', 'content'] } },
  { name: 'run', description: `Run one of these read-only commands: ${Object.keys(COMMANDS).join(', ')}.`, parameters: { type: 'object', properties: { command: { type: 'string', enum: Object.keys(COMMANDS) } }, required: ['command'] } },
].map((f) => ({ type: 'function', function: f }));

/** A path the model gave, made safe: inside root, real (no symlink out), not blocked. Throws otherwise. */
export function inside(root, p = '.') {
  const base = realpathSync(root);
  const want = resolve(base, String(p));
  const rel = relative(base, want);
  if (rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel)) throw new Error(`${p} is outside the project`);
  if (rel && BLOCKED.test(rel)) throw new Error(`${p} is not allowed`);
  // the nearest part that exists must resolve inside too (a linked folder can't lead out); a link itself is refused
  let probe = want;
  while (!existsSync(probe)) {
    if (lstatSync(probe, { throwIfNoEntry: false })?.isSymbolicLink()) throw new Error(`${p} is a link, which is not allowed`);
    probe = dirname(probe);
  }
  const real = realpathSync(probe);
  if (real !== base && !real.startsWith(base + sep)) throw new Error(`${p} leads outside the project`);
  const realRel = relative(base, real);
  if (realRel && BLOCKED.test(realRel)) throw new Error(`${p} is not allowed`);
  return { abs: want, rel: rel || '.', linked: real !== probe };
}

const sh = (cmd, args, cwd) =>
  new Promise((done) => {
    execFile(cmd, args, { cwd, timeout: 60_000, maxBuffer: 4 * 1024 * 1024, env: { ...process.env, NO_COLOR: '1' } }, (err, out, errOut) => done({ ok: !err, text: `${out}${errOut}` }));
  });

function list(root, abs) {
  const out = [];
  const walk = (d) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      if (out.length >= 300) return;
      const rel = relative(root, join(d, e.name));
      if (BLOCKED.test(rel) || e.isSymbolicLink()) continue;
      if (e.isDirectory()) walk(join(d, e.name));
      else out.push(rel);
    }
  };
  walk(abs);
  return out.length >= 300 ? [...out, '… (first 300 files)'] : out;
}

const writeAt = (root, p) => {
  const at = inside(root, p);
  if (at.linked || !mayWrite(at.rel)) throw new Error(`${p} may not be changed by this model: only styles, specs and docs, never component or story code, scripts, packages, settings or tests`);
  return at.abs;
};
const save = (abs, text) => {
  if (/\.css$/i.test(abs) && CSS_LOADS.test(text)) throw new Error('This model may not change a stylesheet that loads another file or address (url, @import, from, image-set) or uses a backslash.');
  writeFileSync(abs, text);
};

/** Runs one tool call in root. Returns { ok, text } (text goes back to the model), never throws. */
export async function runTool(root, name, args = {}) {
  try {
    if (name === 'list_files') return { ok: true, text: list(realpathSync(root), inside(root, args.path).abs).join('\n') || '(empty)' };
    if (name === 'read_file') {
      const { abs } = inside(root, args.path);
      if (statSync(abs).size > 2_000_000) return { ok: false, text: 'That file is too big to read here.' };
      return { ok: true, text: cap(readFileSync(abs, 'utf8')) };
    }
    if (name === 'search') {
      const { rel } = inside(root, args.path);
      const r = await sh('git', ['grep', '-n', '-I', '-E', '-e', String(args.pattern ?? ''), '--', rel], root);
      return { ok: true, text: cap(r.text.trim() || 'No matches.') };
    }
    if (name === 'edit_file') {
      const abs = writeAt(root, args.path);
      const before = readFileSync(abs, 'utf8');
      const n = before.split(String(args.old)).length - 1;
      if (!args.old || n !== 1) return { ok: false, text: n ? `That text appears ${n} times; give more of it so it is unique.` : 'That text is not in the file.' };
      save(abs, before.replace(String(args.old), () => String(args.new ?? '')));
      return { ok: true, text: 'Edited.' };
    }
    if (name === 'write_file') {
      const abs = writeAt(root, args.path);
      mkdirSync(dirname(abs), { recursive: true });
      save(abs, String(args.content ?? ''));
      return { ok: true, text: 'Written.' };
    }
    if (name === 'run') {
      const c = Object.hasOwn(COMMANDS, args.command) ? COMMANDS[args.command] : null;
      if (!c) return { ok: false, text: `Only these commands: ${Object.keys(COMMANDS).join(', ')}.` };
      const r = await sh(c[0], c[1], root);
      return { ok: r.ok, text: cap(r.text.trim() || (r.ok ? 'Done.' : 'Failed.')) };
    }
    return { ok: false, text: `There is no tool called ${String(name).slice(0, 40)}.` };
  } catch (e) {
    return { ok: false, text: e.code === 'ENOENT' ? `${args.path} does not exist.` : e.message };
  }
}
