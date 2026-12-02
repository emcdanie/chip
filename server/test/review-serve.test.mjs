// CHIP serves its own review pictures and takes her answers (27 Nov). A scratch folder stands in for the review folders:
// her real answers.json is never read or written here.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import cors from 'cors';
import { request } from 'node:http';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { appOrigins, noFraming, onlyChip, reviewOrigin } from '../lib/origin.mjs';
import { ANSWERS_LIMIT, reviewRoutes } from '../lib/review-serve.mjs';
import { isAnswered } from '../lib/lanes.mjs';
import { progressItems } from '../lib/lanes.mjs';
import { FIXES_DIR, reviewsWaiting } from '../lib/review-fixes.mjs';

const root = mkdtempSync(join(tmpdir(), 'chip-serve-'));
const screens = join(root, 'reference', 'screens');
const progress = join(screens, 'progress');
const answersFile = join(progress, 'answers.json');
const area = join(screens, FIXES_DIR, 'runs');
for (const d of [progress, area, join(root, 'reference', 'audit'), join(root, 'reference', 'inbox')]) mkdirSync(d, { recursive: true });
writeFileSync(join(area, 'after-1440.png'), 'png');
// pictures made before her answer, as in real use: a newer picture brings the card back
utimesSync(join(area, 'after-1440.png'), new Date(Date.now() - 60_000), new Date(Date.now() - 60_000));
writeFileSync(join(area, 'index.html'), '<html><body><h1>Runs</h1></body></html>');
writeFileSync(join(root, 'reference', 'audit', 'shot.png'), 'png');
writeFileSync(join(root, 'reference', 'audit', 'report.md'), 'KEEP-OUT report');
writeFileSync(join(root, 'reference', 'inbox', 'secret.md'), 'KEEP-OUT note');
writeFileSync(join(screens, '.hidden'), 'KEEP-OUT hidden');
symlinkSync(join(root, 'reference', 'inbox'), join(screens, 'way-out'));
// a folder whose index.html is a link out, and links to a hidden file inside the folder
mkdirSync(join(screens, 'linked-index'));
symlinkSync(join(root, 'reference', 'inbox', 'secret.md'), join(screens, 'linked-index', 'index.html'));
symlinkSync(join(screens, '.hidden'), join(screens, 'shown.txt'));
// BELLA's stylesheet, which review pages link to from outside the folders
const sheet = join(root, 'theme', 'tokens', 'bella.css');
mkdirSync(join(root, 'theme', 'tokens'), { recursive: true });
writeFileSync(sheet, ':root{}');
writeFileSync(join(root, 'theme', 'tokens', 'other.css'), 'KEEP-OUT sheet');
symlinkSync(sheet, join(screens, 'bella.css'));
symlinkSync(join(root, 'theme', 'tokens', 'other.css'), join(screens, 'other.css'));

const app = express();
const server = app.listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const port = server.address().port;
const own = `http://localhost:${port}`;
const origins = appOrigins(port);
let changes = 0;
const review = reviewOrigin(port);
const routes = reviewRoutes({ origins, port, progress, changed: () => (changes += 1), linked: [sheet] });
app.use(routes.site);
app.use(noFraming);
app.use(onlyChip(origins));
app.use(cors({ origin: [...origins], credentials: false }));
app.use(routes.own);
app.use(express.json());
// stands for the routes that change things: runs, GitHub, tokens, commands
let reached = 0;
app.all(['/runs', '/cmd', '/figma-token', '/'], (_req, res) => {
  reached += 1;
  res.send('KEEP-OUT app');
});
after(() => {
  server.close();
  rmSync(root, { recursive: true, force: true });
});

// the path goes out exactly as written: fetch would tidy ".." away before the server saw it
const raw = (path, headers = {}, method = 'GET') =>
  new Promise((ok, no) => {
    const r = request({ host: '127.0.0.1', port, path, method, headers: { host: `localhost:${port}`, ...headers } }, (res) => {
      let body = '';
      res.on('data', (d) => (body += d));
      res.on('end', () => ok({ status: res.statusCode, headers: res.headers, body }));
    });
    r.on('error', no);
    r.end();
  });
const post = (body, origin = own) => fetch(`${own}/answers`, { method: 'POST', headers: { 'content-type': 'application/json', ...(origin ? { origin } : {}) }, body });
// as a page on the review address asks it
const onReview = (path, headers = {}, method = 'GET') => raw(path, { host: new URL(review).host, ...headers }, method);
const reviewPost = (body, headers) =>
  new Promise((ok, no) => {
    const r = request({ host: '127.0.0.1', port, path: '/answers', method: 'POST', headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body), ...headers } }, (res) => {
      res.resume();
      res.on('end', () => ok(res.statusCode));
    });
    r.on('error', no);
    r.end(body);
  });
const rule = (csp, name) => csp.split('; ').find((d) => d.split(' ')[0] === name);

test('a review picture and page come from CHIP, never stale, with Mark up added to the page', async () => {
  const pic = await raw(`/screens/${FIXES_DIR}/runs/after-1440.png`);
  assert.equal(pic.status, 200);
  assert.equal(pic.headers['content-type'], 'image/png');
  assert.equal(pic.headers['cache-control'], 'no-store');
  for (const path of [`/screens/${FIXES_DIR}/runs/`, `/screens/${FIXES_DIR}/runs/index.html?x=1`]) {
    const page = await raw(path);
    assert.equal(page.status, 200);
    assert.match(page.body, /<script src="\/screens\/progress\/markup\.js"><\/script><\/body>/);
  }
  const bare = await raw(`/screens/${FIXES_DIR}/runs`);
  assert.equal(bare.status, 301, 'a folder gets its closing slash, so the page’s own links resolve');
  assert.equal((await raw('/audit/shot.png')).status, 200);
});

test('opened or framed as a page, a review page moves to an address that is not CHIP’s', async () => {
  const path = `/screens/${FIXES_DIR}/runs/index.html?x=1`;
  const moved = await raw(path, { 'sec-fetch-mode': 'navigate' });
  assert.equal(moved.status, 302);
  assert.equal(moved.headers.location, `${review}${path}`);
  assert.ok(!origins.has(review));
  // read on CHIP's own address (the app reads its text and shows its pictures), it can never run a script
  const read = (await raw(path)).headers['content-security-policy'];
  assert.equal(rule(read, 'sandbox'), 'sandbox');
});

test('on the review address a page runs its script, with no worker, form or way to move CHIP', async () => {
  const page = await onReview(`/screens/${FIXES_DIR}/runs/`, { 'sec-fetch-mode': 'navigate' });
  assert.equal(page.status, 200);
  assert.match(page.body, /markup\.js/);
  const csp = page.headers['content-security-policy'];
  assert.equal(rule(csp, 'default-src'), "default-src 'self' data: blob:");
  assert.equal(rule(csp, 'worker-src'), "worker-src 'none'");
  assert.equal(rule(csp, 'form-action'), "form-action 'none'");
  assert.match(rule(csp, 'sandbox'), /allow-scripts/);
  assert.ok(!rule(csp, 'sandbox').includes('allow-top-navigation'));
  assert.ok(rule(csp, 'frame-ancestors').includes(own));
});

test('the review address answers its three routes only, and CHIP refuses it everywhere else', async () => {
  for (const [path, method] of [['/', 'GET'], ['/runs', 'POST'], ['/cmd', 'POST'], ['/figma-token', 'POST'], ['/cmd', 'OPTIONS'], ['/screens/x', 'POST']]) {
    const r = await onReview(path, { origin: review }, method);
    assert.equal(r.status, 404, `${method} ${path}`);
    assert.match(r.headers['content-security-policy'], /form-action 'none'/, 'every answer there carries the rules');
  }
  for (const path of ['/runs', '/cmd', '/figma-token']) assert.equal((await raw(path, { origin: review }, 'POST')).status, 403, path);
  assert.equal((await onReview(`/screens/${FIXES_DIR}/runs/`, { origin: 'https://evil.example' })).status, 403);
  assert.equal(reached, 0);
});

test('no page may frame CHIP but its own', async () => {
  const r = await raw('/');
  assert.equal(r.status, 200);
  assert.equal(r.headers['content-security-policy'], "frame-ancestors 'self'");
  assert.equal(r.headers['x-frame-options'], 'SAMEORIGIN');
});

test('nothing outside the review folders is served', async () => {
  const tries = [
    '/screens/../inbox/secret.md',
    '/screens/%2e%2e/inbox/secret.md',
    '/screens/..%2finbox%2fsecret.md',
    '/screens/..%5cinbox%5csecret.md',
    '/screens/progress/..%2f..%2finbox/secret.md',
    '/screens/way-out/secret.md',
    '/screens/.hidden',
    '/screens/%E0%A4%A',
    '/screens/a%00b',
    '/audit/report.md',
    '/audit/../inbox/secret.md',
    '/inbox/secret.md',
    '/screens/linked-index/',
    '/screens/linked-index/index.html',
    '/screens/shown.txt',
    '/screens/other.css',
  ];
  for (const t of tries) {
    for (const r of [await raw(t), await onReview(t)]) {
      assert.notEqual(r.status, 200, t);
      assert.ok(!r.body.includes('KEEP-OUT'), t);
    }
  }
});

test('the stylesheet the review pages link to is served, and no other file outside', async () => {
  const r = await onReview('/screens/bella.css');
  assert.equal(r.status, 200);
  assert.equal(r.body, ':root{}');
  assert.match(r.headers['content-type'], /^text\/css/);
});

test('another website, a page with no origin and another host are refused, and nothing is written', async () => {
  for (const origin of ['https://evil.example', 'http://localhost:9999', 'null', null]) assert.equal((await post('{"a":1}', origin)).status, 403, String(origin));
  assert.equal((await raw('/answers', { host: 'evil.example', origin: own }, 'POST')).status, 403);
  assert.equal((await raw(`/screens/${FIXES_DIR}/runs/`, { host: 'evil.example' })).status, 403);
  assert.equal(existsSync(answersFile), false);
  assert.equal(changes, 0);
});

test('an answer is saved in answers.json and the card leaves the queue', async () => {
  const review = `${own}/screens/progress/`;
  const waiting = () => reviewsWaiting({ screens, review, remember: false }).areas.filter((a) => !a.answered);
  const [card] = waiting();
  assert.equal(card.slug, 'runs');
  assert.equal((await fetch(card.topics[0].views[0].src)).status, 200, 'the card’s picture loads from this server');
  const r = await post(JSON.stringify({ page: 'Review fixes · Runs', url: new URL(card.url).pathname, cards: [{ from: new URL(card.url).pathname, title: 'Runs', answer: 'Accept', note: 'fine – ok' }] }));
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { ok: true });
  const log = JSON.parse(readFileSync(answersFile, 'utf8'));
  assert.equal(log.length, 1);
  assert.match(log[0].sent, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d$/);
  assert.equal(log[0].answers.cards[0].note, 'fine – ok');
  assert.equal(waiting().length, 0);
  assert.equal(changes, 1);
  await post('{"type":"reply","text":"again"}', `http://127.0.0.1:${port}`);
  assert.equal(JSON.parse(readFileSync(answersFile, 'utf8')).length, 2, 'older answers stay');
});

test('too much, or unreadable, is refused; a broken answers.json is kept aside', async () => {
  const before = readFileSync(answersFile, 'utf8');
  assert.equal((await post(JSON.stringify({ text: 'x'.repeat(ANSWERS_LIMIT) }))).status, 413);
  assert.equal((await post('not json')).status, 400);
  assert.equal(readFileSync(answersFile, 'utf8'), before);
  writeFileSync(answersFile, '[{"sent":"half');
  assert.equal((await post('{"type":"reply"}')).status, 200);
  const aside = readdirSync(progress).find((f) => f.startsWith('answers.json.unreadable-'));
  assert.equal(readFileSync(join(progress, aside), 'utf8'), '[{"sent":"half');
  assert.equal(JSON.parse(readFileSync(answersFile, 'utf8')).length, 1);
});

test('a link saved for the old :3123 server opens from CHIP’s own', () => {
  writeFileSync(join(progress, 'progress.json'), JSON.stringify({ items: [{ id: 'a', title: 'A', link: 'http://localhost:3123/screens/x/#b', img: '../x/a.png' }] }));
  const [item] = progressItems(progress, 'http://localhost:3260/screens/progress/').items;
  assert.equal(item.link, 'http://localhost:3260/screens/x/#b');
  assert.equal(item.img, 'http://localhost:3260/screens/x/a.png');
});

test('an answer sent from a review page is saved; each address takes only its own pages', async () => {
  const body = '{"type":"markup","notes":[]}';
  const host = new URL(review).host;
  const count = () => JSON.parse(readFileSync(answersFile, 'utf8')).length;
  const before = count();
  assert.equal(await reviewPost(body, { host, origin: review }), 200);
  assert.equal(count(), before + 1);
  for (const headers of [{ host, origin: own }, { host, origin: 'null' }, { host }, { host: `localhost:${port}`, origin: review }]) assert.equal(await reviewPost(body, headers), 403, JSON.stringify(headers));
  assert.equal(await reviewPost(JSON.stringify({ text: 'x'.repeat(ANSWERS_LIMIT) }), { host, origin: review }), 413);
  assert.equal(count(), before + 1);
});

test('a message CHIP’s readers cannot walk is refused, so the Work board keeps loading', async () => {
  const before = readFileSync(answersFile, 'utf8');
  const bad = ['null', '1', '"x"', '[]', '{"cards":1}', '{"cards":[null]}', '{"cards":[{"from":{"toString":1}}]}', '{"url":{"toString":1}}', '{"A":{"answers":"x"}}', '{"A":{"title":{"toString":1}}}'];
  for (const b of bad) assert.equal((await post(b)).status, 400, b);
  assert.equal(readFileSync(answersFile, 'utf8'), before);
  // every shape in use still goes in, and reads back
  const good = [{ page: 'p', url: '/x', cards: [{ from: '/x', title: 't', answer: null }], markups: [] }, { type: 'reply', to: 'all', ask: null, text: 'hi' }, { 'A card': { title: 'A card', answers: [{ q: 'Keep?', a: 'yes' }] } }];
  for (const g of good) assert.equal((await post(JSON.stringify(g))).status, 200);
  assert.doesNotThrow(() => isAnswered({ title: 'a card', link: '/x' }, JSON.parse(readFileSync(answersFile, 'utf8'))));
});

test('the server and the Mac app are wired to the same two addresses', () => {
  const source = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
  const server = source('../server.js');
  const order = ['app.use(review.site)', 'app.use(noFraming)', 'app.use(onlyChip(APP_ORIGINS))', 'app.use(review.own)', 'app.use(express.static('].map((s) => server.indexOf(s));
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
  assert.ok(order[0] > 0);
  // the Mac app keeps both inside its window, compared as whole addresses
  const mac = source('../../mac/main.cjs');
  assert.ok(mac.includes(reviewOrigin('${port}')));
  assert.ok(!mac.includes('url.startsWith(origin)) return') && !mac.includes('!url.startsWith(origin)'));
});
