// CHIP as a Mac app. It runs CHIP's own server from your checkout (with your Node),
// on its own ports, waits for it to answer, shows CHIP, and stops the server when the
// app quits or crashes. Nothing here holds a key or password: the server reads its own
// server/.env in the checkout, as it does when you start it by hand.
const { app, BrowserWindow, dialog, shell, session } = require('electron');
const { spawn, execFileSync } = require('node:child_process');
const { existsSync, mkdirSync, readFileSync, writeFileSync, createWriteStream } = require('node:fs');
const net = require('node:net');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');

const NEVER = new Set([3160, 3161, 6006]); // her live CHIP, its play port, and BELLA's gate
const FIRST_PORT = 3260;
const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');
let win = null;
let watchdog = null;
let port = 0;
let quitting = false;

function readSettings() {
  try { return JSON.parse(readFileSync(settingsFile(), 'utf8')); } catch { return {}; }
}

// The checkout: settings first, then ~/DEV/chip-whole; if neither has server/server.js, ask.
async function findRepo() {
  const ok = (d) => d && existsSync(path.join(d, 'server', 'server.js'));
  const s = readSettings();
  if (ok(s.repo)) return s.repo;
  const guess = path.join(os.homedir(), 'DEV', 'chip-whole');
  if (ok(guess)) return guess;
  const r = await dialog.showOpenDialog({
    title: 'Where is your CHIP folder?',
    message: 'Choose the CHIP folder (the one with server/server.js).',
    properties: ['openDirectory'],
  });
  if (r.canceled || !ok(r.filePaths[0])) return null;
  mkdirSync(app.getPath('userData'), { recursive: true });
  writeFileSync(settingsFile(), JSON.stringify({ ...s, repo: r.filePaths[0] }, null, 2));
  return r.filePaths[0];
}

// Apps opened from the Dock don't get your shell's PATH (nvm lives there), so ask your
// login shell once for its PATH and its node.
function shellEnv() {
  const sh = process.env.SHELL || '/bin/zsh';
  try {
    const out = execFileSync(sh, ['-ilc', 'printf "__CHIP__%s__CHIP__%s__CHIP__" "$PATH" "$(command -v node)"'], { encoding: 'utf8', timeout: 15000 });
    const [, PATH, node] = out.split('__CHIP__');
    if (node && existsSync(node)) return { PATH, node };
  } catch {}
  return null;
}

function free(p) {
  return new Promise((res) => {
    const s = net.createServer().once('error', () => res(false)).once('listening', () => s.close(() => res(true)));
    s.listen(p, '127.0.0.1');
  });
}

async function findPorts() {
  for (let p = FIRST_PORT; p < FIRST_PORT + 40; p += 2) {
    if (NEVER.has(p) || NEVER.has(p + 1)) continue;
    if ((await free(p)) && (await free(p + 1))) return p;
  }
  return 0;
}

// Runs under your node. It starts the server in its own process group and stops the
// whole group when the app goes away: on quit, and on a crash, because the app's end of
// the stdin pipe closes when the app dies.
const WATCHDOG = `
const { spawn } = require('node:child_process');
const c = spawn(process.execPath, [process.env.CHIP_SERVER], { cwd: process.env.CHIP_REPO, stdio: 'inherit', detached: true });
let done = false;
const stop = () => {
  if (done) return; done = true;
  try { process.kill(-c.pid, 'SIGTERM'); } catch {}
  setTimeout(() => { try { process.kill(-c.pid, 'SIGKILL'); } catch {} process.exit(0); }, 4000).unref();
};
c.on('exit', (code) => { done = true; process.exit(code ?? 1); });
process.stdin.on('end', stop); process.stdin.on('close', stop); process.stdin.resume();
process.on('SIGTERM', stop); process.on('SIGINT', stop); process.on('SIGHUP', stop);
`;

function health(p) {
  return new Promise((res) => {
    const r = http.get({ host: '127.0.0.1', port: p, path: '/health', timeout: 2000 }, (x) => { x.resume(); res(x.statusCode === 200); });
    r.on('error', () => res(false));
    r.on('timeout', () => { r.destroy(); res(false); });
  });
}

function lastLines(file, n = 25) {
  try { return readFileSync(file, 'utf8').trim().split('\n').slice(-n).join('\n'); } catch { return ''; }
}

function status(text) {
  if (win && !win.isDestroyed()) win.webContents.executeJavaScript(`document.getElementById('status').textContent=${JSON.stringify(text)}`).catch(() => {});
}

async function fail(title, detail, log) {
  const extra = log ? `\n\nLast lines of ${log}:\n${lastLines(log)}` : '';
  await dialog.showMessageBox({ type: 'error', title: 'CHIP', message: title, detail: detail + extra, buttons: ['Quit'] });
  quitting = true;
  stopServer().then(() => app.exit(1));
}

async function start() {
  win = new BrowserWindow({
    width: 1440, height: 900, minWidth: 320, minHeight: 480, show: false,
    title: 'CHIP', backgroundColor: '#f7f7f5',
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false },
  });
  win.once('ready-to-show', () => win.show());
  await win.loadFile(path.join(__dirname, 'loading.html'));

  status('Finding your CHIP folder…');
  const repo = await findRepo();
  if (!repo) return fail('CHIP needs its folder', 'Choose the folder that holds server/server.js (your CHIP checkout), then open CHIP again.');

  status('Finding Node on your Mac…');
  const env = shellEnv();
  if (!env) return fail('Node was not found', 'CHIP runs its server with Node. Install Node (nvm or nodejs.org) so that `node` works in Terminal, then open CHIP again.');

  status('Picking free ports…');
  port = await findPorts();
  if (!port) return fail('No free port', `Ports ${FIRST_PORT} to ${FIRST_PORT + 39} are all in use. Close another CHIP and try again.`);

  const data = app.getPath('userData');
  const tmp = path.join(data, 'tmp');
  const logs = path.join(data, 'logs');
  mkdirSync(tmp, { recursive: true });
  mkdirSync(logs, { recursive: true });
  const log = path.join(logs, 'server.log');
  const out = createWriteStream(log, { flags: 'w' });

  status(`Starting CHIP's server on ${port}…`);
  watchdog = spawn(env.node, ['-e', WATCHDOG], {
    stdio: ['pipe', 'pipe', 'pipe'],
    env: {
      ...process.env,
      PATH: env.PATH,
      PORT: String(port),
      CHIP_PLAY_PORT: String(port + 1),
      // BELLA comes from CHIP's folder settings (Settings › Folders, chip.config.local.json), never a path written here
      BELLA_PROPOSAL_BASE: 'chip/parts-dev',
      // its own temp folder, so its checks never flip the one your :3160 uses
      TMPDIR: tmp + path.sep,
      CHIP_REPO: repo,
      CHIP_SERVER: path.join(repo, 'server', 'server.js'),
    },
  });
  watchdog.stdout.pipe(out);
  watchdog.stderr.pipe(out);
  watchdog.on('exit', (code) => {
    watchdog = null;
    if (!quitting) fail('CHIP\'s server stopped', `The server ended (code ${code}). The full log is in ${log}.`, log);
  });

  const t0 = Date.now();
  while (!(await health(port))) {
    if (!watchdog) return;
    if (Date.now() - t0 > 90000) return fail('CHIP did not answer', `The server did not answer on ${port} within 90 seconds.`, log);
    await new Promise((r) => setTimeout(r, 300));
  }
  status('Opening CHIP…');
  const origin = `http://localhost:${port}`;
  // keep CHIP and its review pages (their own address, server/lib/origin.mjs) inside the app; anything else opens in
  // your browser. Compared as whole origins: a look-alike address that only starts the same is not CHIP.
  const ours = (url) => {
    try { return [origin, `http://review.localhost:${port}`].includes(new URL(url).origin); } catch { return false; }
  };
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (ours(url)) return { action: 'allow' };
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (!ours(url)) { e.preventDefault(); if (/^https?:/.test(url)) shell.openExternal(url); }
  });
  session.defaultSession.setPermissionRequestHandler((wc, perm, cb, details) => {
    cb(perm === 'media' && (details.requestingUrl || '').startsWith(origin));
  });
  await win.loadURL(origin + '/');
}

function stopServer() {
  return new Promise((res) => {
    const w = watchdog;
    if (!w) return res();
    w.once('exit', () => res());
    try { w.stdin.end(); } catch {}
    try { w.kill('SIGTERM'); } catch {}
    setTimeout(() => { try { w.kill('SIGKILL'); } catch {} res(); }, 6000).unref();
  });
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.whenReady().then(start);
  app.on('window-all-closed', () => app.quit());
  app.on('before-quit', (e) => {
    if (quitting || !watchdog) return;
    e.preventDefault();
    quitting = true;
    stopServer().then(() => app.quit());
  });
}
