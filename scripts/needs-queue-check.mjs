// The Needs you queue shows each decision once (25 Nov 2026: "it keeps showing me the same things over and over"). Reads the
// review folders as GET /needs/reviews does and FAILS, by folder, on two open cards for the same decision (same question or
// folder stem), an open card for a decision already answered or routed (ROUTED.txt, the plan page's routed list), and a
// round 2 whose picture is the one she asked to change. The review server prints the same list on every load.
// Usage: node scripts/needs-queue-check.mjs [--screens dir]. Exit 1 on any offender.
import { reviewsWaiting, SCREENS_DIR } from '../server/lib/review-fixes.mjs';

const i = process.argv.indexOf('--screens');
const r = reviewsWaiting({ screens: i > 0 ? process.argv[i + 1] : SCREENS_DIR, remember: false });
const open = r.areas.filter((a) => !a.answered);
console.log(`needs-queue: ${open.length} open · ${r.routed.length} answered in chat · ${r.problems.length} should not be shown`);
for (const p of r.problems) console.log(`  ${p.slug}: ${p.why}`);
process.exit(r.problems.length ? 1 : 0);
