// What may become an agent run (26 Nov 2026), in one place so the board, the chat and the server read one answer:
//   - a question is never turned into a run;
//   - a job that ran and found nothing to change is not proposed again; it starts again only from that run's record;
//   - a drift plan written before the drift fix (it would change code to match old Figma) cannot start.
// Pure, no imports beyond the drift rules, so the server tests can read it.
import { FIGMA_RULES } from './pages/driftPlan.js';

// a request for work, not a question: her imperative, or "can you ..."
export const WORK_REQUEST = /^\s*(please\s+)?(make|add|fix|build|change|update|create|write|remove|delete|rename|move|redo|rebuild|refactor|implement|draft|turn|put|set up|clean|tidy|run|start|send|open a (pr|pull request)|align|replace)\b|^\s*(can|could|would|will) you\s+(please\s+)?(make|add|fix|build|change|update|create|write|remove|rename|move|redo|rebuild|implement|draft|turn|put|set up|clean|tidy|run|start|align|replace)\b|^\s*(i want|i need|let'?s|we need to)\b(?!\s+(to\s+)?(know|see|understand|check|find out|hear|ask)\b)/i;

/** A brief made from an Ask question or its answer, not from a request for work (useAsk briefOf writes both: an answer's
 *  brief says "Asked in CHIP: <her words>", and her words are the work only when they ask for work). */
export function questionBrief(brief) {
  const asked = String(brief ?? '').match(/^Asked in CHIP: (.*)$/m)?.[1];
  if (asked == null) return false;
  return /^\s*Do this in BELLA:/.test(String(brief)) || !WORK_REQUEST.test(asked);
}
export const QUESTION_REFUSED = 'That was a question, so there is nothing to run. Say what to change, starting with a verb, and CHIP shows the plan.';

/** A drift brief from before the drift fix: it names Figma and code differing (or closing drift) without saying the
 *  code stays as it is. Today's plans all say so (driftPlan.js). */
export function staleDriftBrief(brief) {
  const b = String(brief ?? '');
  if (!/figma and code differ|close the drift of|close \w+['’]s drift/i.test(b)) return false;
  return !b.includes(FIGMA_RULES[0]) && !/the code stays as it is/i.test(b);
}
export const DRIFT_REFUSED = 'This plan was written before the drift fix: it would change code to match old Figma. Open today’s plan on Health, under Drift.';
export const DRIFT_TODAY = '#/health?drawer=drift';

/** One job, by its brief (a saved idea keeps the first 4,000 characters of it, so only those count). */
export const jobKey = (brief) => String(brief ?? '').trim().slice(0, 4000).replace(/\s+/g, ' ').trim();

/** A run that ended without changing a file, also after she closed it. */
export const changedNothing = (r) => r?.status === 'nochange' || (r?.status === 'closed' && r?.closedFrom === 'nochange');

/** Jobs that need no run: job key -> the newest run of that job, when that newest run changed nothing. A later run of
 *  the same job that did something (or stopped) reopens it; a dry run never counts. */
export function settledJobs(runs = []) {
  const newest = new Map();
  for (const r of runs) {
    if (!r?.brief || r.status === 'dry') continue;
    // another model finding nothing to change settles nothing: only Claude's own "no change" does (27 Nov)
    if (r.model && r.model !== 'claude' && changedNothing(r)) continue;
    const k = jobKey(r.brief);
    const was = newest.get(k);
    if (!was || String(r.startedAt) > String(was.startedAt)) newest.set(k, r);
  }
  return new Map([...newest].filter(([, r]) => changedNothing(r)));
}

const day = (iso) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : 'before');
export const settledSays = (r) => `This job already ran on ${day(r.startedAt)} and found nothing to change. To run it anyway, open that run and press Start again.`;

/** A throwaway file an agent left behind (26 Nov: a run's scratch script was committed on its branch): a name that says
 *  scratch, an underscore script at the top or in scripts/, a temporary or backup file, or a tmp or scratch folder.
 *  CHIP leaves a new file like this out of the commit; a file BELLA already tracks is never one. */
export const isScratch = (path) => /(^|\/)[^/]*scratch[^/]*$|^(scripts\/)?_[^/]+\.\w+$|\.(tmp|bak|orig|log)$|~$|(^|\/)\.?(tmp|scratch)\//i.test(String(path ?? ''));

/* ---------- what a kept run still waits for ---------- */
const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const openQuestions = (run) => (run?.questions ?? []).filter((q) => !q.answered);
/** What is still to do before the counts move, from the run's own record: [{ id, text, done? }]. Empty once its change
 *  is in BELLA and nothing waits. run.landed: true, false, or undefined while CHIP has not read BELLA yet. */
export function stillToDo(run) {
  if (!run || !['passed', 'kept'].includes(run.status)) return [];
  const out = [];
  const q = openQuestions(run).length;
  if (q) out.push({ id: 'questions', text: `Answer its ${count(q, 'question')}.` });
  if (run.status === 'passed') return [...out, { id: 'accept', text: 'Accept or Undo it. Nothing counts before you Accept.' }];
  if (run.landed === true) return out;
  const left = (run.files ?? []).filter(isScratch).map((f) => f.split('/').pop());
  if (left.length) out.push({ id: 'scratch', text: `It carries a throwaway file, ${left.join(', ')}, which must stay out of BELLA.` });
  out.push({ id: 'merge', done: !!run.mergeAsked, text: run.mergeAsked ? 'The merge is asked for. The counts move when it lands in BELLA.' : 'Merge it into BELLA. The counts read BELLA, so they move only then.' });
  return out;
}

/* ---------- answers, in the shape the review pages send to POST /answers ---------- */
export const questionFrom = (runId, key) => `/runs/${runId}/questions/${key}`;
export const mergeFrom = (runId) => `/runs/${runId}/merge`;
/** One run question's answer as a card of the message. draft: { answer, note }. */
export function questionCard(run, q, draft = {}) {
  const note = (draft.note ?? '').trim() || null;
  const recommended = draft.answer === USE_RECOMMENDED;
  return { from: questionFrom(run.id, q.key), title: `${q.about.length ? `${q.about.join(', ')}: ` : ''}${q.text}`, answer: draft.answer ?? null, thumb: null, note: recommended ? [q.recommended?.text, note].filter(Boolean).join(' · ') || null : note };
}
export const USE_RECOMMENDED = 'Use the recommendation';
export const OWN_ANSWER = 'My own answer';
export const mergeCard = (run) => ({ from: mergeFrom(run.id), title: `Merge “${run.title}” into BELLA`, answer: 'Merge it', thumb: null, note: [`Run ${run.id}, commit ${run.sha ?? 'not recorded'}.`, ...(run.files ?? []).filter(isScratch).map((f) => `Leave out ${f}.`)].join(' ') });
