#!/usr/bin/env node
// ship: one command before anything is called ready (Brad Frost's "steel curtain").
// Runs the checks a change must pass, then, when given the approved spec, a blind
// second review that sees only the spec and the finished change.
// It never pushes, merges or publishes: it only says Pass or Fail, check by check.
//
// Run: npm run ship
//      npm run ship -- --spec <SPEC.md> <git range>     (adds the blind review)
// Browser checks run only when CHIP answers at CHIP_APP (default http://localhost:3160).
import { spawnSync } from "node:child_process";

const argv = process.argv.slice(2);
const specAt = argv.indexOf("--spec");
const spec = specAt >= 0 ? argv[specAt + 1] : null;
const range = specAt >= 0 ? argv[specAt + 2] : null;
const app = process.env.CHIP_APP ?? "http://localhost:3160";

const up = await fetch(app).then((r) => r.ok).catch(() => false);
const steps = [
  { name: "Unit tests", cmd: ["npm", "test"] },
  { name: "App builds", cmd: ["npm", "run", "app:build"] },
  { name: "No branch names on screen (source)", cmd: ["npm", "run", "check:no-branches"], browser: true },
  { name: "Every route opens", cmd: ["npm", "run", "check:routes"], browser: true },
  { name: "Page rules at 1440", cmd: ["node", "scripts/rules-check.mjs", "--width", "1440"], browser: true },
];
if (spec) {
  if (!range) {
    console.error("usage: npm run ship -- --spec <SPEC.md> <git range>");
    process.exit(1);
  }
  steps.push({ name: "Blind review against the spec", cmd: ["node", "scripts/second-review.mjs", "--spec", spec, range], review: true });
}

const results = [];
for (const s of steps) {
  if (s.browser && !up) {
    results.push({ name: s.name, state: "Not run", why: `CHIP not answering at ${app}` });
    continue;
  }
  process.stdout.write(`… ${s.name}\n`);
  const r = spawnSync(s.cmd[0], s.cmd.slice(1), { encoding: "utf8", maxBuffer: 64e6, env: process.env });
  const out = `${r.stdout ?? ""}${r.stderr ?? ""}`.trim();
  let ok = r.status === 0;
  if (s.review && ok) ok = /\bPASS\s*$/i.test(out);
  const last = out.split("\n").filter(Boolean).slice(-3).join(" | ");
  results.push({ name: s.name, state: ok ? "Pass" : "Fail", why: ok ? "" : last });
  if (s.review) console.log(out);
}

console.log("\nShip check");
for (const r of results) console.log(`${r.state.padEnd(8)}${r.name}${r.why ? `  (${r.why})` : ""}`);
const failed = results.filter((r) => r.state === "Fail").length;
const notRun = results.filter((r) => r.state === "Not run").length;
console.log(`\n${results.length - failed - notRun} of ${results.length} passed${notRun ? `, ${notRun} not run` : ""}.`);
process.exit(failed || notRun ? 1 : 0);
