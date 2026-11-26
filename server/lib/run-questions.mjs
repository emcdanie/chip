// A run's questions reach her (CHIP rules, 26 Nov 2026: a run said "8 questions wait for your answer" and showed none).
// The questions are the ones the run's own summary ends with; each carries a recommended answer, from her decisions
// where they settle it, else from the run's proposal, else none. An answer is read back from answers.json (the same
// file every review page posts to) and a decision of hers retires the question. Read only: nothing here is typed per run.
import { A11Y_DECIDED, DECIDED_ON, NO_COLOUR_DECIDED } from '../../app/src/a11yDecisions.js';
import { mergeFrom, questionFrom } from '../../app/src/runRules.js';

const HEADING = /^(?:#{1,4}\s*)?(?:\*\*)?\s*(?:open\s+|your\s+)?questions?\b[^\n]{0,60}$/i;
const ENDS = /^(?:#{1,4}\s|\*\*[^*]+\*\*:?|(?:applied|changed|deleted|not done|files? changed)\s*:)/i;
const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
const cap = (s) => (s ? `${s[0].toUpperCase()}${s.slice(1)}` : s);
const stop = (s) => (/[.?!”"]$/.test(s) ? s : `${s}.`);

/* the lines under a "Questions" heading, else the brief's own "- Question, …" lines echoed back */
function questionLines(summary) {
  const lines = String(summary ?? '').split('\n');
  let at = -1;
  for (let i = lines.length - 1; i >= 0; i--) {
    const l = lines[i].trim();
    // a heading, never a sentence that says there are none ("Questions: none.")
    if (!/^[-*]\s|^\d+\.\s/.test(l) && HEADING.test(l) && !/\bnone\b|\bno questions\b/i.test(l)) {
      at = i;
      break;
    }
  }
  const out = [];
  if (at >= 0) {
    for (const raw of lines.slice(at + 1)) {
      const l = raw.trim();
      if (!l) continue;
      const item = l.match(/^(?:[-*]|\d+\.)\s+(.*)$/)?.[1];
      if (item) out.push(item);
      else if (ENDS.test(l)) break;
      else if (/^\s/.test(raw) && out.length) out[out.length - 1] += ` ${l}`;
      else break;
    }
  }
  if (out.length) return out;
  return lines.map((l) => l.trim().match(/^[-*]\s+(?:\*\*)?(Question\b.*)$/i)?.[1]).filter(Boolean);
}

/** [{ key, about: [part], check, text, proposed }] from a run's summary. */
export function questionsOf(summary) {
  const seen = new Set();
  return questionLines(summary).map((raw, i) => {
    let line = raw.replace(/\*\*|`/g, '').replace(/^Question\s*[,:]\s*(?:one for\s+)?/i, '').trim();
    let proposed = null;
    const p = line.match(/\s*(?:Recommended(?: answer)?|My pick|I(?:'d| would)? recommend|Proposed[^:]{0,80})\s*:\s*(.+)$/i);
    if (p) {
      proposed = stop(cap(p[1].trim()));
      line = line.slice(0, p.index).trim();
    }
    const m = line.match(/^((?:[A-Z]\w*[a-z]\w*)(?:\s*(?:,|and)\s*[A-Z]\w*[a-z]\w*)*)\s*(?:\(([^)]+)\))?\s*:\s*(.+)$/);
    const about = m ? m[1].split(/\s*(?:,|\band\b)\s*/).filter(Boolean) : [];
    const text = stop(cap((m ? m[3] : line).trim()));
    let key = slug(about.join('-')) || `q${i + 1}`;
    if (seen.has(key)) key = `${key}-${i + 1}`;
    seen.add(key);
    return { key, about, check: m?.[2] ?? null, text, proposed };
  });
}

/* her decision that settles a question, or null */
function decidedFor(q) {
  if (/no colou?rs? of (?:its|their) own/i.test(q.text)) return NO_COLOUR_DECIDED;
  const d = q.about.length === 1 ? A11Y_DECIDED[q.about[0]] : null;
  return d && (/access/i.test(q.check ?? '') || /reader|specimen|hidden|hear|mark|line/i.test(q.text)) ? d : null;
}

const day = (iso) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
/** Her newest answer on a card of answers.json, by its `from`; null when she has not answered it. */
export function answerFor(from, answers) {
  let found = null;
  for (const e of Array.isArray(answers) ? answers : []) {
    for (const c of e?.answers?.cards ?? []) if (c?.from === from && (c.answer || c.note)) found = { answer: c.answer ?? c.note, note: c.note ?? null, sent: e.sent ?? null };
  }
  return found;
}

const ASKS = ['passed', 'kept', 'nochange', 'closed'];
/** The runs with what CHIP knows beside the record: questions (each with its recommendation and whether it is answered)
 *  and mergeAsked. Only the newest run of a job asks, and a run that stopped asks nothing. */
export function withFollowUp(runs, answers = null) {
  const newest = new Map();
  for (const r of runs) {
    if (!ASKS.includes(r.status) || ['failed', 'login'].includes(r.closedFrom)) continue;
    const was = newest.get(r.title);
    if (!was || String(r.startedAt) > String(was.startedAt)) newest.set(r.title, r);
  }
  return runs.map((r) => {
    if (!['passed', 'kept', 'nochange', 'closed'].includes(r.status)) return r;
    const asked = answerFor(mergeFrom(r.id), answers)?.sent ?? null;
    const questions =
      newest.get(r.title) !== r
        ? []
        : questionsOf(r.summary).map((q) => {
            const decided = decidedFor(q);
            const said = answerFor(questionFrom(r.id, q.key), answers);
            const recommended = decided ? { text: decided.answer, source: decided.source } : q.proposed ? { text: q.proposed, source: 'The run’s own proposal' } : null;
            const answered = said
              ? { text: said.answer === 'Use the recommendation' ? (said.note ?? recommended?.text) : (said.note ?? said.answer), on: said.sent ? day(said.sent) : null, how: 'Answered in CHIP' }
              : decided
                ? { text: decided.answer, on: day(DECIDED_ON), how: 'Answered in chat' }
                : null;
            return { key: q.key, about: q.about, check: q.check, text: q.text, recommended, answered };
          });
    return { ...r, ...(questions.length ? { questions } : {}), ...(asked ? { mergeAsked: asked } : {}) };
  });
}
