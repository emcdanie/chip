// One loading view for every page. Her rules: loading sits in the middle and says what it is doing (25 Nov: centred in
// the page, narrating its steps), and progress follows
// Vitaly Friedman (22 Nov): nothing under a second; 1 to 3 s a skeleton; 3 to 10 s a determinate bar; longer, the bar
// plus a status line of steps done and left.
//   Where: centred in the page's content area, from where it starts to the foot of the page (Flow fit="rest"); in a
//     section of a longer page (place="section") it stays where the section is.
//   Words: a short live line that changes as each read arrives, the way Claude narrates its work ("4 of 5 in · reading
//     the cards"), then the seconds so far.
//   BELLA has no Skeleton part yet (a named gap, BELLA's list of parts it does not have): from 1 to 3 s only the line
//     shows; nothing is invented in its place. The bar comes in at 3 s when there are two or more reads to count.
// The mark is the animated Noto hourglass, still under reduced motion.
import { useEffect, useState } from 'react';
import EmptyState from '@bella/components/EmptyState/EmptyState';
import Progress from '@bella/components/Progress/Progress';
import Flow from './Flow.jsx';
import { readState } from './useCached.js';
import { markOf } from './marks.js';

// the hourglass is the loading mark itself, so it is fetched when the app opens (the other marks load only when shown);
// otherwise the first wait shows an empty space where it should turn
if (typeof window !== 'undefined' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) new Image().src = markOf('⏳').markSrc;

/** The live line, in plain words: what is in, what it is reading now, and how long so far. Exported for the tests. */
export function loadingLine({ labels, doneOf, what, secs }) {
  const n = labels.length;
  const done = doneOf.filter(Boolean).length;
  const now = what ?? labels.find((_, i) => !doneOf[i]);
  const long = secs >= 10 ? ' · taking longer than usual, still reading' : '';
  if (!now) return `All ${n > 1 ? `${n} ` : ''}read · ${secs} s`;
  if (what || n < 2) return `Reading ${now}… · ${secs} s so far${long}`;
  return `${done} of ${n} in · reading ${now}… · ${secs} s so far${long}`;
}

/** title: what is loading ("Reading the board"); sources: [{ url, label }] the reads it waits for (through useCached);
 * what: for a wait CHIP cannot count (a page's own fetch, a picture), one plain label, timed from when this shows;
 * size: EmptyState's; place: 'page' (centred in the rest of the page, the default) or 'section' (stays in its section). */
export default function Loading({ title, sources = [], what, size = 'lane', place = 'page' }) {
  const urls = sources.map((s) => s.url);
  const [, tick] = useState(0);
  const [shownAt] = useState(() => Date.now());
  useEffect(() => {
    const again = () => tick((n) => n + 1);
    window.addEventListener('chip:reads', again);
    const t = setInterval(again, 500);
    return () => (window.removeEventListener('chip:reads', again), clearInterval(t));
  }, []);
  const { doneOf, started } = readState(urls);
  const since = Date.now() - (started ?? shownAt);
  const done = doneOf.filter(Boolean).length;
  const secs = Math.round(since / 1000);
  const view =
    since < 1000 ? null : (
      <EmptyState
        size={size}
        {...markOf('⏳')}
        title={title}
        line={<span aria-live="polite">{loadingLine({ labels: sources.map((s) => s.label), doneOf, what, secs })}</span>}
        // a bar only when it can say something true: two or more reads to count, from 3 s on (under 3 s, the line)
        actions={sources.length < 2 || since < 3000 ? undefined : (
          // the bar a readable width under the words; the seconds are said once, in the line
          <div style={{ inlineSize: 'calc(var(--spacing-48) * 6)', maxInlineSize: '100%' }}>
            <Progress label={`${done} of ${sources.length} read`} fill={Math.round((100 * done) / sources.length)} tone="info" showTarget={false} />
          </div>
        )}
      />
    );
  if (place === 'section') return view;
  // the frame is there from the first moment, so the loader appears in the middle instead of jumping down
  return (
    <Flow fit="rest" span={12} aria-busy="true">
      {/* fit is the page's 12-column grid; its column's child fills the height, and centres the loader in it */}
      <Flow span={12}>
        <Flow justify="center" align="center">
          {view}
        </Flow>
      </Flow>
    </Flow>
  );
}
