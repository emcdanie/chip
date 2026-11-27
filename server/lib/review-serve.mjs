// CHIP serves its own review pictures and takes her answers (27 Nov 2026: pictures failed to load three times, because
// they came from a second server a chat had to start). GET /screens/... reads the review folders, GET /audit/... the
// audit pictures two review pages show, and POST /answers appends to screens/progress/answers.json, as
// screens/progress/server.py on :3123 does. Nothing else on disk is reachable from these routes.
import express from 'express';
import { copyFileSync, mkdirSync, readFileSync, realpathSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, sep } from 'node:path';
import { PROGRESS_DIR } from './lanes.mjs';

/** The most one message of answers may weigh, in bytes. */
export const ANSWERS_LIMIT = 100_000;
const MARKUP = '<script src="/screens/progress/markup.js"></script>';

/* A review page now shares CHIP's address, so it gets only what a review page needs: its own files and POST /answers.
   It cannot call CHIP's other routes with fetch, load a script from another site, or send a form. */
const policy = (origins) => {
  const own = (path) => [...origins].map((o) => `${o}${path}`).join(' ');
  return [
    "default-src 'self' data: blob:",
    "script-src 'self' 'unsafe-inline'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' data: https://fonts.gstatic.com",
    `img-src data: blob: ${own('')}`,
    `media-src data: blob: ${own('')}`,
    `connect-src data: blob: ${own('/screens/')} ${own('/audit/')} ${own('/answers')}`,
    `frame-src data: blob: ${own('/screens/')}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'none'",
    `frame-ancestors ${own('')}`,
  ].join('; ');
};

/* The file a request names inside root, or null: no "..", no hidden file, and no link that leads outside the folder. */
function inside(root, urlPath) {
  let parts;
  try {
    parts = decodeURIComponent(urlPath).split(/[/\\]/).filter(Boolean);
  } catch {
    return null;
  }
  if (parts.some((p) => p.startsWith('.') || p.includes('\0'))) return null;
  try {
    const base = realpathSync(root);
    const file = realpathSync(join(base, ...parts));
    return file === base || file.startsWith(base + sep) ? file : null;
  } catch {
    return null;
  }
}

const pad = (n) => String(n).padStart(2, '0');
/** Local time to the second, as answers.json has always had it: 2026-11-27T14:03:22. */
export const sentStamp = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;

/** Adds one message to answers.json. A file that can't be read as a list is copied aside first, never written over; the new
 *  file replaces the old one in one step, so a reader never sees half of it. */
export function appendAnswers(file, answers, now = new Date()) {
  let log = [];
  let text = null;
  try {
    text = readFileSync(file, 'utf8');
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
  }
  if (text != null) {
    try {
      log = JSON.parse(text);
    } catch {
      log = null;
    }
    if (!Array.isArray(log)) {
      copyFileSync(file, `${file}.unreadable-${now.getTime()}`);
      log = [];
    }
  }
  log.push({ sent: sentStamp(now), answers });
  mkdirSync(dirname(file), { recursive: true });
  const next = `${file}.${process.pid}.tmp`;
  writeFileSync(next, JSON.stringify(log, null, 2));
  renameSync(next, file);
}

export function reviewRoutes({ origins, progress = PROGRESS_DIR, changed = () => {} }) {
  const router = express.Router();
  const screens = dirname(progress);
  const roots = { '/screens': screens, '/audit': join(dirname(screens), 'audit') };
  const csp = policy(origins);

  // a change: only CHIP's own pages, which always send their Origin on a POST
  const fromChip = (req, res, next) => (origins.has(req.get('origin')) ? next() : res.status(403).json({ error: 'origin not allowed' }));
  router.post('/answers', fromChip, express.raw({ type: () => true, limit: ANSWERS_LIMIT }), (req, res) => {
    let body;
    try {
      body = JSON.parse(req.body.toString('utf8'));
    } catch {
      return res.status(400).json({ error: 'The answers are not readable' });
    }
    try {
      appendAnswers(join(progress, 'answers.json'), body);
    } catch (e) {
      console.error('[CHIP] answers.json:', e.message);
      return res.status(500).json({ error: 'The answers could not be saved' });
    }
    changed();
    res.json({ ok: true });
  });
  router.use('/answers', (err, _req, res, _next) => res.status(err.status || 400).json({ error: err.status === 413 ? 'Too much to send at once' : 'The answers are not readable' }));

  for (const [mount, root] of Object.entries(roots)) {
    const files = express.static(root, { index: 'index.html', cacheControl: false, etag: false, lastModified: false });
    router.use(mount, (req, res, next) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') return next();
      const missing = () => res.status(404).type('text').send('Not found');
      let file = inside(root, req.path);
      // from the audit folder, only its pictures
      if (!file || (mount === '/audit' && !/\.(png|jpe?g|webp|gif)$/i.test(file))) return missing();
      res.set({ 'Cache-Control': 'no-store', 'Content-Security-Policy': csp, 'X-Content-Type-Options': 'nosniff' }); // never a stale page or script
      try {
        // a folder without its closing slash goes to static, which redirects, so the page's own links resolve
        if (req.path.endsWith('/') && statSync(file).isDirectory()) file = inside(root, `${req.path}index.html`);
        if (file && /\.html$/i.test(file) && statSync(file).isFile()) {
          // Mark up on every review page (19 Nov)
          const html = readFileSync(file, 'utf8');
          return res.type('html').send(html.includes('</body>') ? html.replace('</body>', () => `${MARKUP}</body>`) : html + MARKUP);
        }
      } catch {
        return missing();
      }
      files(req, res, missing);
    });
  }
  return router;
}
