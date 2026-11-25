// The checks the on-system guard gained on 25 Nov (rails F2): what the old counts could not see.
// Pure functions over one file's text and data/rules.json, shared by the guard and the edit hook.
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
export const loadRules = (root = ROOT) => {
  const p = join(root, 'data/rules.json');
  if (!existsSync(p)) throw new Error('on-system: data/rules.json is missing. Run node scripts/rules-build.mjs.');
  const r = JSON.parse(readFileSync(p, 'utf8'));
  r._parts = new Set(r.bella.components);
  r._tokens = new Set(r.bella.tokens);
  r._families = new Set(r.chip.classFamilies);
  return r;
};

const blank = (m) => m.replace(/[^\n]/g, ' ');
export const noComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, blank).replace(/(^|\s)\/\/[^\n]*/g, blank);

// the end of a JSX opening tag, stepping over {…} and quoted attributes
export function tagEnd(s, from) {
  let depth = 0;
  let q = null;
  for (let i = from; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === q) q = null; }
    else if (c === '"' || c === "'" || c === '`') q = c;
    else if (c === '{') depth++;
    else if (c === '}') depth--;
    else if (c === '>' && depth === 0) return i;
  }
  return s.length;
}

const familyOf = (c) => c.replace(/(__|--).*$/, '');
// class words a className attribute holds: string literals only, template pieces between ${} included
function classWords(attr) {
  const words = [];
  for (const m of attr.matchAll(/(["'`])((?:\\.|(?!\1)[^\\])*)\1/g)) {
    if (m[1] === '`' ) m[2].replace(/\$\{[^}]*\}/g, ' ').split(/\s+/).forEach((w) => w && words.push(w));
    else m[2].split(/\s+/).forEach((w) => w && words.push(w));
  }
  return words.filter((w) => /^[A-Za-z_][\w-]*$/.test(w));
}

/** The new constructs the guard counts, as [category, index]. `rules` from loadRules(). */
export function scanRails(raw, rules, { css = false } = {}) {
  const s = noComments(raw);
  const hits = [];
  // a token the BELLA stylesheet does not define (a ghost, or a local custom property): var(--x) in CSS or JS
  for (const m of s.matchAll(/var\(\s*(--[\w-]+)/g)) if (!rules._tokens.has(m[1])) hits.push(['unknown token', m.index]);
  if (css) {
    for (const m of s.matchAll(/\.([A-Za-z_][\w-]*)/g)) {
      if (/^\d/.test(m[1]) || /[\w)]$/.test(s[m.index - 1] ?? ' ')) continue; // .5s, file.ext
      if (!rules._families.has(familyOf(m[1]))) hits.push(['invented class family', m.index]);
    }
    return hits;
  }
  // BELLA parts as imported here: `import Foo from '@bella/components/Foo/Foo'`
  const imported = new Map();
  for (const m of s.matchAll(/import\s+([\w$]+)\s+from\s+['"]@bella\/components\/(\w+)\//g)) imported.set(m[1], m[2]);
  for (const m of s.matchAll(/<([A-Z][\w$]*)(?=[\s/>])/g)) {
    if (!imported.has(m[1])) continue;
    const tag = s.slice(m.index, tagEnd(s, m.index));
    if (/\sclassName=/.test(tag)) hits.push(['className on a BELLA part', m.index]);
    if (/\sstyle=/.test(tag)) hits.push(['style on a BELLA part', m.index]);
  }
  for (const m of s.matchAll(/\bstyle=\{(?!\{)/g)) hits.push(['style from a variable', m.index]);
  for (const m of s.matchAll(/\bclassName=(?:"([^"]*)"|\{([^{}]*(?:\{[^{}]*\}[^{}]*)*)\})/g)) {
    const bad = classWords(m[1] != null ? `"${m[1]}"` : m[2]).filter((w) => !rules._families.has(familyOf(w)));
    for (const _ of bad) hits.push(['invented class family', m.index]);
  }
  for (const part of rules.retired.parts) {
    for (const m of s.matchAll(new RegExp(`\\b${part}\\b`, 'g'))) hits.push(['retired part', m.index]);
  }
  // a kit import of a name BELLA has as a part (the guard's own KIT map covers its seven)
  for (const m of s.matchAll(/import\s*(?:[\w$]+\s*,\s*)?\{([^}]*)\}\s*from\s*['"][^'"]*\/kit(?:\/index(?:\.jsx)?)?['"]/g))
    for (const p of m[1].split(',')) {
      const name = p.trim().split(/\s+as\s+/)[0];
      if (name && rules._parts.has(name) && !rules.retired.kitDuplicates.includes(name)) hits.push([`kit ${name}`, m.index]);
    }
  return hits;
}

export const RAILS_KINDS = new Set(['unknown token', 'invented class family', 'className on a BELLA part', 'style on a BELLA part', 'style from a variable', 'retired part']);

// What to do for each new category: stop, name the gap, BELLA first.
export const GAP = 'If BELLA has no part or token for this: stop, name the gap, add it to BELLA first (Figma, then code). Never invent a class, restyle a part from outside or write a local copy.';
export const FIX_RAILS = {
  'unknown token': 'Use a token BELLA defines (data/rules.json bella.tokens). A local or made-up custom property is a gap: BELLA first.',
  'invented class family': 'Compose BELLA parts and the template\'s own classes; no new class family. A layout BELLA lacks is a gap: BELLA first.',
  'className on a BELLA part': 'Never restyle a BELLA part from outside. Use its props, or name the gap.',
  'style on a BELLA part': 'Never restyle a BELLA part from outside. Use its props, or name the gap.',
  'style from a variable': 'A style value from a variable hides what is drawn. Use a part prop, or BELLA token classes.',
  'retired part': 'This part is retired (data/rules.json retired.parts). Use its replacement.',
};
export const fixRails = (c) => FIX_RAILS[c] ?? (c.startsWith('kit ') ? `BELLA has ${c.slice(4)}: import @bella/components/${c.slice(4)}/${c.slice(4)} instead.` : null);

// The files the app loads, from main.jsx through relative imports (absolute paths); the rest of app/src is
// retired code nothing draws.
export function liveFiles(root = ROOT) {
  const src = join(root, 'app/src');
  const live = new Set();
  const walk = (f) => {
    if (live.has(f) || !existsSync(f)) return;
    live.add(f);
    for (const m of readFileSync(f, 'utf8').matchAll(/(?:import|from)\s*\(?\s*['"](\.{1,2}\/[^'"]+)['"]/g)) {
      const p = join(dirname(f), m[1]);
      const hit = [p, `${p}.jsx`, `${p}.js`, join(p, 'index.jsx'), join(p, 'index.js')].find((c) => existsSync(c) && statSync(c).isFile());
      if (hit) walk(hit);
    }
  };
  walk(join(src, 'main.jsx'));
  return live;
}

// The held debt split by whether the app loads the file, with the countdown since the first split (baseline.start).
export function debtSummary(root, baseline) {
  const live = liveFiles(root);
  let liveN = 0, deadN = 0, deadFiles = 0;
  const liveRows = [];
  for (const [f, cats] of Object.entries(baseline.files ?? {})) {
    const n = Object.values(cats).reduce((a, b) => a + b, 0);
    if (live.has(join(root, f))) { liveN += n; liveRows.push([f, n]); } else { deadN += n; deadFiles++; }
  }
  const start = baseline.start;
  const down = start ? start.live - liveN : 0;
  liveRows.sort((a, b) => b[1] - a[1]);
  return [
    `live debt (files the app loads): ${liveN}${start ? `, from ${start.live} on ${start.date}: ${down >= 0 ? `${down} paid down` : `${-down} UP`}` : ''}; target 0, it can only fall`,
    `held in files the app never loads: ${deadN} in ${deadFiles} files (deleting them clears it, after her yes)`,
    `most live debt: ${liveRows.slice(0, 4).map(([f, n]) => `${f.replace('app/src/', '')} ${n}`).join(', ')}`,
  ].join('\n');
}
