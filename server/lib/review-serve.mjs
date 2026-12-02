// CHIP serves its own review pictures and takes her answers (27 Nov 2026: pictures failed to load three times, because
// they came from a second server a chat had to start). GET /screens/... reads the review folders, GET /audit/... the
// audit pictures two review pages show, and POST /answers appends to screens/progress/answers.json, as
// screens/progress/server.py on :3123 does. Nothing else on disk is reachable from these routes, but for the linked
// stylesheets server.js names.
//
// Review pages run scripts an agent wrote, so they never run on CHIP's own address, where a script could reach the
// routes that start runs, push to GitHub or save tokens. Opening or framing one moves it to review.localhost on the same
// port, which answers these three routes only; on CHIP's own address a review file is sandboxed and runs nothing.
import express from 'express';
import { copyFileSync, mkdirSync, readFileSync, realpathSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { PROGRESS_DIR } from './lanes.mjs';
import { reviewOrigin } from './origin.mjs';
import { namedClient } from './client-records.mjs';

/** The most one message of answers may weigh, in bytes. */
export const ANSWERS_LIMIT = 100_000;
const MARKUP = '<script src="/screens/progress/markup.js"></script>';
const IMAGE = /\.(png|jpe?g|webp|gif)$/i;

/* On the review address: a page's own files and POST /answers, nothing from another site but its fonts. No worker (one
   would outlive the page), no form is sent, only CHIP may frame it, and a framed page can't move CHIP's window. */
const reviewPolicy = (origins) =>
  [
    "default-src 'self' data: blob:",
    "script-src 'self' 'unsafe-inline'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' data: https://fonts.gstatic.com",
    "worker-src 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'none'",
    `frame-ancestors 'self' ${[...origins].join(' ')}`,
    'sandbox allow-scripts allow-same-origin allow-forms allow-modals allow-popups allow-popups-to-escape-sandbox allow-downloads',
  ].join('; ');
/* On CHIP's own address a review file is only read (a picture, a page's text): shown as a page, it runs no script. */
const READ_ONLY = "sandbox; frame-ancestors 'self'";

const real = (path) => {
  try {
    return realpathSync(path);
  } catch {
    return null;
  }
};

/* The file a request names inside root, or null: no "..", no hidden file, and no link that leads outside the folder, but
   to one of the files in `linked` (the review pages link to BELLA's stylesheet). */
function inside(root, urlPath, linked = []) {
  let parts;
  try {
    parts = decodeURIComponent(urlPath).split(/[/\\]/).filter(Boolean);
  } catch {
    return null;
  }
  if (parts.some((p) => p.startsWith('.') || p.includes('\0'))) return null;
  const base = real(root);
  const file = base && real(join(base, ...parts));
  if (!file || file === base) return file || null;
  if (file.startsWith(base + sep)) return relative(base, file).split(sep).some((p) => p.startsWith('.')) ? null : file;
  return linked.some((l) => real(l) === file) ? file : null;
}

/* Sends the file the request names, and only the file `inside` approved: a folder's index.html is checked like any other. */
function sendReview(req, res, { root, linked, pictures }) {
  const missing = () => res.status(404).type('text').send('Not found');
  try {
    let file = inside(root, req.path, linked);
    if (file && statSync(file).isDirectory()) {
      // a folder gets its closing slash, so the page's own links resolve
      if (!req.path.endsWith('/')) return res.redirect(301, `${req.baseUrl}${req.path}/${req.url.slice(req.path.length)}`);
      file = inside(root, `${req.path}index.html`, linked);
    } else if (req.path.endsWith('/')) file = null;
    if (!file || !statSync(file).isFile() || (pictures && !IMAGE.test(file))) return missing();
    if (/\.html$/i.test(file)) {
      // Mark up on every review page (19 Nov)
      const html = readFileSync(file, 'utf8');
      return res.type('html').send(html.includes('</body>') ? html.replace('</body>', () => `${MARKUP}</body>`) : html + MARKUP);
    }
    // never a stale page or script
    res.sendFile(file, { dotfiles: 'allow', cacheControl: false, etag: false, lastModified: false }, (e) => e && !res.headersSent && missing());
  } catch {
    missing();
  }
}

const plain = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
/* A message CHIP's readers can walk (lanes, runs, review-fixes): one they can't would break the Work board on every load. */
export function isMessage(body) {
  if (!plain(body)) return false;
  const words = (v) => v == null || typeof v === 'string';
  if (body.cards != null && !(Array.isArray(body.cards) && body.cards.every((c) => plain(c) && words(c.from) && words(c.title)))) return false;
  if (!words(body.url)) return false;
  return Object.values(body).every((v) => !plain(v) || (words(v.title) && (v.answers == null || Array.isArray(v.answers))));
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

/** { site, own }: `site` goes first and answers everything asked of the review address; `own` goes after CHIP's origin
 *  guard and serves the same three routes to CHIP's own pages. `linked`: files outside the folders a link may lead to.
 *  `refuse(body)`: the refusal to answer with when answers may not be kept, or null. */
export function reviewRoutes({ origins, port, progress = PROGRESS_DIR, changed = () => {}, linked = [], refuse = () => null }) {
  const screens = dirname(progress);
  const folders = { '/screens': { root: screens, linked }, '/audit': { root: join(dirname(screens), 'audit'), pictures: true } };
  const review = reviewOrigin(port);

  // a change: only from the pages of this address, which always send their Origin on a POST
  const answers = (router, from) => {
    const allowed = (req, res, next) => (from.has(req.get('origin')) ? next() : res.status(403).json({ error: 'origin not allowed' }));
    router.post('/answers', allowed, express.raw({ type: () => true, limit: ANSWERS_LIMIT }), (req, res) => {
      let body;
      try {
        body = JSON.parse(req.body.toString('utf8'));
      } catch {
        body = undefined;
      }
      if (!isMessage(body)) return res.status(400).json({ error: 'The answers are not readable' });
      // what may not be kept (a private client's name or folder, lib/client-routes.mjs)
      const why = refuse(body);
      if (why) return res.status(409).json(why);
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
  };
  const files = (router, handle) => {
    for (const [mount, folder] of Object.entries(folders)) router.use(mount, (req, res, next) => (req.method === 'GET' || req.method === 'HEAD' ? handle(req, res, folder) : next()));
  };

  const site = express.Router();
  const policy = reviewPolicy(origins);
  site.use((req, res, next) => {
    res.set({ 'Content-Security-Policy': policy, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store' });
    const origin = req.get('origin');
    if (origin && origin !== review) return res.status(403).json({ error: 'origin not allowed' });
    next();
  });
  answers(site, new Set([review]));
  files(site, sendReview);
  // nothing else of CHIP's answers here
  site.use((_req, res) => res.status(404).type('text').send('Not found'));
  site.use((_err, _req, res, _next) => res.status(400).type('text').send('Not readable'));

  const own = express.Router();
  answers(own, origins);
  files(own, (req, res, folder) => {
    // opened or framed as a page: it moves to the review address, where its scripts can't reach CHIP
    if (req.get('sec-fetch-mode') === 'navigate') return res.redirect(302, `${review}${req.baseUrl}${req.url}`);
    res.set({ 'Content-Security-Policy': READ_ONLY, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store' });
    sendReview(req, res, folder);
  });

  const host = new URL(review).host;
  // these pages are BELLA's: a request naming another client goes past them, to CHIP's guard and the client gate
  return { site: (req, res, next) => (req.get('host') === host && namedClient(req.originalUrl).bella ? site(req, res, next) : next()), own };
}
