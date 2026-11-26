// The one notice for a run that changed nothing (26 Nov 2026: a red "Did not land" toast sat over the board for a run
// that had nothing to do): neutral, one line, at the top of the page's content, never over it. Held here so it stays as
// she moves between pages, until she closes it or opens the run. RunStatus raises it; RunNotice (RunStatus.jsx) draws it.
let current = null; // { id, text }
const listeners = new Set();
const tell = () => listeners.forEach((f) => f(current));

export const runNotice = () => current;
export function showRunNotice(notice) {
  current = notice;
  tell();
}
export function clearRunNotice(id) {
  if (!current || (id && current.id !== id)) return;
  current = null;
  tell();
}
export function onRunNotice(f) {
  listeners.add(f);
  return () => listeners.delete(f);
}
