// CHIP local server: serves the app and answers POST /ask with the local
// model over the local index. Nothing here calls a paid or remote API.
import { readAudits, readAuditReport } from './lib/audits.mjs';
import { readSetupCheck, runSetupCheck } from './lib/setup-check.mjs';
import { readAuditReports } from './lib/audit-reports.mjs';
import { bellaHead, driftHistory, readDrift, readGaps } from './lib/drift.mjs';
import express from 'express';
import cors from 'cors';
import { join, resolve, relative } from 'node:path';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { ROOT, PORT, CHIP_MODEL, CHIP_EMBED_MODEL, OLLAMA_URL, NOTES_DIR } from './lib/config.mjs';
import { ask, askStream, setChipDataDeps, WEAK_SCORE } from './lib/ask.mjs';
import { landedToday } from './lib/chipdata.mjs';
import { warm } from './lib/llm.js';
import { loadIndex, buildIndex, searchDocs } from './lib/index.mjs';
import { listDocs, readDoc, saveDoc, STATUSES } from './lib/docs.mjs';
import { homedir } from 'node:os';
import { listAll } from './providers/index.mjs';
import * as host from './host/registry.js';
import { logUsage, claudeToday, usageWeek } from './lib/usage.mjs';
import { CHIP_CLAUDE_DAILY, BELLA_DIR } from './lib/config.mjs';
import * as bellaWork from './lib/bella-work.mjs';
import { barState, barStream, barImg } from './lib/bar.mjs';
import { readVisibility, setVisibility, compare } from './lib/atlas-extras.mjs';
import { specOf, figmaLint, readBaseline, runBaseline } from './lib/spec-lint.mjs';
import { attachTerminal, repoList } from './lib/term.mjs';
import { BASE as checksBase, gateLog, listChecks, readResult, refreshIfStale, runCheck } from './lib/checks.mjs';
import { accept, fixableChecks, keep, readActions, reviewCard, reviewImage, undo, waitingChecks } from './lib/review.mjs';
import { closedLoops, plannedFixes, recurring } from './lib/not-again.mjs';
import { fixesRoutes, readFixes } from './lib/fixes.mjs';
import { needsYou, refStamp, reposOf } from './lib/needs.mjs';
import { githubRoutes } from './lib/github-actions.mjs';
import { dropBoardCache, warmBoard, workBoardLive } from './lib/progress-live.mjs';
import { reviewsWaiting } from './lib/review-fixes.mjs';
import { reviewRoutes } from './lib/review-serve.mjs';
import { dropLanesCache, prDetail, replacedPrs, saveBoard, saveIdea, sessionTasks, workLanes } from './lib/lanes.mjs';
import { claudeReady, gateReady, getRun, keepRun, listRuns, runClock, startRun, stopRun, undoRun, closeRun, runPlan } from './lib/runs.mjs';
import { declaredPairs, decideGap, gapFixes, gapReport } from './lib/gaps.mjs';
import { historyRecord, historyPicture, readyHistory, searchHistory } from './lib/history.mjs';
import { ciReadAt, ciRuns, warmCi, systemMap } from './lib/map.mjs';
import { notionState, saveNotionToken } from './lib/connections.mjs';
import { readSource, sourceList } from './lib/sources.mjs';
import { figmaKeyState, saveFigmaKey, saveFigmaToken, testFigma } from './lib/figma-key.mjs';
import { QUESTION_REFUSED } from '../app/src/runRules.js';
import { projectDetail, projectList, projectsSummary, saveNote, startDev, stopDev, workRepos } from './lib/projects.mjs';
import { newRoutes } from './lib/new-routes.mjs';
import { startJobs } from './lib/starts.mjs';
import { appOrigins, noFraming, onlyChip } from './lib/origin.mjs';
import { clientGate, clientRoutes, keepOut, keepOutReason } from './lib/client-routes.mjs';
import { openrouterRoutes, quietBadBody } from './lib/openrouter-settings.mjs';
import { runModels } from './lib/run-models.mjs';
import { plainError } from './lib/plain-error.mjs';
import { menuOf } from './lib/model-router.mjs';
import { createSystemDocs, mountSystemDocs } from './lib/system-docs.mjs';
import { playMap, playPages, playTarget, startPlayProxy, PROXY } from './lib/play.mjs';
import { playShot, shotUrl, shotWidth } from './lib/play-shot.mjs';
import { folderPath } from './lib/folders.mjs';

const app = express();
// Only CHIP's own page may read this server, /ask included (product inspection
// 12 Nov, station 8): the guard refuses other sites, CORS names CHIP's origins only.
const APP_ORIGINS = appOrigins(PORT);
// The review pictures and pages, and POST /answers, from CHIP itself. Their scripts run on an address of their own
// (review.localhost), which `site` answers whole, so it comes before everything of CHIP's.
const review = reviewRoutes({ origins: APP_ORIGINS, port: PORT, changed: () => dropBoardCache(), linked: [join(folderPath('theme'), 'tokens', 'bella.css')], refuse: keepOutReason });
app.use(review.site);
app.use(noFraming);
app.use(onlyChip(APP_ORIGINS));
app.use(cors({ origin: [...APP_ORIGINS], credentials: false }));
// before every data route: a request for a client other than BELLA is answered here (lib/client-routes.mjs)
app.use(clientGate({ origins: APP_ORIGINS }));
// before the JSON reader: /answers and /clients have their own limits
app.use(review.own);
app.use(clientRoutes({ origins: APP_ORIGINS }));
app.use(express.json());
app.use(quietBadBody);
// nothing below keeps or sends a private client's name or folder
app.use(keepOut());

// The built app (npm run app:build) at /, real BELLA data at /data. The old
// static bridge is archived in docs/archive/chip-bridge-v0.
// CHIP_DIST: a test server serves its own build, so :3160's pages never change under her
app.use(express.static(process.env.CHIP_DIST || join(ROOT, 'app/dist')));
// every read of BELLA's snapshot first checks it is still BELLA's HEAD; a moved HEAD re-syncs it in the background
app.use('/data', (req, res, next) => (bellaWork.keepBellaFresh(), next()), express.static(join(ROOT, 'data'), { index: false }));

// The Bar: lane state, SSE stream, and image proxy.
app.get('/bar/state', barState);
app.get('/bar/stream', barStream);
app.get('/bar/img', barImg);

app.get('/health', (_req, res) => {
  const index = loadIndex();
  res.json({ ok: true, model: CHIP_MODEL, embedModel: CHIP_EMBED_MODEL, ollama: OLLAMA_URL,
    chunks: index ? index.chunks.length : 0, indexedAt: index ? index.builtAt : null });
});

// Contract: { message, sessionId, page? } -> { reply, sessionId, sources: [{ n, title, url | path, passage, score }] }
// or, when the best match is weak, { weak: true, closest: [the 3 nearest sources] } with no model call.
// page is what the user is looking at ("Atlas · Button").
// With { stream: true }: NDJSON lines, { type: 'sources' } then { type: 'token', text }
// pieces, then { type: 'done', reply, sessionId, sources } (or { type: 'error' }).
app.post('/ask', async (req, res) => {
  const { message, sessionId, stream } = req.body || {};
  const page = typeof req.body?.page === 'string' ? req.body.page.slice(0, 120) : undefined;
  // who answers: 'local:<model>' or 'claude'; route says why ("Auto → Claude · asked for a review")
  const providerId = typeof req.body?.provider === 'string' ? req.body.provider.slice(0, 80) : undefined;
  const route = typeof req.body?.route === 'string' ? req.body.route.slice(0, 160) : null;
  const auto = req.body?.auto === true;
  const includePrivate = req.body?.includePrivate === true;
  // scope 'data': the Work panel's Ask BELLA answers from CHIP's measured data, never from documents
  const scope = req.body?.scope === 'data' ? 'data' : undefined;
  const override = req.body?.override;
  if (override && typeof override.autoChose === 'string' && typeof override.chose === 'string') {
    logUsage({ type: 'override', autoChose: override.autoChose.slice(0, 80), chose: override.chose.slice(0, 80), page });
  }
  if (!message || typeof message !== 'string' || !message.trim()) {
    return res.status(400).json({ error: 'message is required' });
  }
  if (stream) {
    res.setHeader('content-type', 'application/x-ndjson; charset=utf-8');
    res.setHeader('cache-control', 'no-cache');
    try {
      const t0 = Date.now();
      // record: what the page is asking about, used as a source ({ id, title, text }, capped)
      const r = req.body?.record;
      const record = r && typeof r.text === 'string' ? { id: String(r.id ?? '').slice(0, 80), title: String(r.title ?? 'This record').slice(0, 200), text: r.text.slice(0, 4000) } : null;
      for await (const ev of askStream(message.trim(), sessionId, page, { provider: providerId, includePrivate, record, scope })) {
        res.write(JSON.stringify(ev) + '\n');
        // route: where the answer was made; why: the router's reason
        if (ev.type === 'done') logUsage({ type: 'ask', route: ev.place === 'cloud' ? 'cloud' : 'local', provider: ev.provider, model: ev.model, prompt: ev.tokens.prompt, output: ev.tokens.output, ms: Date.now() - t0, asked: providerId ?? 'local', why: route, auto, page });
        if (ev.type === 'weak') logUsage({ type: 'ask', route: 'local', provider: 'none', model: null, prompt: 0, output: 0, ms: Date.now() - t0, asked: providerId ?? 'local', why: route, auto, page, weak: true });
      }
    } catch (err) {
      // three plain lines for the page; the raw error stays in this log (server/lib/plain-error.mjs)
      const plain = plainError(err, { where: 'ask' });
      res.write(JSON.stringify({ type: 'error', error: plain.text, plain }) + '\n');
    }
    return res.end();
  }
  try {
    res.json(await ask(message.trim(), sessionId, page));
  } catch (err) {
    const plain = plainError(err, { where: 'ask' });
    res.status(502).json({ error: plain.text, plain });
  }
});

// GET /usage: the week's ledger summary (Health's Usage card, OBI's /usage).
// POST /usage logs an answer made in the page from BELLA data (no model).
app.get('/usage', (_req, res) => res.json(usageWeek()));
app.post('/usage', (req, res) => {
  const origin = req.get('origin');
  if (!origin || !APP_ORIGINS.has(origin)) return res.status(403).json({ error: 'origin not allowed' });
  const { kind, ms, page } = req.body ?? {};
  if (kind !== 'data') return res.status(400).json({ error: 'kind must be data' });
  logUsage({ type: 'data', route: 'data', provider: 'data', model: null, prompt: 0, output: 0, ms: Number.isFinite(ms) ? Math.round(ms) : null, page: typeof page === 'string' ? page.slice(0, 120) : undefined });
  res.status(204).end();
});

// GET /models: what OBI can pick, and today's Claude budget for Auto.
app.get('/models', async (_req, res) => {
  const models = await listAll();
  const budget = { used: claudeToday(), limit: CHIP_CLAUDE_DAILY };
  // `models` and `budget` as before; `menu` is what the Work panel's model picker shows (groups, cost notes, availability in words)
  res.json({ models, budget, menu: menuOf(models, budget) });
});

// The host: MCP servers and CLI tools behind one registry (docs/host.md).
// GET /host lists servers and status; POST /host/test connects one; POST
// /host/call runs a tool through the guard (a write returns a preview and
// waits); POST /host/confirm or /host/cancel settles a pending write.
// A browser always sends Origin on a POST, so a POST without one, or from
// another site, is refused. A GET from another site carries Origin too.
const sameApp = (req, res, { post = true } = {}) => {
  const origin = req.get('origin');
  if (origin ? !APP_ORIGINS.has(origin) : post) {
    res.status(403).json({ error: 'origin not allowed' });
    return false;
  }
  return true;
};
const session = (req) => String(req.get('x-chip-session') ?? '').slice(0, 64) || null;
app.get('/figma-key', (req, res) => {
  if (!sameApp(req, res, { post: false })) return;
  res.json(figmaKeyState());
});
app.post('/figma-key', (req, res) => {
  if (!sameApp(req, res)) return;
  try {
    res.json(saveFigmaKey(req.body?.link));
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});
// The token goes in server/.env and nowhere else: never echoed back, logged or put in an address
app.post('/figma-token', (req, res) => {
  if (!sameApp(req, res)) return;
  try {
    res.json(saveFigmaToken(req.body?.token));
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});
// Notion: the same shape as Figma's token. The secret goes in server/.env only; the page learns that it is set and the day.
app.get('/notion-token', (req, res) => {
  if (!sameApp(req, res, { post: false })) return;
  res.json(notionState());
});
app.post('/notion-token', (req, res) => {
  if (!sameApp(req, res)) return;
  try {
    res.json(saveNotionToken(req.body?.token));
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});
// The real sources behind CHIP's reasons: who, what, when, and the text CHIP can show (lib/sources.mjs)
app.get('/sources', (req, res) => {
  if (!sameApp(req, res, { post: false })) return;
  res.json({ sources: sourceList() });
});
app.get('/sources/:id', async (req, res) => {
  if (!sameApp(req, res, { post: false })) return;
  const s = await readSource(req.params.id, { heading: req.query.heading });
  if (!s) return res.status(404).json({ error: 'No such source' });
  res.json(s);
});
app.post('/figma-test', async (req, res) => {
  if (!sameApp(req, res)) return;
  try {
    res.json(await testFigma());
  } catch {
    res.status(502).json({ ok: false, says: 'CHIP could not reach Figma. Check the connection and try again.' });
  }
});
app.get('/host', (req, res) => {
  if (!sameApp(req, res, { post: false })) return;
  const servers = host.servers();
  res.json({ servers, figma: host.figmaSummary(servers), counts: host.connectorCounts(servers) });
});
// Refresh: every connector that is on, tested again
app.post('/host/test-all', async (req, res) => {
  if (!sameApp(req, res)) return;
  const servers = await host.testAll();
  res.json({ servers, figma: host.figmaSummary(servers), counts: host.connectorCounts(servers) });
});
app.post('/host/enable', (req, res) => {
  if (!sameApp(req, res)) return;
  try {
    res.json(host.setEnabled(String(req.body?.server ?? ''), req.body?.enabled !== false));
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});
app.post('/host/test', async (req, res) => {
  if (!sameApp(req, res)) return;
  try {
    res.json(await host.test(String(req.body?.server ?? '')));
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});
app.post('/host/call', async (req, res) => {
  if (!sameApp(req, res)) return;
  const { server, tool, args, purpose } = req.body ?? {};
  try {
    res.json(await host.call({ server: String(server ?? ''), tool: String(tool ?? ''), args: args ?? {}, purpose: typeof purpose === 'string' ? purpose.slice(0, 200) : null, session: session(req) }));
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});
app.post('/host/confirm', async (req, res) => {
  if (!sameApp(req, res)) return;
  try {
    res.json(await host.confirm(String(req.body?.id ?? ''), session(req)));
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});
app.post('/host/cancel', (req, res) => {
  if (!sameApp(req, res)) return;
  res.json(host.cancel(String(req.body?.id ?? ''), session(req)));
});

// Atlas v4: visibility (simulated roles), How others do it, the component's
// Documentation and History from BELLA, and the guarded review flow.
const bellaComponent = (id) => JSON.parse(readFileSync(join(ROOT, 'data/bella.json'), 'utf8')).components.find((c) => c.id === id);
const fail = (res, e) => res.status(400).json({ error: e.message });
app.get('/visibility', (req, res) => res.json(readVisibility()));
app.put('/visibility', (req, res) => {
  if (!sameApp(req, res)) return;
  try {
    res.json(setVisibility(req.body ?? {}));
  } catch (e) {
    fail(res, e);
  }
});
app.get('/compare/:id', async (req, res) => {
  const c = bellaComponent(String(req.params.id));
  if (!c) return res.status(404).json({ error: 'No such component' });
  res.json(await compare(c));
});
app.get('/bella-doc/:id', (req, res) => {
  try {
    res.json(bellaWork.readDoc(String(req.params.id)));
  } catch (e) {
    fail(res, e);
  }
});
app.post('/bella-doc/:id/propose', (req, res) => {
  if (!sameApp(req, res)) return;
  try {
    res.json(bellaWork.propose(String(req.params.id), req.body ?? {}));
  } catch (e) {
    fail(res, e);
  }
});
app.get('/bella-doc-job/:job', (req, res) => res.json(bellaWork.jobOf(String(req.params.job)) ?? { error: 'No such job' }));
app.post('/bella-doc-discard', (req, res) => {
  if (!sameApp(req, res)) return;
  try {
    res.json(bellaWork.discard(String(req.body?.branch ?? '')));
  } catch (e) {
    fail(res, e);
  }
});
app.get('/bella-spec/:id', (req, res) => {
  const c = bellaComponent(String(req.params.id));
  if (!c) return res.status(404).json({ error: 'No such component' });
  res.json(specOf(c));
});
app.get('/figma-lint/:id', async (req, res) => {
  const c = bellaComponent(String(req.params.id));
  if (!c) return res.status(404).json({ error: 'No such component' });
  const props = specOf(c).props?.map((p) => p.name) ?? c.props ?? [];
  res.json(await figmaLint(c, { refresh: req.query.refresh === '1', codeProps: props }));
});
// Compare with Figma for every component: the baseline the Connectors page shows
const propsOf = (c) => specOf(c).props?.map((p) => p.name) ?? c.props ?? [];
// a page that reads again (focus, every minute) must never get a browser-cached answer, so no read is kept by the browser
app.use((req, res, next) => {
  if (req.method === 'GET') res.set('Cache-Control', 'no-store');
  next();
});
app.get('/figma-baseline', (_req, res) => res.json(readBaseline()));
// Drift from Figma read from BELLA's specs (each lists its own Figma vs code mismatches): no Figma key needed
app.get('/drift', (_req, res) => {
  const d = readDrift();
  res.json({ ...d, history: driftHistory(d, bellaHead()) });
});
// Audits: the latest saved report of each audit (docs/reference/audit/<date>/), read only
app.get('/audits', (_req, res) => res.json(readAudits()));
// The setup check: each link of her setup, PASS or FAIL, from its last run; Refresh (?fresh=1) runs it again (its checks only read)
app.get('/setup-check', async (req, res) => res.json(req.query.fresh ? await runSetupCheck() : readSetupCheck()));
// The full report of all audits (benchmark runs, readiness score, every audit's history), read from the saved files
app.get('/audit-reports', (_req, res) => res.json(readAuditReports({ runs: listRuns() })));
app.get('/audits/:id/report', (req, res) => {
  const text = readAuditReport(String(req.params.id), req.query.day ? String(req.query.day) : undefined);
  if (text == null) return res.status(404).type('text/plain').send('No saved report');
  res.type('text/plain; charset=utf-8').send(text);
});
// Gaps: what BELLA can't do yet (parts with a spec but no code, and AGENTS.md's "Not in BELLA yet")
app.get('/bella-gaps', (_req, res) => res.json(readGaps()));
app.post('/figma-baseline/run', (req, res) => {
  if (!sameApp(req, res)) return;
  res.json(runBaseline(propsOf));
});
app.get('/bella-history/:id', (req, res) => {
  try {
    res.json(bellaWork.history(String(req.params.id)));
  } catch (e) {
    fail(res, e);
  }
});
app.get('/bella-baseline', (req, res) => {
  try {
    res.type('png').send(bellaWork.baseline(String(req.query.rev ?? ''), String(req.query.path ?? '')));
  } catch (e) {
    res.status(404).end();
  }
});

// GET /search?q=<text>&k=<1..20>: the library search, no model call.
// -> { query, top, weak, indexedAt, results: [{ title, url | path, passage, score, strength }] }
// One result per page. weak is true when the best match is under WEAK_SCORE
// (the same line OBI uses before it refuses to answer): the page says so
// instead of presenting the closest pages as answers. strength per result:
// weak under that line, loose more than LOOSE_GAP below the best match
// (measured 3 Nov: off-topic second hits sat 0.10 to 0.13 under the top).
const LOOSE_GAP = 0.1;
const strengthOf = (score, top) => (score < WEAK_SCORE ? 'weak' : score < top - LOOSE_GAP ? 'loose' : 'strong');
const passageFor = (text, query) => {
  // plain text: no heading marks, bold or link syntax in a passage
  const t = text.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/^#+\s*/gm, '').replace(/\*\*|__/g, '').replace(/\s+/g, ' ').trim();
  const words = query.toLowerCase().split(/[^a-z0-9-]+/).filter((w) => w.length > 3);
  const at = words.map((w) => t.toLowerCase().indexOf(w)).filter((i) => i >= 0).sort((a, b) => a - b)[0] ?? 0;
  const start = Math.max(0, at - 80);
  const cut = t.slice(start, start + 320);
  return (start > 0 ? '…' + cut.replace(/^\S*\s/, '') : cut).replace(/\s+\S*$/, '') + (start + 320 < t.length ? '…' : '');
};
app.get('/search', async (req, res) => {
  const query = String(req.query.q ?? '').trim().slice(0, 300);
  if (!query) return res.status(400).json({ error: 'q is required' });
  const k = Math.min(20, Math.max(1, Number(req.query.k) || 8));
  try {
    const hits = await searchDocs(query, k);
    const top = hits[0]?.score ?? 0;
    res.json({
      query, top: +top.toFixed(3), weak: top < WEAK_SCORE, indexedAt: loadIndex()?.builtAt ?? null,
      results: hits.map((c) => ({ title: c.title, ...(c.url ? { url: c.url } : {}), path: c.path, passage: passageFor(c.text, query), score: +c.score.toFixed(3), strength: strengthOf(c.score, top) })),
    });
  } catch (err) {
    errorOut(res, err, 502);
  }
});

// GET /docs: every indexed source once, { title, path | url }, for the jump palette.
app.get('/docs', (_req, res) => {
  const index = loadIndex();
  const seen = new Map();
  for (const c of index?.chunks ?? []) {
    const key = c.url || c.path;
    if (!seen.has(key)) seen.set(key, c.url ? { title: c.title, url: c.url } : { title: c.title, path: c.path });
  }
  res.json([...seen.values()]);
});

// System > Docs and each part's Contract: BELLA's docs and specs and CHIP's own docs, read only, from an allow-list of folders.
mountSystemDocs(app, createSystemDocs({ roots: { theme: folderPath('theme'), chip: ROOT, chipMain: folderPath('chipMain'), parts: BELLA_DIR } }));

// OBI Docs (docs/host.md has the host; this is the notes folder):
// GET /obi-docs lists, GET /obi-docs/:id reads, POST /obi-docs creates,
// PUT /obi-docs/:id updates. A save re-indexes in the background.
let reindexing = null, reindexAgain = false;
function reindexSoon() {
  // chip sync rebuilds the index itself; run again after it, not alongside
  if (reindexing || running === 'sync') return void (reindexAgain = true);
  reindexing = buildIndex({ log: () => {} })
    .catch((e) => console.error('[CHIP] re-index failed:', e.message))
    .finally(() => {
      reindexing = null;
      if (reindexAgain) {
        reindexAgain = false;
        reindexSoon();
      }
    });
}
app.get('/obi-docs', (req, res) => {
  if (!sameApp(req, res, { post: false })) return;
  res.json({ docs: listDocs(), statuses: STATUSES, folder: NOTES_DIR.replace(homedir(), '~') });
});
app.get('/obi-docs/:id', (req, res) => {
  if (!sameApp(req, res, { post: false })) return;
  const d = readDoc(String(req.params.id));
  return d ? res.json(d) : res.status(404).json({ error: 'No doc with that id.' });
});
const saveRoute = (req, res, id) => {
  if (!sameApp(req, res)) return;
  const { title, tags, status, kind, body, localOnly } = req.body ?? {};
  try {
    const d = saveDoc({ id, title: String(title ?? ''), tags, status, kind: typeof kind === 'string' ? kind.slice(0, 20) : 'note', body: String(body ?? ''), localOnly: localOnly === true });
    reindexSoon();
    res.status(id ? 200 : 201).json(d);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
};
app.post('/obi-docs', (req, res) => saveRoute(req, res, null));
app.put('/obi-docs/:id', (req, res) => saveRoute(req, res, String(req.params.id)));

// GET /source?path=<indexed path>: the text of one source, so a citation can
// open it. Only paths that are in the search index; nothing else on disk.
// a web doc (Notion) in the index: its indexed passages, in order, for Find's sheet
app.get('/source/web', (req, res) => {
  const url = String(req.query.url || '');
  const chunks = (loadIndex()?.chunks ?? []).filter((c) => c.url === url);
  if (!chunks.length) return res.status(404).type('text/plain').send('Not an indexed source.');
  res.type('text/plain; charset=utf-8').send(chunks.map((c) => c.text).join('\n\n'));
});
app.get('/source', (req, res) => {
  const index = loadIndex();
  const path = String(req.query.path || '');
  const known = index && index.chunks.some((c) => c.path === path);
  // obi-notes/<file> lives in the notes folder, outside the repo
  const base = path.startsWith('obi-notes/') ? NOTES_DIR : ROOT;
  const file = resolve(base, path.startsWith('obi-notes/') ? path.slice('obi-notes/'.length) : path);
  if (!known || relative(base, file).startsWith('..') || !existsSync(file)) return res.status(404).type('text/plain').send('Not an indexed source.');
  res.type('text/plain; charset=utf-8').send(readFileSync(file, 'utf8'));
});

// Component notes saved from OBI answers: data/notes.json (local, gitignored).
// GET /notes -> [{ component, text, question, at }]; POST /notes adds one.
const NOTES = join(ROOT, 'data/notes.json');
const readNotes = () => {
  try {
    return JSON.parse(readFileSync(NOTES, 'utf8'));
  } catch {
    return [];
  }
};
app.get('/notes', (_req, res) => res.json(readNotes()));
app.post('/notes', (req, res) => {
  const origin = req.get('origin');
  if (origin && !APP_ORIGINS.has(origin)) return res.status(403).json({ error: 'origin not allowed' });
  const { component, text, question } = req.body || {};
  if (typeof component !== 'string' || !/^[A-Za-z]{1,40}$/.test(component) || typeof text !== 'string' || !text.trim()) {
    return res.status(400).json({ error: 'component (a BELLA component name) and text are required' });
  }
  const note = { component, text: text.trim().slice(0, 4000), question: typeof question === 'string' ? question.slice(0, 500) : null, at: new Date().toISOString() };
  writeFileSync(NOTES, JSON.stringify([...readNotes(), note], null, 2) + '\n');
  res.status(201).json(note);
});

// POST /cmd runs one of the four chip commands and streams its output as
// plain text, ending with "[exit N]". Only these four, as an argv to node
// bin/chip.mjs: no shell, no other programs. One at a time. A page on another
// origin can't drive it (the browser sends its Origin; anything not this
// app's is refused). Contract: { cmd: 'ask'|'sync'|'audit'|'status', question? }
const COMMANDS = new Set(['ask', 'sync', 'audit', 'status']);
const CMD_TIMEOUT_MS = 10 * 60 * 1000;
let running = null;

app.post('/cmd', (req, res) => {
  const origin = req.get('origin');
  if (origin && !APP_ORIGINS.has(origin)) return res.status(403).json({ error: 'origin not allowed' });
  const { cmd, question } = req.body || {};
  if (!COMMANDS.has(cmd)) return res.status(400).json({ error: 'cmd must be one of ask, sync, audit, status' });
  const argv = [join(ROOT, 'bin/chip.mjs'), cmd];
  if (cmd === 'ask') {
    if (typeof question !== 'string' || !question.trim()) return res.status(400).json({ error: 'question is required for ask' });
    argv.push(question.trim().slice(0, 2000));
  }
  if (running) return res.status(409).json({ error: `chip ${running} is still running` });

  running = cmd;
  const t0 = Date.now();
  const child = spawn(process.execPath, argv, { cwd: ROOT, shell: false, env: { ...process.env, NO_COLOR: '1' } });
  const timer = setTimeout(() => child.kill('SIGTERM'), CMD_TIMEOUT_MS);
  res.setHeader('content-type', 'text/plain; charset=utf-8');
  res.setHeader('cache-control', 'no-cache');
  res.setHeader('x-content-type-options', 'nosniff');
  child.stdout.on('data', (d) => res.write(d));
  child.stderr.on('data', (d) => res.write(d));
  child.on('error', (err) => res.write(`chip: ${err.message}\n`));
  child.on('close', (code, signal) => {
    clearTimeout(timer);
    const was = running;
    running = null;
    if (was === 'sync' && reindexAgain) {
      reindexAgain = false;
      reindexSoon();
    }
    logUsage({ type: 'tool', route: 'tool', server: 'chip', tool: cmd, purpose: `chip ${cmd} from OBI`, ms: Date.now() - t0, ok: code === 0 });
    res.end(`\n[exit ${code ?? signal}]\n`);
  });
  // the page went away: stop the command rather than run it unseen
  res.on('close', () => {
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGTERM');
  });
});

// Checks, review cards, Needs you, History and the system map (phase 6 G, H,
// I, 3 Nov late). Reads are open to the page; anything that writes to BELLA
// (run a check, Accept, Undo) must come from CHIP's own page.
const errorOut = (res, e, code = 400) => {
  const plain = plainError(e, { where: res.req?.path });
  res.status(code).json({ error: plain.text, plain });
};
app.get('/checks', (_req, res) => {
  const rerun = refreshIfStale();
  // the gate's recorded runs for Health's Gate runs view: CHIP's logged gate checks and GitHub's CI runs, never re-run
  res.json({ ...listChecks({ waiting: waitingChecks(), fixable: fixableChecks() }), rerun, log: gateLog(), ci: ciRuns(), ciAt: ciReadAt() });
});
// Not again: what keeps coming back (14 days, ranked) and the permanent fixes that were kept, from the logs CHIP keeps
app.get('/not-again/recurring', (_req, res) => {
  const log = gateLog();
  res.json({ at: new Date().toISOString(), recurring: recurring(log), loops: closedLoops(log, readFixes()), planned: plannedFixes(readFixes()) });
});
app.post('/checks/:id/run', (req, res) => {
  if (!sameApp(req, res)) return;
  try {
    res.json(runCheck(String(req.params.id)));
  } catch (e) {
    errorOut(res, e);
  }
});
app.get('/review/:check', (req, res) => {
  try {
    res.json(reviewCard(String(req.params.check)));
  } catch (e) {
    errorOut(res, e, 500);
  }
});
app.post('/review/:check/accept', async (req, res) => {
  if (!sameApp(req, res)) return;
  try {
    res.json(await accept(String(req.params.check), { baselines: req.body?.baselines ?? [] }));
  } catch (e) {
    errorOut(res, e);
  }
});
app.post('/review/:check/undo', (req, res) => {
  if (!sameApp(req, res)) return;
  try {
    res.json(undo(String(req.params.check)));
  } catch (e) {
    errorOut(res, e);
  }
});
app.post('/review/:check/keep', (req, res) => {
  if (!sameApp(req, res)) return;
  try {
    res.json(keep(String(req.params.check)));
  } catch (e) {
    errorOut(res, e);
  }
});
// Runs: a brief handed to Claude Code headless, reported back as an outcome
// base: today's BELLA branch, so a card can say when a run started from another one (data check, 22 Nov)
// Work's Agent, Gate and Ready lanes beyond CHIP's runs: open PRs by their CI, sessions at work (read only)
app.get('/work/lanes', async (_req, res) => res.json(await workLanes()));
// what waits on her look, read live from the review folders (24 Nov: everything waiting for her look is in Needs you)
// the queue check runs on every load (25 Nov: "it keeps showing me the same things over and over"): duplicates, decided or
// routed decisions and a round 2 with round 1's picture are printed by folder, once per change of the list
let queueSaid = '';
// needsYou (26 Nov: the app said 21 while this listed 19 open folders): the number the app shows, from the same list the side
// menu and the review view read (workModel.js needsYouSummary), with what it is made of; areas and pages stay the folders
app.get('/needs/reviews', async (_req, res) => {
  try {
    const r = reviewsWaiting();
    const said = r.problems.map((p) => `${p.slug}: ${p.why}`).join('\n');
    if (said && said !== queueSaid) console.warn(`Needs you queue: ${r.problems.length} card(s) should not be shown\n${said}`);
    queueSaid = said;
    let needsYou = null;
    try {
      const { needsYouSummary } = await import('../app/src/pages/workModel.js');
      const model = await Promise.race([boardNow(), new Promise((ok) => setTimeout(() => ok(null), 10000))]);
      if (model) needsYou = { ...needsYouSummary(model), note: 'Before any answer marked and not sent in the browser; the app drops those at once.' };
    } catch {}
    res.json({ ...r, needsYou });
  } catch (e) {
    errorOut(res, e);
  }
});
// one pull request, read inside CHIP: what it changes in plain words, its picture, how big (Needs you decisions, 24 Nov)
app.get('/work/pr', (req, res) => {
  try {
    res.json(prDetail(String(req.query.project ?? ''), String(req.query.number ?? '')));
  } catch (e) {
    errorOut(res, e, 404);
  }
});
// the bell's "Landed today": commits on chip/whole and chip/parts-dev since midnight, read only
app.get('/work/landed', (_req, res) => {
  try {
    res.json({ landed: landedToday(), at: new Date().toISOString() });
  } catch (e) {
    errorOut(res, e, 500);
  }
});
// the board in her Notion lanes: sessions and their steps, the progress board, components that need work, her order
// her Claude sessions only (24 Nov): the header light, the Sessions panel and the bell read this every 15 s, so it is the
// session records alone (about half a second warm), kept 10 s; the whole live board (/work/board) takes seconds
let sessionsMemo = null;
app.get('/work/sessions', (_req, res) => {
  try {
    if (!sessionsMemo || Date.now() - sessionsMemo.t > 10_000) {
      const projects = workRepos();
      sessionsMemo = { t: Date.now(), body: { sessions: sessionTasks(projects), at: new Date().toISOString() } };
    }
    res.json(sessionsMemo.body);
  } catch (e) {
    errorOut(res, e);
  }
});
app.get('/work/board', async (_req, res) => {
  try {
    bellaWork.keepBellaFresh(); // the components that need work are read from the BELLA snapshot: re-sync it when BELLA moved
    res.json(await workBoardLive());
  } catch (e) {
    errorOut(res, e);
  }
});
// where she put a card and in what order (and paused), kept between visits; agents read it from GET /work/board
app.post('/work/board', (req, res) => {
  if (!sameApp(req, res)) return;
  try {
    const saved = { board: saveBoard({ id: req.body?.id, lane: req.body?.lane ?? null, before: req.body?.before ?? null, paused: req.body?.paused === true }) };
    dropBoardCache();
    res.json(saved);
  } catch (e) {
    errorOut(res, e);
  }
});
// a plan from Talk she put off (Later): a card in Next, its brief kept for when she starts it
app.post('/work/ideas', (req, res) => {
  if (!sameApp(req, res)) return;
  try {
    const idea = saveIdea({ title: req.body?.title, brief: req.body?.brief, lane: req.body?.lane ?? 'next' });
    dropBoardCache();
    res.json(idea);
  } catch (e) {
    if (e.message === QUESTION_REFUSED) return res.status(409).json({ error: e.message, refused: true });
    errorOut(res, e);
  }
});
app.get('/runs', (_req, res) => res.json({ runs: listRuns(), base: checksBase, clock: runClock() }));
app.get('/runs/ready', (_req, res) => res.json(claudeReady()));
// what a run does, step by step, for every plan a page shows (Talk)
app.get('/runs/plan', (_req, res) => res.json(runPlan()));
// Gate ready: the gate's harness checked without the model. GET is the quick check (read only); POST with
// { deep: true } also runs an empty commit through the full gate in a throwaway worktree (minutes, never pushes).
app.get('/runs/gate-ready', async (_req, res) => res.json(await gateReady()));
app.post('/runs/gate-ready', async (req, res) => {
  if (!sameApp(req, res)) return;
  res.json(await gateReady({ deep: req.body?.deep === true }));
});
// the models a run's plan may use, with CHIP's pick; ?after=<model> offers another one than the one that failed
app.get('/runs/models', async (req, res) => res.json(await runModels({ runs: listRuns(), after: typeof req.query.after === 'string' ? req.query.after.slice(0, 80) : null })));
app.get('/runs/:id', (req, res) => {
  const r = getRun(String(req.params.id));
  r ? res.json(r) : res.status(404).json({ error: 'No such run (runs are kept until CHIP restarts)' });
});
app.post('/runs', async (req, res) => {
  if (!sameApp(req, res)) return;
  try {
    res.json(await startRun({ approved: req.body?.approved === true, brief: req.body?.brief, title: typeof req.body?.title === 'string' ? req.body.title.slice(0, 120) : null, from: typeof req.body?.from === 'string' ? req.body.from.slice(0, 60) : null, again: typeof req.body?.again === 'string' ? req.body.again.slice(0, 40) : null, model: typeof req.body?.model === 'string' ? req.body.model.slice(0, 80) : 'claude' }));
  } catch (e) {
    // a start CHIP refuses says why in its own words, with where to go (never the plain-error fallback)
    if (e.refusal) return res.status(409).json({ error: e.message, refused: true, settled: e.settled, open: e.open });
    errorOut(res, e);
  }
});
for (const [verb, fn] of [['stop', stopRun], ['keep', keepRun], ['undo', undoRun], ['close', closeRun]]) {
  app.post(`/runs/:id/${verb}`, (req, res) => {
    if (!sameApp(req, res)) return;
    try {
      res.json(fn(String(req.params.id)));
    } catch (e) {
      errorOut(res, e);
    }
  });
}
app.get('/review-img/:dir/:file', (req, res) => {
  try {
    res.type('png').send(reviewImage(String(req.params.dir), String(req.params.file)));
  } catch {
    res.status(404).end();
  }
});
// Reads that walk git across the repos (/needs, /projects, /map) take 0.3 to
// 0.9 s, and /needs blocks the server while it runs. A page gets the last
// answer at once; a fresh read follows 2 s later, after the page's own burst
// of requests, at most every 30 seconds. ?fresh=1 ("Check again") waits for a new one.
// Each is read once at start, so no page opens on a loading state (19 Nov
// audit: 1 to 5 s of loading on Work, Components, Connectors and History).
const kept = new Map(); // key -> { value, at, running }
function keptRead(key, fn, { fresh = false } = {}) {
  const k = kept.get(key) ?? {};
  kept.set(key, k);
  const refresh = () =>
    (k.running ??= Promise.resolve()
      .then(fn)
      .then((v) => {
        k.value = v;
        k.at = Date.now();
        return v;
      })
      .finally(() => {
        k.running = null;
      }));
  if (fresh || !('value' in k)) return refresh();
  if (Date.now() - k.at > 30_000 && !k.queued) {
    k.queued = setTimeout(() => {
      k.queued = null;
      refresh().catch(() => {});
    }, 2000);
  }
  return Promise.resolve(k.value);
}
const READS = { needs: () => ((needsStamp = refStamp()), needsYou()), projects: async () => ({ projects: await projectsSummary() }), map: () => systemMap() };
// the kept Needs you is out of date the moment a ref moves (a push or an update, from CHIP or not): read it again at once,
// so a "Save to GitHub" card never shows after its changes are there, not even on the first load after
let needsStamp = null;
function needsRead(opts) {
  if (needsStamp !== null && refStamp() !== needsStamp) kept.delete('needs');
  return keptRead('needs', READS.needs, opts);
}
const isFresh = (req) => req.query.fresh === '1';
// what the Work panel's Ask BELLA may read (server/lib/chipdata.mjs): the same reads the pages use, never a write
setChipDataDeps({
  drift: readDrift,
  gaps: readGaps,
  checks: () => listChecks({ waiting: waitingChecks() }),
  audits: readAudits,
  needs: () => Promise.race([needsRead(), new Promise((r) => setTimeout(() => r(null), 8000))]),
  // the work (23 Nov): CHIP's runs, and the Work board as the board itself draws it (the same model, so the counts match)
  runs: () => listRuns(),
  workBoard: () => boardNow(),
});
// the Work board as the app draws it, built from the same reads (Ask, and the Needs you count in GET /needs/reviews)
async function boardNow() {
  const { boardModel } = await import('../app/src/pages/workModel.js');
  const [needs, lanes, board] = await Promise.all([Promise.race([needsRead(), new Promise((r) => setTimeout(() => r(null), 8000))]), workLanes().catch(() => null), workBoardLive()]);
  let gaps = null;
  try {
    gaps = gapFixes()?.gaps ?? null;
  } catch {}
  return boardModel({ needs: needs?.items ?? [], runs: listRuns(), runBase: checksBase, board, gaps, lanes });
}
app.get('/needs', async (req, res) => {
  try {
    res.json(await needsRead({ fresh: isFresh(req) }));
  } catch (e) {
    errorOut(res, e, 500);
  }
});
// Foundations' contrast column: the pairs the gate declares, measured as it does
app.get('/contrast-pairs', (_req, res) => {
  try {
    res.json(declaredPairs());
  } catch (e) {
    errorOut(res, e, 500);
  }
});
// GET /stories: each part's first story in BELLA's built Storybook (its id prefix -> the
// story's id), so Components' Story button opens a real story INSIDE CHIP (Elleta, 22 Nov: "when i click it opens
// storybook and it doesnt work"). The ids come from the local build's own index.json (bella-parts/storybook-static),
// which CHIP serves read-only at /storybook/, so an id always exists there; the published site is the fallback
// only when there is no local build (its ids differ: components-button, not components-actions-button).
// Per part name: its docs page and its first story. Read every 30 min.
let storiesCache = null;
const storyEntries = async () => {
  try {
    return { from: 'local', base: '/storybook/', entries: JSON.parse(readFileSync(join(BELLA_DIR, 'storybook-static/index.json'), 'utf8')).entries };
  } catch {}
  let base = null;
  try {
    base = String(JSON.parse(readFileSync(join(BELLA_DIR, 'package.json'), 'utf8')).homepage || '').replace(/\/?$/, '/') || null;
  } catch {}
  if (base) {
    try {
      const r = await fetch(`${base}index.json`, { signal: AbortSignal.timeout(8000) });
      if (r.ok) return { from: 'published', base, entries: (await r.json()).entries };
    } catch {}
  }
  return { from: 'none', base: null, entries: {} };
};
async function storyIndex() {
  if (storiesCache && Date.now() - storiesCache.at < 30 * 60e3) return storiesCache.data;
  const { from, base, entries } = await storyEntries();
  const parts = {};
  for (const e of Object.values(entries)) {
    const name = String(e.title ?? '').split('/').pop();
    if (!name) continue;
    const p = (parts[name] ??= { docs: null, first: null });
    if (e.type === 'docs' && !p.docs) p.docs = e.id;
    if (e.type === 'story' && !p.first) p.first = e.id;
  }
  const data = { base, from, parts };
  storiesCache = { at: Date.now(), data };
  return data;
}
app.use('/storybook', express.static(join(BELLA_DIR, 'storybook-static'), { index: false }));
app.get('/stories', async (_req, res) => res.json(await storyIndex()));
// Do next: per component, what each Overview gap needs and the suggested fix
app.get('/gaps', (_req, res) => {
  try {
    bellaWork.keepBellaFresh(); // the gaps are read from the BELLA snapshot: re-sync it when BELLA moved
    res.json(gapFixes());
  } catch (e) {
    errorOut(res, e, 500);
  }
});
// the report behind "Review the fix": ?items=story:Kbd,dsds:AvatarStack
app.get('/gaps/report', (req, res) => {
  try {
    res.json(gapReport(String(req.query.items ?? '').split(',').filter(Boolean).map((x) => x.split(':'))));
  } catch (e) {
    errorOut(res, e, 500);
  }
});
// Skip, or take a skip back: { gap, name, decision: 'skip' | null }
app.post('/gaps/decide', (req, res) => {
  if (!sameApp(req, res)) return;
  try {
    res.json(decideGap(req.body ?? {}));
  } catch (e) {
    errorOut(res, e);
  }
});
app.get('/history', async (req, res) => (await readyHistory().catch(() => {}), res.json(searchHistory(req.query))));
app.get('/history/record', async (req, res) => {
  await readyHistory().catch(() => {}); // on a git error the synchronous read below answers instead
  const r = historyRecord(String(req.query.id ?? ''));
  return r ? res.json(r) : res.status(404).json({ error: 'No such record' });
});
// a screenshot the record saved, before or after it (read only; the record must list the .png)
app.get('/history/picture', async (req, res) => {
  await readyHistory().catch(() => {}); // on a git error the synchronous read below answers instead
  const png = historyPicture(String(req.query.id ?? ''), String(req.query.path ?? ''), req.query.side === 'before' ? 'before' : 'after');
  return png ? res.type('png').set('cache-control', 'private, max-age=86400').send(png) : res.status(404).end();
});
app.get('/map', async (req, res) => {
  try {
    res.json(await keptRead('map', READS.map, { fresh: isFresh(req) }));
  } catch (e) {
    errorOut(res, e, 500);
  }
});
// one component's tests: its stories file in the last visual run, plus the
// per-component facts the sync measured (contract, contrast, DSDS, docs)
app.get('/component-tests/:id', (req, res) => {
  const bella = JSON.parse(readFileSync(join(ROOT, 'data/bella.json'), 'utf8'));
  const c = bella.components.find((x) => x.id === req.params.id);
  if (!c) return res.status(404).json({ error: 'No such component' });
  const visual = readResult('visual');
  const contrast = readResult('contrast');
  const suite = Object.entries(visual?.suites ?? {}).find(([p]) => p.endsWith(`/${c.name}/${c.name}.stories.tsx`));
  // the first token in a failure line is the one judged (the wash, not the page)
  const judged = (f) => f.match(/--[\w-]+/)?.[0];
  const failingLine = (contrast?.failures ?? []).find((f) => (c.tokens?.list ?? []).includes(judged(f)));
  const usesFailing = !!failingLine;
  const row = (name, status, detail, action) => ({ name, status, detail, action: action ?? null });
  res.json({
    id: c.id,
    name: c.name,
    ranAt: visual?.ranAt ?? null,
    tests: [
      row('Stories: axe and interactions', !c.hasStory ? 'fail' : !suite ? 'not-run' : suite[1], !c.hasStory ? `${c.name} has no story, so nothing renders it in the gate.` : suite ? `${suite[0]} in the visual audit of ${visual.commit}.` : 'The visual audit has not run since CHIP started keeping per-story results.', !suite && c.hasStory ? { type: 'run', check: 'visual', label: 'Run the stories' } : null),
      row('Contrast of its tokens', usesFailing ? 'fail' : c.health?.contrast?.status === 'fail' ? 'fail' : 'pass', usesFailing ? failingLine : `${c.health?.contrast?.pairs ?? 0} pairs checked on the tokens it reads.`, usesFailing ? { type: 'review', check: 'contrast', label: 'Review the fix' } : null),
      row('Contract matches the code', c.health?.contract?.status === 'fail' ? 'fail' : 'pass', c.health?.contract?.issues?.join('; ') || 'Props, variants and states agree with tokens/contracts.json.'),
      row('DSDS spec entry', c.inDsds ? 'pass' : 'fail', c.inDsds ? 'bella.dsds.yaml has it.' : 'Missing from bella.dsds.yaml.'),
      row('Docs page', c.hasDocs ? 'pass' : 'fail', c.hasDocs ? `docs/components/${c.id}.md` : 'No guidance page yet.'),
    ],
  });
});

// GET /term/repos: the folders a workspace terminal may open in.
app.get('/term/repos', (_req, res) => res.json(repoList()));

// Projects: the repos CHIP works on (projects.mjs). GET reads; the note, and
// starting or stopping a dev server CHIP started, come from CHIP's page only.
app.get('/projects', async (req, res) => {
  try {
    res.json(await keptRead('projects', READS.projects, { fresh: isFresh(req) }));
  } catch (e) {
    errorOut(res, e, 500);
  }
});
// New: the jobs she repeats with their targets read live, and the project she starts from a dropped file or a folder.
// Reads only what is dropped or named; every route that writes refuses other websites (fromChip) and
// the keptRead cache of /projects is dropped when a record is made or removed.
app.get('/starts', (_req, res) => {
  try {
    const d = readDrift();
    const g = gapFixes();
    res.json(startJobs({ gaps: g, drift: d, audits: readAudits(), marks: null, bellaDir: BELLA_DIR, bellaVersion: g?.bellaVersion }));
  } catch (e) {
    errorOut(res, e, 500);
  }
});
app.use(fixesRoutes({ origins: APP_ORIGINS }));
app.use(openrouterRoutes({ origins: APP_ORIGINS }));
// a project made or removed: every read that lists projects or their cards starts again, so Undo leaves no card behind
const projectsChanged = () => {
  dropLanesCache();
  dropBoardCache();
  sessionsMemo = null;
  return keptRead('projects', READS.projects, { fresh: true }).catch(() => {});
};
// Push, Accept, Update, Close and their Undo from a GitHub card (26 Nov); after each one the kept reads are dropped, so the
// card goes at once instead of after a restart
const projectOf = (id) => projectList().find((p) => p.id.toLowerCase() === String(id).toLowerCase());
app.use(githubRoutes({ origins: APP_ORIGINS, repos: reposOf, listed: replacedPrs, dirOf: (id) => projectOf(id)?.repo ?? null, nameOf: (id) => projectOf(id)?.short ?? id, changed: () => (kept.delete('needs'), dropLanesCache(), dropBoardCache()) }));
app.use(newRoutes({ origins: APP_ORIGINS, ids: () => projectList().map((p) => p.id), changed: projectsChanged }));
app.get('/projects/:id', async (req, res) => {
  try {
    const p = await projectDetail(String(req.params.id), { fresh: req.query.fresh === '1' });
    p ? res.json(p) : res.status(404).json({ error: 'No such project' });
  } catch (e) {
    errorOut(res, e, 500);
  }
});
const fromChip = (req, res, write = false) => ((req.headers.origin ? !APP_ORIGINS.has(req.headers.origin) : write) ? (res.status(403).json({ error: 'Not from CHIP' }), false) : true);
app.put('/projects/:id/note', (req, res) => {
  if (!fromChip(req, res)) return;
  try {
    res.json(saveNote(String(req.params.id), req.body?.note));
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});
app.post('/projects/:id/dev', async (req, res) => {
  if (!fromChip(req, res)) return;
  try {
    res.json(req.body?.action === 'stop' ? stopDev(String(req.params.id)) : await startDev(String(req.params.id)));
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

// The Playground: a project's page live through its own proxy, its source map,
// and the brief for Claude. Never writes to the project. Asking for a map
// points the proxy at that project's dev server.
app.get('/play/pages', (req, res) => {
  const id = String(req.query.project || 'site');
  res.json({ project: id, proxy: PROXY, pages: playPages(id) });
});
// A page as a picture for the Pages tab's mark-up (a picture is what Your picks marks up too).
app.get('/play/shot', async (req, res) => {
  try {
    const run = await playTarget(String(req.query.project || 'site'));
    if (!run) return res.status(404).json({ error: 'No such project' });
    if (run.state !== 'running' || !run.url) return res.status(409).json({ error: `${run.name ?? 'The project'} isn't running`, run });
    const png = await playShot(shotUrl(run.url, req.query.route), shotWidth(req.query.width));
    res.set({ 'content-type': 'image/png', 'cache-control': 'no-store' }).send(png);
  } catch (e) {
    errorOut(res, e, 500);
  }
});
app.get('/play/map', async (req, res) => {
  try {
    const id = String(req.query.project || 'site');
    const run = await playTarget(id);
    if (!run) return res.status(404).json({ error: 'No such project' });
    const map = playMap(id, String(req.query.route || ''));
    map ? res.json({ ...map, run }) : res.status(404).json({ error: 'No such page', run });
  } catch (e) {
    errorOut(res, e, 500);
  }
});

// Bound to localhost: nothing on the network can reach /ask, /cmd or /term.
// CHIP_QUIET_START: a test server answers requests and starts nothing of its own (no model, connector, GitHub or check)
const QUIET = process.env.CHIP_QUIET_START === '1';
const server = app.listen(PORT, '127.0.0.1', () => {
  if (QUIET) return console.log(`[CHIP] http://localhost:${PORT} · quiet start`);
  // the first #/work after a start answers from warm caches (session transcripts are read in full only once)
  setTimeout(warmBoard, 2000);
  console.log(`[CHIP] http://localhost:${PORT} · model ${CHIP_MODEL} · embeddings ${CHIP_EMBED_MODEL} · ${OLLAMA_URL}`);
  const t = Date.now();
  // Health's slow reads, ready before anyone opens it (GitHub's CI list, BELLA's contrast pairs)
  warmCi().catch(() => {});
  setTimeout(() => {
    try {
      declaredPairs();
    } catch {}
  }, 0);
  warm().then(() => console.log(`[CHIP] models warm (${((Date.now() - t) / 1000).toFixed(1)}s)`))
    .catch((err) => console.error('[CHIP] warm-up failed:', err.message));
});
attachTerminal(server, { port: PORT, origins: APP_ORIGINS });
if (!QUIET) {
  // every connector gets a real test at start, so none sits at "not tested"
  host.testAll().then((list) => console.log(`[CHIP] connectors: ${list.map((s) => `${s.name} ${s.status}`).join(', ')}`));
  startPlayProxy([...APP_ORIGINS]);

  // Overview should never open on "Not run yet": run the fast checks once at
  // start when they have no result (the stories audit takes minutes; it waits
  // for Run now)
  refreshIfStale();
  for (const [key, fn] of Object.entries(READS)) keptRead(key, fn).catch((e) => console.error(`[CHIP] ${key} at start:`, e.message));
}
