// Tools check (onboarding, 26 Nov): the five programs CHIP needs on a Mac, each asked for its version, read only. A
// missing one says what CHIP cannot do without it and how to get it, with the maker's own page. CHIP never installs
// anything itself: the person installs, then presses Check again.
import { execFile } from 'node:child_process';
import { CHIP_CLAUDE_BIN, OLLAMA_URL } from './config.mjs';

const ask = (cmd, args, timeout = 5000) =>
  new Promise((done) =>
    execFile(cmd, args, { timeout, maxBuffer: 1 << 20 }, (err, out, errOut) => done({ ok: !err, text: `${out ?? ''}${errOut ?? ''}`.trim(), missing: err?.code === 'ENOENT' })),
  );
const version = (t) => String(t).match(/\d+\.\d+(?:\.\d+)?/)?.[0] ?? null;

/** What each tool is for, and how to get it, in plain words. url: the maker's own download or setup page. */
export const TOOLS = [
  { id: 'node', name: 'Node.js', why: 'runs CHIP itself and its checks', get: 'Install the LTS version from the Node.js website, then start CHIP again.', url: 'https://nodejs.org/en/download' },
  { id: 'git', name: 'git', why: 'reads your projects’ branches and history', get: 'Install the Xcode command line tools (CHIP’s setup page shows how) or git from its website.', url: 'https://git-scm.com/downloads' },
  { id: 'gh', name: 'GitHub CLI', why: 'reads pull requests and their checks', get: 'Install the GitHub CLI, then sign in by typing gh auth login in a terminal.', url: 'https://cli.github.com' },
  { id: 'ollama', name: 'Ollama', why: 'runs the local model that answers first and costs nothing', get: 'Install Ollama and open it once, so it runs in the background.', url: 'https://ollama.com/download' },
  { id: 'claude', name: 'Claude Code', why: 'makes the changes when you approve a plan', get: 'Install Claude Code and sign in once in a terminal.', url: 'https://docs.anthropic.com/en/docs/claude-code/setup' },
];

/** Each tool: { id, name, state: 'ready' | 'missing' | 'signed-out' | 'not-running', version, says, why, get, url }.
 *  run: the command runner (a test passes its own). */
export async function toolsCheck({ run = ask, fetchUrl = fetch } = {}) {
  const [git, gh, ghAuth, ollama, claude] = await Promise.all([
    run('git', ['--version']),
    run('gh', ['--version']),
    run('gh', ['auth', 'status']),
    run('ollama', ['--version']),
    run(CHIP_CLAUDE_BIN, ['--version']),
  ]);
  const ollamaUp = await fetchUrl(`${OLLAMA_URL}/api/version`, { signal: AbortSignal.timeout(2000) }).then((r) => r.ok, () => false);
  const at = {
    node: { state: 'ready', version: process.versions.node },
    git: git.ok ? { state: 'ready', version: version(git.text) } : { state: 'missing' },
    gh: !gh.ok ? { state: 'missing' } : ghAuth.ok ? { state: 'ready', version: version(gh.text) } : { state: 'signed-out', version: version(gh.text) },
    // the app may run without the command on the path (Ollama's Mac app), so an answering server counts as ready
    ollama: ollamaUp ? { state: 'ready', version: version(ollama.text) } : ollama.ok ? { state: 'not-running', version: version(ollama.text) } : { state: 'missing' },
    claude: claude.ok ? { state: 'ready', version: version(claude.text) } : { state: 'missing' },
  };
  return TOOLS.map((t) => {
    const s = at[t.id];
    const says = { ready: `Ready${s.version ? ` · ${s.version}` : ''}`, missing: 'Not installed', 'signed-out': 'Installed, not signed in', 'not-running': 'Installed, not running' }[s.state];
    // the fix for the state it is in: signing in or opening it, not installing again
    const get = s.state === 'signed-out' ? 'Sign in by typing gh auth login in a terminal, then Check again.' : s.state === 'not-running' ? 'Open the Ollama app once, so it runs in the background, then Check again.' : t.get;
    return { id: t.id, name: t.name, state: s.state, version: s.version ?? null, says, why: t.why, get, url: t.url };
  });
}
