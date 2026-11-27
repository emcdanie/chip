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
import { appOrigins, onlyChip } from '../lib/origin.mjs';
import { ANSWERS_LIMIT, reviewRoutes } from '../lib/review-serve.mjs';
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

const app = express();
const server = app.listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const port = server.address().port;
const own = `http://localhost:${port}`;
const origins = appOrigins(port);
let changes = 0;
app.use(onlyChip(origins));
app.use(cors({ origin: [...origins], credentials: false }));
app.use(reviewRoutes({ origins, progress, changed: () => (changes += 1) }));
app.use(express.json());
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

test('a review page may post answers but not reach CHIP’s other routes or another site', async () => {
  const csp = (await raw(`/screens/${FIXES_DIR}/runs/`)).headers['content-security-policy'];
  const connect = csp.split('; ').find((d) => d.startsWith('connect-src'));
  assert.ok(connect.includes(`${own}/answers`));
  assert.ok(!connect.split(' ').includes(own) && !connect.includes("'self'"));
  assert.match(csp, /script-src 'self' 'unsafe-inline';/);
  assert.match(csp, /form-action 'none'/);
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
  ];
  for (const t of tries) {
    const r = await raw(t);
    assert.notEqual(r.status, 200, t);
    assert.ok(!r.body.includes('KEEP-OUT'), t);
  }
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
