// A run in plain words (26 Nov 2026: "I can start it but then the drawer is empty way too long"): what the agent is doing
// now, from the run's own events (the tool and the file), the gate's own log, and why a run changed nothing, from the
// agent's summary. Pure: the server writes run.now with these, the pages draw them, the tests hold them.

const base = (p) => String(p ?? '').replace(/\/+$/, '').split('/').pop();
// a path-looking word: has a folder or a file ending
const FILE = /(?:[\w.@-]+\/)+[\w.@-]*|[\w@-][\w.@-]*\.(?:tsx?|jsx?|mjs|cjs|css|json|ya?ml|md|html|sh)\b/g;
const filesIn = (t) => (String(t).match(FILE) ?? []).filter((f) => !/node_modules|^\.+\/?$/.test(f));
const quoted = (t) => String(t).match(/(["'])((?:\\.|(?!\1).){2,60})\1/)?.[2] ?? null;
// a search pattern read as words: regex marks out, alternatives as "or"
const words = (p) => String(p ?? '').replace(/\\[bswd]/g, ' ').replace(/\\?\|/g, ' or ').replace(/\.\?/g, ' ').replace(/[\\^$*+?()[\]{}]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40);

const SCRIPTS = {
  'contrast-pairs': 'Checking the contrast pairs',
  'contract-parity': 'Checking the contracts match the code',
  'agents-md-check': 'Checking BELLA’s rules file',
  'build-dsds': 'Rebuilding the machine-readable spec',
  'spec-build': 'Rebuilding a spec',
  'build-favicons': 'Rebuilding the icons',
};

/* one shell command in plain words; null when it says nothing (cd, echo) */
function commandWords(cmd) {
  const c = cmd.trim().replace(/^(\w+=\S+\s+)+/, '');
  const head = c.split(/\s+/)[0];
  const files = filesIn(c.slice(head.length));
  const last = files.length ? base(files.at(-1)) : null;
  if (!head || /^(cd|echo|printf|export|set|true|for|do|done|then|fi|if)$/.test(head)) return null;
  if (/^(cat|head|tail|less|sed|awk)$/.test(head)) return last ? `Reading ${last}` : 'Reading files';
  if (/^(grep|rg|ag)$/.test(head)) {
    const q = words(quoted(c));
    return q ? `Searching for “${q}”` : 'Searching the code';
  }
  if (/^(ls|find|tree)$/.test(head)) return last ? `Looking for files in ${last}` : 'Looking at the files';
  if (head === 'wc') return last ? `Measuring ${last}` : 'Measuring files';
  if (head === 'node') {
    const script = c.match(/scripts\/([\w-]+)\.m?js/)?.[1];
    if (script) return SCRIPTS[script] ?? `Running the ${script.replace(/^_+/, '').replace(/-/g, ' ')} script`;
    return 'Running a short script';
  }
  if (/^python3?$/.test(head)) return 'Running a short script';
  if (head === 'npm' || head === 'npx') {
    if (/\btsc\b|typecheck/.test(c)) return 'Checking the types';
    if (/\blint\b/.test(c)) return 'Checking the code style';
    if (/\bgate\b/.test(c)) return 'Running BELLA’s gate';
    if (/\bbuild\b/.test(c)) return 'Building the tokens and docs';
    if (/\btest\b/.test(c)) return 'Running the tests';
    return 'Running a command';
  }
  if (head === 'git') return /\bdiff\b/.test(c) ? 'Looking over its changes' : /\bstatus\b/.test(c) ? 'Checking which files changed' : 'Reading the history';
  return 'Running a command';
}

/** A run step as saved ("Read …", "Edited …", "Ran …", "Searched for …", "Used …"), in plain words. */
export function plainStep(step) {
  const s = String(step ?? '');
  let m = s.match(/^(Read|Edited|Wrote) (.+)$/);
  if (m) return `${{ Read: 'Reading', Edited: 'Editing', Wrote: 'Writing' }[m[1]]} ${base(m[2])}`;
  m = s.match(/^Searched for (.*)$/s);
  if (m) return words(m[1]) ? `Searching for “${words(m[1])}”` : 'Searching the code';
  m = s.match(/^Ran (.*)$/s);
  if (m) {
    // a saved command is cut at 80 characters: a half word at the end is not a file name
    if (m[1].length === 80) m[1] = m[1].replace(/\s\S*$/, ' ');
    // split at ; && | and new lines, never inside quotes (a search pattern holds "|"); a quote cut off at 80
    // characters runs to the end
    for (const part of m[1].match(/(?:"(?:\\.|[^"\\])*(?:"|$)|'[^']*(?:'|$)|\\.|[^;&|\n"'\\])+/g) ?? []) {
      const w = commandWords(part);
      if (w) return w;
    }
    return 'Running a command';
  }
  m = s.match(/^Used (.+)$/);
  if (m) return /todo|plan/i.test(m[1]) ? 'Planning its next step' : /task|agent/i.test(m[1]) ? 'Looking into it' : `Using ${m[1].replace(/^mcp__.*__/, '').replace(/_/g, ' ')}`;
  return s;
}

/** What BELLA's gate is doing now, from the end of its own log; null when the log says nothing yet. */
export function gateLine(log) {
  const lines = String(log ?? '').replace(/\x1b\[[0-9;]*m/g, '').split('\n');
  for (let i = lines.length - 1; i >= 0; i--) {
    const l = lines[i].trim();
    const story = l.match(/(?:PASS|FAIL)\s.*?([\w-]+)\.stories\.[tj]sx?/)?.[1];
    if (story) return `BELLA’s gate: checking ${story} in the browser`;
    if (/audit-quality-docs/.test(l) && !/^>/.test(l)) return 'BELLA’s gate: checking the docs pages';
    if (/test-storybook/.test(l) && !/^>/.test(l)) return 'BELLA’s gate: starting the browser checks';
    if (/storybook build|building storybook|vite v\d|modules transformed/i.test(l)) return 'BELLA’s gate: building Storybook';
    if (/agents[- ]md/i.test(l)) return 'BELLA’s gate: checking its rules file';
    if (/^contrast pairs:/i.test(l)) return 'BELLA’s gate: contrast pairs checked';
    if (/contract[- ]parity/i.test(l)) return 'BELLA’s gate: contracts checked';
    if (/tokens\/build|build-dsds|npm run build/.test(l)) return 'BELLA’s gate: rebuilding the tokens and docs';
  }
  return null;
}

/* ---------- the four steps of a run, live ---------- */
export const LIVE_STEPS = ['Make its own copy of BELLA', 'The agent makes the change', 'BELLA’s gate checks it', 'Your Accept'];
/** "42 s", "1 min 12 s". */
export function elapsed(ms) {
  const s = Math.max(0, Math.round(ms / 1000));
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')} s`;
}
/* a step's words: the ones the server read from the whole event, else from the saved step */
const wordsOf = (x) => x.words ?? plainStep(x.step);
/** The line saying what the run is doing right now, in plain words. */
export function nowLine(run) {
  if (run.status === 'gate') return run.now ?? 'BELLA’s hook scans for private words, then runs the full gate';
  if (run.status === 'running') {
    if (run.now) return run.now;
    const last = (run.steps ?? []).filter((x) => x.claude).at(-1);
    return last ? wordsOf(last) : 'Reading the brief';
  }
  const s = String(run.step ?? '');
  if (/signed in/i.test(s)) return 'Checking Claude Code is signed in';
  if (/^Making /.test(s)) return 'Making its own copy of BELLA';
  if (/gate is ready/i.test(s)) return 'Checking the gate is ready before the agent starts';
  return s || 'Starting';
}
/** A going run as the drawer draws it: the four steps with the current one marked, the live line, the time so far and
 *  the last things the agent did (newest first, a repeat counted once). */
export function liveRun(run, now = Date.now()) {
  const at = run.status === 'gate' ? 2 : run.status === 'running' ? 1 : 0;
  const did = [];
  for (const x of (run.steps ?? []).filter((x) => x.claude).reverse()) {
    const w = wordsOf(x);
    if (did.at(-1) !== w) did.push(w);
    if (did.length === 5) break;
  }
  return {
    at,
    done: at,
    total: LIVE_STEPS.length,
    left: LIVE_STEPS.length - at - 1,
    now: nowLine(run),
    since: elapsed(now - Date.parse(run.startedAt ?? new Date(now).toISOString())),
    actions: (run.steps ?? []).filter((x) => x.claude).length,
    did,
    steps: LIVE_STEPS.map((title, i) => ({ title, state: i < at ? 'done' : i === at ? 'current' : 'pending' })),
  };
}

/* ---------- a run that changed nothing ---------- */
const plain = (t) => String(t ?? '').replace(/\*\*|`/g, '');
// a sentence that only says nothing changed carries no reason
const ONLY_SAYS = /^(?:so )?(?:i (?:have )?(?:changed|made|wrote|edited) (?:no|nothing)(?: changes?| files?)?|no (?:files? (?:were |was )?changed|changes? (?:were |was )?(?:made|needed))|nothing (?:was |is )?(?:changed|to change|to commit))(?:,? so there is nothing to commit)?\s*(?:[.:;]|,? (?:so|because)\s)\s*/i;
/** Why nothing was needed, in one line, from the agent's own summary (its words, cut, never rewritten). */
export function whyNothing(summary) {
  let t = plain(summary).split(/\n\s*\n|\n(?=\s*[-*] )/)[0].replace(/\s+/g, ' ').trim();
  const take = () => {
    let was;
    do {
      was = t;
      t = t.replace(ONLY_SAYS, '').trim();
    } while (t !== was);
  };
  take();
  // the first paragraph only said it: the reason is in what follows
  if (!t) {
    t = plain(summary).split(/\n\s*\n/).slice(1).join(' ').replace(/^\s*[-*]\s+/, '').replace(/\s+/g, ' ').trim();
    take();
  }
  const first = t.split(/(?<=[.!?])\s+(?=[A-Z])/)[0]?.trim() ?? '';
  if (!first) return 'The agent found nothing in BELLA that needed changing.';
  return `${first[0].toUpperCase()}${first.slice(1).replace(/[:;,]$/, '')}${/[.!?]$/.test(first) ? '' : '.'}`;
}
/** The agent's notes in full, one entry per paragraph or bullet: { label?, words }. Never empty headings. */
export function fullNotes(summary) {
  const out = [];
  for (const raw of String(summary ?? '').split('\n')) {
    const line = raw.trim().replace(/^[-*]\s+|^\d+\.\s+/, '');
    if (!line || /^#{1,4}\s*$/.test(line)) continue;
    const bold = line.match(/^\*\*(.+?)\*\*:?\s*(.*)$/);
    const label = bold ? plain(bold[1]).replace(/[.:]$/, '') : null;
    const words = plain(bold ? bold[2] : line).replace(/^#{1,4}\s*/, '').trim();
    // a heading of its own ("**Not done**") goes with the lines under it; one with nothing under it is dropped below
    if (bold && !words) out.push({ heading: label });
    else out.push(label ? { label, words } : { words });
  }
  return out.filter((x, i) => !x.heading || (out[i + 1] && !out[i + 1].heading));
}
