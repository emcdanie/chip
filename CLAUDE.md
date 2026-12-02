# CLAUDE.md: CHIP

CHIP is a local bridge for the BELLA design system. The app in `app/` uses BELLA components and tokens only: no hex values and no px font sizes in `app/src`. BELLA's `AGENTS.md` wins on conflict, except for CHIP's import style `@bella/components/<Name>/<Name>`. CHIP finds BELLA through `BELLA_DIR` (a BELLA checkout on a `chip/*` branch); see `server/SETUP.md`. This repo is public: no client names, personal items, keys or `.env` files.

The detailed page-by-page notes are kept privately by the maintainer; the twelve rules below are the ones every contributor follows.

## Twelve rules

1. **BELLA only.** Tokens and components, never a new look made inside a page. A missing part goes into BELLA first. Why: one system, nothing to translate.
2. **Show before asking.** Pictures first, one decision at a time, options named, the answer given inside CHIP; nothing sends the person deciding to another site. Why: decisions are made from pictures, not words alone.
3. **Look before saying done.** Check 1440, 1024, 768 and 320 wide, light and dark, then say which widths were checked. Why: no broken screen reaches a reviewer.
4. **Measured, never typed.** Every number comes from its source, or says "Not measured". "Done" or "complete" comes with the count checked against the source and what is missing; partly is said as partly. Why: one wrong number makes every number doubtful.
5. **Private stays private.** No client names, personal items or keys in the repo. Client folders stay off until the safety review passes. Why: the repo is public.
6. **Nothing leaves without the maintainer's yes.** No push, merge or publish. No button merges into main. One integrator commits, by path. Why: main changes only on purpose.
7. **Don't break a running job.** Read the runs before restarting CHIP. Port 6006 is for CHIP's runs. One browser check at a time. Why: a stopped run wastes usage.
8. **Plain words.** State words (Failing, Needs work, Healthy), a short title, the key words marked, no branch names or pull request numbers in the interface. Why: people scan, they don't read.
9. **One look.** One status dot, one style of drawer, card, list and tool row everywhere. No sparkles. Person emoji use the woman variant. Why: every new mark is a new thing to learn.
10. **Decisions are written down.** A decision goes into the rules the same day, with why it helps. If something has to be said twice, the rule was missing. Why: it is said once.
11. **Add nothing that wasn't asked for.** Delete what you replace, list every new file, suggest extras in one line. Why: less to review.
12. **Keep the cost down.** Short builder sessions on the cheapest model that has passed that kind of job; show the model before Start. Why: model usage is limited.

## Checks

- `npm test`: server unit tests.
- `npm run app:build`: builds the app against BELLA (`BELLA_DIR`).
- `node scripts/on-system-guard.mjs`: proves `app/src` uses BELLA parts and tokens only.
- Commit messages: the first sentence says what changed for the person using CHIP and why it helps.
