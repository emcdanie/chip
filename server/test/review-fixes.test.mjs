// Everything waiting for her look is in Needs you (Elleta, 24 Nov 2026, 10:40): the review-fix folders read live as one card
// per area, before and after paired, answered until a picture changes, and the waiting A/B pages with what is left to pick.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { mkdirSync, mkdtempSync, readFileSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

process.env.BELLA_DIR ??= join(process.env.HOME, 'DEV', 'bella-parts');
const { areaOfFiles } = await import('../lib/progress-live.mjs');
const { prArea } = await import('../lib/lanes.mjs');
const { readBullets, pictureOf, plainName, readArea, readPage, reviewsWaiting, FIXES_DIR, marksOf, queueProblems, routedOnPage, slugStem, nameWords, imgOrder } = await import('../lib/review-fixes.mjs');
const { boardModel, decisionOf, needsOrder, tableStatus, tableArea } = await import('../../app/src/pages/workModel.js');
const { appOrigins, onlyChip } = await import('../lib/origin.mjs');

const REVIEW = 'http://localhost:3123/screens/progress/';
function screens() {
  const root = mkdtempSync(join(tmpdir(), 'review-fixes-'));
  mkdirSync(join(root, 'progress'));
  writeFileSync(join(root, 'progress', 'answers.json'), '[]');
  const area = join(root, FIXES_DIR, 'needs-you');
  mkdirSync(area, { recursive: true });
  for (const f of ['before-board-1440.png', 'after-board-1440.png', 'after-board-320.png', 'quality-before-1440.png', 'quality-after-1440.png']) writeFileSync(join(area, f), 'x');
  return root;
}

test('a picture says what it shows: after or before, its width, its topic, whichever order the builder named it', async () => {
  assert.deepEqual(pictureOf('after-1440-motion.png'), { path: 'after-1440-motion.png', role: 'after', width: 1440, topic: 'motion' });
  assert.deepEqual(pictureOf('quality-before-1440.png'), { path: 'quality-before-1440.png', role: 'before', width: 1440, topic: 'quality' });
  assert.equal(pictureOf('gaps-drawer-after-320.png').topic, 'gaps drawer');
  assert.equal(pictureOf('approved-mock-1100.png').role, 'other');
  assert.equal(plainName('status-marks'), 'Status marks');
});

test('a marked after (its changes outlined) stands in for its plain after, paired with the same before', async () => {
  assert.deepEqual(pictureOf('after-board-1440-marked.png'), { path: 'after-board-1440-marked.png', role: 'after', width: 1440, topic: 'board', marked: true });
  const root = screens();
  const dir = join(root, FIXES_DIR, 'needs-you');
  writeFileSync(join(dir, 'after-board-1440-marked.png'), 'x');
  const a = readArea(dir, 'needs-you', `${REVIEW}../${FIXES_DIR}/needs-you/`);
  const board = a.topics.find((t) => t.topic === 'board');
  assert.deepEqual(board.views.map((v) => v.src.split('/').pop()), ['after-board-1440-marked.png', 'after-board-320.png']);
  assert.match(board.views[0].before, /before-board-1440\.png$/);
  assert.ok(!a.topics.some((t) => /marked/.test(t.topic)));
});

test('an area is one card: each topic with its widths, the before of the same width behind it', async () => {
  const root = screens();
  const a = readArea(join(root, FIXES_DIR, 'needs-you'), 'needs-you', `${REVIEW}../${FIXES_DIR}/needs-you/`);
  assert.equal(a.title, 'Needs you');
  const board = a.topics.find((t) => t.topic === 'board');
  assert.deepEqual(board.views.map((v) => v.width), [1440, 320]);
  assert.match(board.views[0].before, /before-board-1440\.png$/);
  assert.equal(board.views[1].before !== null, true, 'a width with no before of its own falls back to the topic’s before');
  assert.match(a.line, /What changed: board, quality/);
  // each picture carries its own time, so the card can say which version is showing
  assert.ok(!Number.isNaN(Date.parse(board.views[0].at)) && !Number.isNaN(Date.parse(board.views[0].beforeAt)));
});

test('answered areas leave the board but stay on Needs you, split into Answered and Change asked', async () => {
  const root = screens();
  mkdirSync(join(root, FIXES_DIR, 'runs'));
  writeFileSync(join(root, FIXES_DIR, 'runs', 'after-drawer-1440.png'), 'x');
  const sent = new Date(Date.now() + 60_000).toISOString();
  writeFileSync(join(root, 'progress', 'answers.json'), JSON.stringify([
    { sent, answers: { url: `/screens/${FIXES_DIR}/needs-you/`, cards: [{ title: 'Needs you', answer: 'Accept' }] } },
    { sent, answers: { url: `/screens/${FIXES_DIR}/runs/`, cards: [{ title: 'Runs', answer: 'Change', note: 'the bar is cut' }] } },
  ]));
  const m = boardModel({ board: { reviews: reviewsWaiting({ screens: root, review: REVIEW }), progress: { reached: true, items: [], tasks: [] }, board: { place: {}, order: {} } } });
  assert.equal(m.lanes.flatMap((l) => l.cards).filter((c) => c.kind === 'fixes').length, 0);
  assert.deepEqual(m.answered.map((c) => [c.id, c.status, c.needs]).sort(), [['fixes-needs-you', 'Accepted', false], ['fixes-runs', 'Change asked', false]]);
  assert.equal(m.answered.find((c) => c.id === 'fixes-runs').answer.note, 'the bar is cut');
});

test('an answered area leaves Needs you, and comes back when a picture changes after her answer', async () => {
  const root = screens();
  const sent = new Date(Date.now() + 60_000);
  writeFileSync(join(root, 'progress', 'answers.json'), JSON.stringify([{ sent: sent.toISOString(), answers: { page: 'Review fixes · Needs you', url: `/screens/${FIXES_DIR}/needs-you/`, cards: [{ from: 'x', title: 'Needs you', answer: 'Accept' }] } }]));
  assert.equal(reviewsWaiting({ screens: root, review: REVIEW }).areas[0].answered.answer, 'Accept');
  const later = new Date(sent.getTime() + 120_000);
  utimesSync(join(root, FIXES_DIR, 'needs-you', 'after-board-1440.png'), later, later);
  const again = reviewsWaiting({ screens: root, review: REVIEW }).areas[0];
  assert.equal(again.answered, null);
  assert.equal(again.changedSinceAnswer, true);
});

test('a waiting A/B page counts the questions she has not picked yet', async () => {
  const root = screens();
  mkdirSync(join(root, '2026-11-24-tools-row'));
  writeFileSync(join(root, '2026-11-24-tools-row', 'index.html'), '<h1>Work: where the project chips go</h1><section class="part"><h2>Chips</h2><img src="A-1440.png"></section><section class="part"><h2>Sort</h2></section>');
  writeFileSync(join(root, 'progress', 'answers.json'), JSON.stringify([{ sent: 's', answers: { url: '/screens/2026-11-24-tools-row/', cards: [{ title: 'Chips', answer: 'A · in the row' }] } }]));
  const p = readPage(root, '2026-11-24-tools-row/', REVIEW, JSON.parse('[{"sent":"s","answers":{"url":"/screens/2026-11-24-tools-row/","cards":[{"title":"Chips","answer":"A"}]}}]'));
  assert.deepEqual([p.title, p.questions, p.open], ['Work: where the project chips go', 2, 1]);
  assert.match(p.img, /\/screens\/2026-11-24-tools-row\/A-1440\.png$/);
  // routed in chat: out of the queue and every count; and no page is listed by default any more
  writeFileSync(join(root, '2026-11-24-tools-row', 'ROUTED.txt'), 'Answered in chat, 25 Nov.');
  assert.equal(readPage(root, '2026-11-24-tools-row/', REVIEW, []), null);
  assert.deepEqual(reviewsWaiting({ screens: root, review: REVIEW, remember: false }).pages, []);
});

test('on the board: an unanswered area and a page with picks left are cards that need her, with Accept and Change', async () => {
  const root = screens();
  const reviews = reviewsWaiting({ screens: root, review: REVIEW });
  reviews.pages = [{ id: 'page-x', title: 'Tools row', url: 'http://localhost:3123/screens/x/', img: null, questions: 2, open: 1 }, { id: 'page-done', title: 'Done', url: 'u', questions: 1, open: 0 }];
  const now = boardModel({ board: { reviews, progress: { reached: true, items: [], tasks: [] }, board: { place: {}, order: {} } } }).lanes.find((l) => l.id === 'now').cards;
  assert.deepEqual(now.filter((c) => c.needs).map((c) => c.id).sort(), ['fixes-needs-you', 'page-x']);
  const d = decisionOf(now.find((c) => c.kind === 'fixes'));
  assert.deepEqual([d.yes.label, d.no.label, d.no.call.note], ['Accept', 'Change', true]);
});

test('GET /needs/reviews answers CHIP only (the guard every route sits behind)', async () => {
  const app = express();
  const server = app.listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  after(() => server.close());
  const port = server.address().port;
  app.use(onlyChip(appOrigins(port)));
  app.get('/needs/reviews', (_req, res) => res.json({ ok: true }));
  const get = (origin) => fetch(`http://127.0.0.1:${port}/needs/reviews`, { headers: origin ? { origin } : {} });
  assert.equal((await get('https://evil.example')).status, 403);
  assert.equal((await get()).status, 200);
});

test('while she reviews, Needs you opens on her looks: newest pictures first, then the A/B pages, then her runs, then the rest', async () => {
  const c = (id, kind, startedAt = 0) => ({ id, kind, startedAt });
  const order = needsOrder([c('pr', 'pr'), c('run', 'run'), c('page', 'review'), c('old-area', 'fixes', 1), c('new-area', 'fixes', 2), c('need', 'need')]).map((x) => x.id);
  assert.deepEqual(order, ['new-area', 'old-area', 'page', 'run', 'pr', 'need']);
});

test('the Table says each thing once: status only where it adds to the lane, the area from the card or Not set', async () => {
  assert.equal(tableStatus({ status: 'Shipped', tone: 'success' }), '');
  assert.equal(tableStatus({ status: 'Idea', tone: 'neutral' }), '');
  assert.equal(tableStatus({ kind: 'session', progress: { state: 'working', done: 1, total: 4 } }), 'Running · step 2 of 4');
  assert.equal(tableStatus({ needs: true, status: 'Yours to merge' }), 'Yours to merge');
  assert.equal(tableStatus({ needs: true, status: 'Needs you' }), 'Waiting on you');
  assert.equal(tableStatus({ tone: 'danger', status: 'Failed' }), 'Did not land');
  assert.equal(tableArea({ area: 'Tokens' }), 'Tokens');
  assert.equal(tableArea({ area: null }), 'Not set');
});

test("a change's area comes from the files it touched, most of them; none known is null", async () => {
  assert.equal(areaOfFiles(['tokens/bella.json', 'tokens/chip.css', 'docs/a.md']), 'Tokens');
  assert.equal(areaOfFiles(['src/components/Button/Button.tsx', 'specs/components/Button.spec.yaml']), 'Components');
  assert.equal(areaOfFiles(['app/src/pages/WorkContent.jsx', 'server/server.js']), 'Tooling & gate');
  assert.equal(areaOfFiles(['README.md']), null);
});

test("a pull request's area is read once per head commit, and Not set when gh fails", async () => {
  let calls = 0;
  const read = () => (calls++, ['tokens/bella.json', 'tokens/chip.css', 'docs/maintaining.md']);
  assert.equal(prArea('/repo', { number: 72, headRefOid: 'h1' }, read), 'Tokens');
  assert.equal(prArea('/repo', { number: 72, headRefOid: 'h1' }, read), 'Tokens');
  assert.equal(calls, 1, 'the same head is not read again');
  assert.equal(prArea('/repo', { number: 72, headRefOid: 'h2' }, read), 'Tokens');
  assert.equal(calls, 2, 'a new head is read once');
  assert.equal(prArea('/repo', { number: 9, headRefOid: 'h3' }, () => { throw new Error('gh failed'); }), null);
  assert.equal(prArea('/repo', { number: 9, headRefOid: 'h3' }, () => ['src/components/Button/Button.tsx']), 'Components', 'a failure is not kept: the next read asks again');
});

test('what changed, in plain words: up to five bullets from what-changed.md, else the line stands', async () => {
  const root = screens();
  const dir = join(root, FIXES_DIR, 'needs-you');
  const base = `${REVIEW}../${FIXES_DIR}/needs-you/`;
  assert.deepEqual(readArea(dir, 'needs-you', base).bullets, []);
  writeFileSync(join(dir, 'what-changed.md'), '# Needs you\n\n- Cards ask **one question** each\n* Yes and No at the right edge\nnot a bullet\n- 3\n- 4\n- 5\n- 6 is one too many\n');
  const a = readArea(dir, 'needs-you', base);
  assert.deepEqual(a.bullets, ['Cards ask **one question** each', 'Yes and No at the right edge', '3', '4', '5']);
  assert.deepEqual(readBullets(join(dir, 'missing.md')), []);
});

// A or B on the card itself (25 Nov): the page's own question, options and pick ride with the card, and Needs you's one
// Send all message (several pages, each card with its from) reads back as answered per page.
const AB = `<h1>Toasts</h1><section class="part"><h2>Fold Toasts into BELLA Toast as a region?</h2><img src="a.png" alt="">
<p><span class="l">What it is:</span> BELLA Toast <mark>draws one toast</mark>. CHIP places them.</p>
<dl class="opts"><dt>A · Add a region to Toast</dt><dd>placement becomes a setting</dd><dt>B · Make it a separate BELLA part</dt><dd>a region part beside Toast</dd><dt>My pick</dt><dd>A · the region is Toast&#39;s missing half</dd></dl></section>`;
const YN = `<section class="part"><h2>Land the code rails into the app <span class="kind">yes / no</span></h2><p>Once this lands, code is checked.</p><dl class="opts"><dt>My pick: Yes</dt><dd>the session that commits lands it</dd></dl></section>`;

test('a page that asks A or B is an ab card: the question without its tag, each option, my pick and why', async () => {
  const { readChoice } = await import('../lib/review-fixes.mjs');
  const c = readChoice(AB);
  assert.equal(c.kind, 'ab');
  assert.equal(c.question, 'Fold Toasts into BELLA Toast as a region?');
  assert.deepEqual(c.options.map((o) => [o.letter, o.label, o.why]), [['A', 'A · Add a region to Toast', 'placement becomes a setting'], ['B', 'B · Make it a separate BELLA part', 'a region part beside Toast']]);
  assert.deepEqual(c.pick, { letter: 'A', why: "the region is Toast's missing half" });
  assert.equal(c.why, 'BELLA Toast draws one toast.');
});

test('a yes / no page is a yesno card, by its kind tag or "My pick: Yes"; a page with no options stays a look', async () => {
  const { readChoice } = await import('../lib/review-fixes.mjs');
  const y = readChoice(YN);
  assert.equal(y.kind, 'yesno');
  assert.equal(y.question, 'Land the code rails into the app');
  assert.deepEqual(y.options.map((o) => o.label), ['Yes', 'No']);
  assert.deepEqual(y.pick, { letter: 'Yes', why: 'the session that commits lands it' });
  assert.equal(readChoice(YN.replace(/<span class="kind">[^<]*<\/span>/, '').replace('My pick: Yes', 'My pick: No')).pick.letter, 'No');
  assert.equal(readChoice('<section class="part"><h2>The whole page, 1440</h2><img src="x.png"></section>').kind, 'look');
  assert.equal(readChoice(null).kind, 'look');
  assert.equal(readChoice(AB.replace('<section class="part">', '<section class="part" data-decided="true">')).kind, 'look');
});

test('an area carries its choice; one Send all naming several pages answers each by its from; withdrawn folders never show', async () => {
  const root = screens();
  const ab = join(root, FIXES_DIR, 'toasts');
  mkdirSync(ab);
  writeFileSync(join(ab, 'index.html'), AB);
  writeFileSync(join(ab, 'a.png'), 'x');
  mkdirSync(join(root, FIXES_DIR, 'needs-you-one-card-per-row'));
  writeFileSync(join(root, FIXES_DIR, 'needs-you-one-card-per-row', 'a.png'), 'x');
  let r = reviewsWaiting({ screens: root, review: REVIEW });
  assert.equal(r.areas.find((a) => a.slug === 'toasts').choice.kind, 'ab');
  assert.equal(r.areas.find((a) => a.slug === 'needs-you').choice.kind, 'look');
  assert.ok(!r.areas.some((a) => a.slug === 'needs-you-one-card-per-row'));
  const sent = new Date(Date.now() + 60_000).toISOString();
  writeFileSync(join(root, 'progress', 'answers.json'), JSON.stringify([
    { sent, answers: { type: 'batch', page: 'Needs you · 2 answers', url: '/needs-you', cards: [
      { from: `/screens/${FIXES_DIR}/toasts/`, title: 'Fold Toasts into BELLA Toast as a region?', answer: 'A · Add a region to Toast', thumb: null, note: null },
      { from: `/screens/${FIXES_DIR}/needs-you/index.html`, title: 'Needs you', answer: 'Accept', thumb: null, note: null },
    ] } },
  ]));
  r = reviewsWaiting({ screens: root, review: REVIEW });
  assert.equal(r.areas.find((a) => a.slug === 'toasts').answered.answer, 'A · Add a region to Toast');
  assert.equal(r.areas.find((a) => a.slug === 'needs-you').answered.answer, 'Accept', '/x/index.html and /x/ are one page');
  const m = boardModel({ board: { reviews: r, progress: { reached: true, items: [], tasks: [] }, board: { place: {}, order: {} } } });
  assert.equal(m.answered.find((c) => c.id === 'fixes-toasts').status, 'Picked A');
});

test('one queue: a card she answered here leaves it at once, a sent one stays out until a picture changes', async () => {
  const { waitingOnHer, fixCardBody } = await import('../../app/src/pages/needsYouModel.js');
  const fx = (id, changedAt) => ({ id, kind: 'fixes', fixes: { changedAt, url: `${REVIEW}../${FIXES_DIR}/${id}/`, title: id, choice: { kind: 'ab', question: `Which ${id}?` } } });
  const page = { id: 'p', kind: 'review', line: 'Review page · 1 of 2 to pick', open: { kind: 'page', href: 'http://localhost:3123/screens/x/' } };
  const cards = [fx('a', 't1'), fx('b', 't1'), fx('c', 't1'), page];
  const st = { reviews: { '/screens/x/': { done: true } }, reviewSent: {}, fixes: { a: { answer: 'A · one' } }, fixSent: { b: 't1', c: 't0' } };
  assert.deepEqual(waitingOnHer(cards, st).map((c) => c.id), ['c']);
  const body = fixCardBody(cards[0].fixes, { answer: 'A · one', note: ' ok ' });
  assert.deepEqual([body.from, body.title, body.answer, body.note], [`/screens/${FIXES_DIR}/a/`, 'Which a?', 'A · one', 'ok']);
});

test('a card that summarises a fuller page (meta answers-from) is answered once any answer comes from that page', async () => {
  const root = screens();
  const dir = join(root, FIXES_DIR, 'phone-views-research');
  mkdirSync(dir);
  writeFileSync(join(dir, 'index.html'), '<head><meta name="answers-from" content="/screens/2026-11-25-mobile-patterns/"></head><h1>Phone views</h1>');
  writeFileSync(join(dir, 'after-1440.png'), 'x');
  let a = reviewsWaiting({ screens: root, review: REVIEW }).areas.find((x) => x.slug === 'phone-views-research');
  assert.equal(a.answersFrom, '/screens/2026-11-25-mobile-patterns/');
  assert.equal(a.answered, null);
  const sent = new Date(Date.now() + 60_000).toISOString();
  writeFileSync(join(root, 'progress', 'answers.json'), JSON.stringify([{ sent, answers: { url: '/screens/2026-11-25-mobile-patterns/index.html', cards: [{ title: 'Which places get a tab', answer: 'A · Work, Needs you' }] } }]));
  a = reviewsWaiting({ screens: root, review: REVIEW }).areas.find((x) => x.slug === 'phone-views-research');
  assert.equal(a.answered.answer, 'A · Work, Needs you');
});

// Live marks (25 Nov): the mark script's sidecar is the contract; the card lays its boxes over the plain after as pins
const sidecar = (marks, extra = {}) => JSON.stringify({ contract: 'chip-marks/1', image: { width: 1440, height: 900 }, marks, line: 'x', ...extra });
test('a sidecar becomes live marks: boxes in image pixels with their notes, the plain after shown, the baked one kept as fallback', async () => {
  const root = screens();
  const dir = join(root, FIXES_DIR, 'needs-you');
  writeFileSync(join(dir, 'after-board-1440-marked.png'), 'x');
  writeFileSync(join(dir, 'after-board-1440-marked.json'), sidecar([{ n: 1, box: [100, 50, 300, 90], note: 'zoom tools moved top right', kind: 'changed' }, { n: 2, box: [1400, 880, 1500, 950], note: 'footer', kind: 'added' }]));
  const a = readArea(dir, 'needs-you', `${REVIEW}../${FIXES_DIR}/needs-you/`);
  const v = a.topics.find((t) => t.topic === 'board').views[0];
  assert.match(v.src, /after-board-1440\.png$/, 'the plain after, so the marks are not drawn twice');
  assert.match(v.fallback, /after-board-1440-marked\.png$/);
  assert.deepEqual(v.marks.image, { width: 1440, height: 900 });
  assert.deepEqual(v.marks.items[0], { n: 1, box: { x: 100, y: 50, w: 200, h: 40 }, note: 'zoom tools moved top right', kind: 'changed' });
  assert.deepEqual(v.marks.items[1].box, { x: 1400, y: 880, w: 40, h: 20 }, 'a box past the edge is cut to the image');
  assert.equal(v.marks.baked, false);
});

test('no sidecar, or a broken one: the baked picture shows as today; an empty sidecar says No visible change', async () => {
  const root = screens();
  const dir = join(root, FIXES_DIR, 'needs-you');
  writeFileSync(join(dir, 'after-board-1440-marked.png'), 'x');
  writeFileSync(join(dir, 'after-board-1440-marked.json'), '{not json');
  const v = readArea(dir, 'needs-you', `${REVIEW}../${FIXES_DIR}/needs-you/`).topics.find((t) => t.topic === 'board').views[0];
  assert.match(v.src, /-marked\.png$/);
  assert.equal(v.marks, undefined);
  writeFileSync(join(dir, 'm.json'), sidecar([]));
  assert.equal(marksOf(join(dir, 'm.json')).line, 'No visible change');
  assert.equal(marksOf(join(dir, 'missing.json')), null);
});

test('a folder with ROUTED.txt is answered in chat: out of the queue and every count, listed apart, never an answer in her name', async () => {
  const root = screens();
  writeFileSync(join(root, FIXES_DIR, 'needs-you', 'ROUTED.txt'), 'Answered in chat, 25 Nov. Routed by the coordinator.\n');
  const r = reviewsWaiting({ screens: root, review: REVIEW, remember: false });
  assert.equal(r.areas.length, 0);
  assert.deepEqual(r.routed.map((x) => [x.slug, x.label]), [['needs-you', 'Answered in chat']]);
  assert.equal(JSON.parse(readFileSync(join(root, 'progress', 'answers.json'), 'utf8')).length, 0);
});

test('a card back after her Change says Round 2 with her note, and fails when its picture is the one she asked to change', async () => {
  const root = screens();
  const dir = join(root, FIXES_DIR, 'needs-you');
  const sent = new Date(Date.now() - 60_000);
  for (const f of ['before-board-1440.png', 'after-board-1440.png', 'after-board-320.png', 'quality-before-1440.png', 'quality-after-1440.png']) utimesSync(join(dir, f), new Date(sent - 60_000), new Date(sent - 60_000));
  writeFileSync(join(root, 'progress', 'answers.json'), JSON.stringify([{ sent: sent.toISOString(), answers: { url: `/screens/${FIXES_DIR}/needs-you/`, cards: [{ title: 'Needs you', answer: 'Change', note: 'tools cut at 320' }] } }]));
  // round 1, as she saw it: remembered
  assert.equal(reviewsWaiting({ screens: root, review: REVIEW }).areas[0].answered.answer, 'Change');
  // the same bytes written again later: not a round 2, a problem
  const later = new Date(Date.now() + 1000);
  utimesSync(join(dir, 'after-board-1440.png'), later, later);
  let r = reviewsWaiting({ screens: root, review: REVIEW });
  assert.equal(r.areas.length, 0);
  assert.deepEqual(r.problems.map((p) => [p.slug, p.kind]), [['needs-you', 'same-picture']]);
  // a new picture: Round 2, her note first
  writeFileSync(join(dir, 'after-board-1440.png'), 'y');
  utimesSync(join(dir, 'after-board-1440.png'), later, later);
  r = reviewsWaiting({ screens: root, review: REVIEW });
  assert.equal(r.areas[0].round, 2);
  assert.equal(r.areas[0].line, 'Round 2, after your Change', 'her note is never quoted raw from answers.json');
  // the builder's own line, spelled right, is the one the card shows
  writeFileSync(join(dir, 'what-changed.md'), '- Round 2, after your note: the tools are cut at 320\n- tools fit\n');
  utimesSync(join(dir, 'what-changed.md'), sent, sent);
  r = reviewsWaiting({ screens: root, review: REVIEW });
  assert.equal(r.areas[0].line, 'Round 2, after your note: the tools are cut at 320');
  assert.deepEqual(r.problems, []);
});

test('what-changed.md opening "Round 2" marks the card as round 2', async () => {
  const root = screens();
  writeFileSync(join(root, FIXES_DIR, 'needs-you', 'what-changed.md'), '- Round 2, after your note: bigger\n- tools stay\n');
  assert.equal(readArea(join(root, FIXES_DIR, 'needs-you'), 'needs-you', REVIEW).round, 2);
});

test('the queue check: no two open cards for one decision, none for a decision answered or routed', async () => {
  assert.equal(slugStem('sessions-calmer'), 'sessions');
  assert.equal(slugStem('connectors-2'), 'connectors');
  assert.equal(slugStem('foundations-redo'), 'foundations');
  const open = [{ slug: 'sessions' }, { slug: 'sessions-1520' }, { slug: 'a', choice: { question: 'Which B?' } }, { slug: 'b', choice: { question: 'Which B' } }, { slug: 'drift-2' }];
  const p = queueProblems({ open, decided: [{ slug: 'drift', how: 'answered' }], routedNames: [] });
  assert.deepEqual(p.map((x) => [x.slug, x.kind]), [['sessions-1520', 'duplicate'], ['b', 'duplicate'], ['drift-2', 'decided']]);
  const html = '<section class="lead" id="answers-1055"><ul><li><span><mark>Accepted (2)</mark>: Connectors, part list in the side menu and Not again</span><span class="eff">routed</span></li><li><span>Change: Sessions</span><span class="eff">running</span></li></ul></section>';
  const names = routedOnPage(html, 'answers-1055');
  assert.deepEqual(names.map((n) => n.name), ['Connectors', 'part list in the side menu', 'Not again']);
  const q = queueProblems({ open: [{ slug: 'part-list-in-the-side-menu' }, { slug: 'sessions' }], routedNames: names });
  assert.deepEqual(q.map((x) => x.slug), ['part-list-in-the-side-menu']);
  assert.equal(nameWords('Bottom toolbar specs'), nameWords('bottom-toolbar-spec'));
});

test('a round 2 of a decision routed or answered in round 1 passes the queue check; the same decision without a Round line fails', async () => {
  const routedNames = [{ name: 'Processes on a phone', words: nameWords('Processes on a phone') }];
  assert.equal(queueProblems({ open: [{ slug: 'processes-phone-refined' }], routedNames }).length, 1);
  assert.deepEqual(queueProblems({ open: [{ slug: 'processes-phone-refined', round: 2 }], routedNames }), []);
  assert.deepEqual(queueProblems({ open: [{ slug: 'drift-2', round: 2 }], decided: [{ slug: 'drift', how: 'answered' }] }), []);
  // and a round 2 with round 1's picture never reaches the queue: it is a problem of its own
  assert.deepEqual(queueProblems({ sameAsLastRound: [{ slug: 'drift', round: 2 }] }).map((p) => p.kind), ['same-picture']);
});

test("an A/B card opens on the page's first picture, in the page's img order, not the files' alphabetical order", async () => {
  assert.deepEqual(imgOrder('<img src="./phone-after-320.png"><img src="accordion-after-1440-marked.png?v=2">'), ['phone-after-320.png', 'accordion-after-1440.png']);
  const root = screens();
  const dir = join(root, FIXES_DIR, 'on-a-phone');
  mkdirSync(dir);
  for (const f of ['accordion-after-1440.png', 'sheet-after-320.png']) writeFileSync(join(dir, f), 'x');
  writeFileSync(join(dir, 'index.html'), '<h1>On a phone</h1><section class="part"><h2>Which one?</h2><img src="sheet-after-320.png"><dl><dt>A · Bottom sheet</dt><dd>x</dd><dt>B · Tabs</dt><dd>y</dd></dl><img src="accordion-after-1440.png"></section>');
  const a = readArea(dir, 'on-a-phone', `${REVIEW}../${FIXES_DIR}/on-a-phone/`);
  assert.deepEqual(a.topics.map((t) => t.topic), ['sheet', 'accordion']);
  // without a page, the files' own order stands
  const plain = join(root, FIXES_DIR, 'needs-you');
  assert.equal(readArea(plain, 'needs-you', REVIEW).topics[0].topic, 'board');
});

test("a card's title is her words: the page's question, else its h1 line, never the folder name", async () => {
  const { fixTitle } = await import('../../app/src/pages/workModel.js');
  const root = screens();
  const dir = join(root, FIXES_DIR, 'processes-on-a-phone');
  mkdirSync(dir);
  writeFileSync(join(dir, 'index.html'), `<h1>Processes on a phone</h1>${AB.replace('Fold Toasts into BELLA Toast as a region?', 'Processes on a phone: which one?')}`);
  writeFileSync(join(dir, 'after-320.png'), 'x');
  const look = join(root, FIXES_DIR, 'status-marks');
  mkdirSync(look);
  writeFileSync(join(look, 'index.html'), '<h1>One status mark: the dot</h1><section class="part"><h2>The page, 1440</h2></section>');
  writeFileSync(join(look, 'after-1440.png'), 'x');
  const r = reviewsWaiting({ screens: root, review: REVIEW });
  const by = (s) => r.areas.find((a) => a.slug === s);
  assert.equal(fixTitle(by('processes-on-a-phone')), 'Processes on a phone: which one?');
  assert.equal(fixTitle(by('status-marks')), 'One status mark: the dot');
  assert.equal(fixTitle(by('needs-you')), 'Needs you: does it look right?', 'no page at all: the folder name is all there is');
  const m = boardModel({ board: { reviews: r, progress: { reached: true, items: [], tasks: [] }, board: { place: {}, order: {} } } });
  assert.ok(m.lanes.flatMap((l) => l.cards).some((c) => c.title === 'Processes on a phone: which one?'));
});

test('a strip card whose question does not name the thing leads with its plain name (26 Nov: a row of "Looks right?")', async () => {
  const { fixTitle } = await import('../../app/src/pages/workModel.js');
  const yesno = (question) => ({ kind: 'yesno', question, options: [], pick: null });
  assert.equal(fixTitle({ title: 'Part fixes built', heading: 'Part fixes are built in BELLA', choice: yesno('Looks right?') }), 'Part fixes built: looks right?');
  assert.equal(fixTitle({ title: 'One tools row applied', heading: 'One tools row', choice: yesno('Apply this to every page?') }), 'One tools row applied: apply this to every page?');
  // a question that already names it stands as it is
  assert.equal(fixTitle({ title: 'Storybook cleanup', heading: 'Storybook clean-up plan', choice: yesno('Start the Storybook clean-up?') }), 'Start the Storybook clean-up?');
  assert.equal(fixTitle({ title: 'Processes phone refined', choice: yesno('Processes on a phone, refined: looks right?') }), 'Processes on a phone, refined: looks right?');
  // a part name written together still names it (TabBar is the tab bar)
  assert.equal(fixTitle({ title: 'Tab bar spec', choice: yesno('TabBar: a new part, or the side menu at the bottom') }), 'TabBar: a new part, or the side menu at the bottom');
  // a proper name keeps its capital
  assert.equal(fixTitle({ title: 'Brand marks', choice: yesno('GitHub first?') }), 'Brand marks: GitHub first?');
  // a look card is its h1 line
  assert.equal(fixTitle({ title: 'Checks on github', heading: "Browser checks on GitHub's machines", choice: { kind: 'look' } }), "Browser checks on GitHub's machines");
});

test('every Needs you number reads one list: review cards, CHIP checks and pull requests together (26 Nov: 21 shown, 19 in the feed)', async () => {
  const { needsYouCards, needsYouSummary } = await import('../../app/src/pages/workModel.js');
  const { waitingOnHer } = await import('../../app/src/pages/needsYouModel.js');
  const root = screens();
  const r = reviewsWaiting({ screens: root, review: REVIEW });
  const open = r.areas.filter((a) => !a.answered).length;
  const model = boardModel({
    needs: [{ id: 'git-bella', title: 'Save BELLA to GitHub?', tone: 'attention' }],
    lanes: { prs: [{ id: 'pr-1', project: 'CHIP', number: 1, title: 'Old', lane: 'ready', updatedAt: '2026-11-26T08:00:00Z', replacedBy: 'landed' }] },
    board: { reviews: r, progress: { reached: true, items: [], tasks: [] }, board: { place: {}, order: {} } },
  });
  const cards = needsYouCards(model);
  const s = needsYouSummary(model);
  assert.equal(s.total, cards.length, 'the feed says the number the view shows');
  assert.equal(s.byKind.reviews, open, 'review folders are part of it');
  assert.equal(s.total, open + s.byKind.checks + s.byKind.pullRequests, 'and nothing else is added or left out');
  assert.ok(s.byKind.checks >= 1 && s.byKind.pullRequests >= 1, 'a CHIP check and a pull request count too');
  // the side menu reads the same list, minus what she answered here and has not sent (none here)
  const empty = { reviews: {}, reviewSent: {}, fixes: {}, fixSent: {} };
  assert.equal(waitingOnHer(cards, empty).length, s.total);
  // with one answered here, menu and the view's chip drop it together
  const one = { ...empty, fixes: { [cards[0].id]: { answer: 'Accept' } } };
  assert.equal(waitingOnHer(cards, one).length, s.total - 1);
});
