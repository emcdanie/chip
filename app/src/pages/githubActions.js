// What a GitHub card's buttons do (26 Nov): one POST to CHIP's own server
// (server/lib/github-actions.mjs), which scans first, sends only the named branch and keeps an Undo. Shared by the
// Needs you list, the review view and the View drawer, so a button does the same thing wherever it is pressed.

/* No button in CHIP merges into main (26 Nov): a pull request into main offers View and Close only, and the server
   refuses the merge from GitHub's own data at the time of the click (server/lib/github-actions.mjs). */
export const MAIN = /^(main|master)$/;
/** A target CHIP never merges into: main or master, and a target GitHub did not name. */
export const intoMain = (base) => !base || MAIN.test(base);
export const MAIN_LINE = 'Main is merged on GitHub';

/** The address of a View: act is push, update or undo (a repo); accept, revert, close or reopen (a project). */
export const viewUrl = (o) =>
  o.project ? `/github/prs/${encodeURIComponent(o.project)}/view?act=${o.act}&numbers=${(o.numbers ?? []).join(',')}` : `/github/repo/${encodeURIComponent(o.repo)}/view?act=${o.act}`;

const postUrl = (g) => (g.project ? `/github/prs/${encodeURIComponent(g.project)}/${g.act}` : `/github/repo/${encodeURIComponent(g.repo)}/${g.act}`);

/** The button's word, for the card and the drawer footer. */
export const actLabel = { push: 'Push', accept: 'Accept', update: 'Update', undo: 'Undo', revert: 'Undo', close: 'Close', reopen: 'Reopen' };
const DONE = { push: 'Pushed', accept: 'Accepted', update: 'Updated', undo: 'Undone', revert: 'Undo started', close: 'Closed', reopen: 'Reopened' };
const UNDO_OF = { push: 'undo', accept: 'revert', close: 'reopen' };

/** What Undo opens after an act: its own View first (push -> undo, accept -> revert, close -> reopen); null when none. */
export const undoOf = (g) => {
  const act = UNDO_OF[g.act];
  if (!act) return null;
  return g.project ? { kind: 'github', act, project: g.project, numbers: g.numbers } : { kind: 'github', act, repo: g.repo };
};

/** Runs it. Resolves { ok: true, said } or { ok: false, why, fix, hits }; never throws. */
export async function runGithub(g) {
  try {
    const r = await fetch(postUrl(g), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ branch: g.branch, numbers: g.numbers, head: g.head }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.ok === false) return { ok: false, why: j.why ?? 'CHIP did not do it.', fix: j.fix ?? 'Try again.', hits: j.hits ?? [] };
    window.dispatchEvent(new Event('chip:changed'));
    return j;
  } catch {
    return { ok: false, why: 'CHIP’s server did not answer.', fix: 'Check CHIP is running, then try again.', hits: [] };
  }
}

/** Runs it and says what happened in a toast: what landed with Undo, or what stopped it with View. A toast with an
 *  action stays until closed (duration 0), so Undo is not gone before it is read. */
export async function githubAndTell(g, { onNotice, onOpen }) {
  const r = await runGithub(g);
  const undo = undoOf(g);
  const view = g.act !== 'undo' && g.act !== 'reopen' && g.act !== 'revert';
  const action = !onOpen ? undefined : r.ok ? (undo ? { label: 'Undo', onClick: () => onOpen(undo) } : undefined) : view ? { label: 'View', onClick: () => onOpen({ kind: 'github', ...g, head: undefined }) } : undefined;
  onNotice({ tone: r.ok ? 'success' : 'danger', title: r.ok ? DONE[g.act] : 'Not done', message: r.ok ? r.said : `${r.why} ${r.fix}`, action, duration: action ? 0 : undefined });
  return r;
}
