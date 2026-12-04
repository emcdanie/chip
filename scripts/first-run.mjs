// npm run first-run: from a fresh clone to CHIP open in the browser, in one command (4 Dec 2026). Uses Node's own
// modules only, so it runs before npm install. Each step says what it does and is skipped when already done, so the
// command is safe to run again. It gets BELLA (the design system CHIP's screens are built from) from GitHub when no
// BELLA is found, beside this folder, at the branch named in .bella-ref. It never touches a folder it did not make.
import { execFileSync, spawn } from 'node:child_process';
import { copyFileSync, existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const BELLA_REPO = 'https://github.com/emcdanie/bella.git';
const say = (s) => console.log(`\n· ${s}`);
const stop = (s) => {
  console.error(`\nCHIP can't start yet: ${s}`);
  process.exit(1);
};
const run = (cmd, args, cwd) => execFileSync(cmd, args, { cwd, stdio: 'inherit' });

// 1. Node: Vite 8 needs 20.19 or newer
const [maj, min] = process.versions.node.split('.').map(Number);
if (maj < 20 || (maj === 20 && min < 19)) stop(`CHIP needs Node 20.19 or newer, and this is ${process.versions.node}. Get it from nodejs.org, then run this again.`);
try {
  execFileSync('git', ['--version'], { stdio: 'ignore' });
} catch {
  stop('git is not installed. Get it from git-scm.com, then run this again.');
}

// 2. CHIP's own packages
if (!existsSync(join(ROOT, 'node_modules'))) {
  say('Installing CHIP’s packages');
  run('npm', ['ci', '--no-audit', '--no-fund'], ROOT);
}

// 3. BELLA: the folder settings decide where it is (BELLA_DIR, Settings › Folders, else bella-parts or bella beside CHIP)
const { folderWhere } = await import('../server/lib/folders.mjs');
let bella = folderWhere('bella');
if (!existsSync(join(bella.path, 'tokens', 'bella.css'))) {
  if (bella.from !== 'usual') stop(`BELLA is set to ${bella.path}${bella.variable ? ` by ${bella.variable}` : ' in chip.config.local.json'}, and no BELLA is there.`);
  const ref = readFileSync(join(ROOT, '.bella-ref'), 'utf8').trim() || 'main';
  const into = join(dirname(ROOT), 'bella');
  if (existsSync(into)) stop(`a folder called bella sits beside CHIP but holds no BELLA (no tokens/bella.css). Move it, or set BELLA_DIR to your BELLA.`);
  say(`Getting BELLA, the design system CHIP is built from (${ref}), into ${into}`);
  run('git', ['clone', '--depth', '1', '--branch', ref, BELLA_REPO, into], dirname(ROOT));
  bella = folderWhere('bella');
}
if (!existsSync(join(bella.path, 'node_modules'))) {
  say('Installing BELLA’s packages (a few minutes the first time)');
  run('npm', ['ci', '--no-audit', '--no-fund', '--ignore-scripts'], bella.path);
}

// 4. Settings file: model names and optional keys, never committed
const envFile = join(ROOT, 'server', '.env');
if (!existsSync(envFile)) {
  say('Making server/.env from the example (model names; keys stay empty)');
  copyFileSync(join(ROOT, 'server', '.env.example'), envFile);
}

// 5. The app: built when there is none, or when its source changed since
const dist = join(ROOT, 'app', 'dist', 'index.html');
const newest = (dir) => {
  let t = 0;
  const walk = (d) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      if (e.isDirectory()) walk(join(d, e.name));
      else t = Math.max(t, statSync(join(d, e.name)).mtimeMs);
    }
  };
  walk(dir);
  return t;
};
if (!existsSync(dist) || statSync(dist).mtimeMs < newest(join(ROOT, 'app', 'src'))) {
  say('Building the app');
  run('npm', ['run', 'app:build', '--silent', '--', '--logLevel', 'warn'], ROOT);
}

// 6. Ollama answers Ask; the rest of CHIP opens without it
const ollama = (process.env.OLLAMA_URL || 'http://localhost:11434').replace(/\/$/, '');
const ok = await fetch(`${ollama}/api/tags`, { signal: AbortSignal.timeout(1500) }).then((r) => r.ok).catch(() => false);
if (!ok) say('Ollama is not running, so Ask has no local model. Everything else opens. To ask questions, install Ollama (ollama.com) and run this again.');

// 7. Start
const port = Number(process.env.PORT || 3100);
say(`Starting CHIP. Open http://localhost:${port} (stop it with Ctrl+C; next time, npm start)`);
const server = spawn(process.execPath, [join(ROOT, 'server', 'server.js')], { cwd: ROOT, stdio: 'inherit' });
server.on('exit', (code) => process.exit(code ?? 0));
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => server.kill(sig));
