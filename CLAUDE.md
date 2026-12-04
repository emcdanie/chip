# CLAUDE.md: CHIP

CHIP is the local bridge for the BELLA design system (`~/DEV/_worktrees/bella/chip-theme`). The app in `app/` uses BELLA components and tokens only: no hex values, no px font sizes in `app/src`. BELLA's `AGENTS.md` wins on conflict, except CHIP's relay paths and the import style `@bella/components/<Name>/<Name>`. `emcdanie/chip` is public: no client names, personal items or `.env`. Who CHIP is for: [`docs/CHIP-jobs-to-be-done.md`](docs/CHIP-jobs-to-be-done.md).

**IMPORTANT: YOU MUST READ BEFORE BUILDING, EVERY SESSION, EVERY COPY OF CHIP.** This page, then the "READ FIRST" block of `~/DEV/_worktrees/bella/chip-theme/docs/agents/maintaining.md`, then the note for your page in `~/DEV/chip/docs/rules/` (table below). Always that full path: a job copy under `~/DEV/_worktrees/chip/` can hold an older rules page and no notes (2 Dec 2026: every builder copy was missing the day's rules, and the work came back off brand). Briefs paste both blocks verbatim and quote her words as written.

**IMPORTANT: THE SKILLS EVERY BUILD USES** (2 Dec 2026). Why: the skills hold the checks that keep work aligned and on brand.
- Before building anything: ask the `bella-brain` tools (search, get_part, get_token) for the real part and tokens, and run its `check_file` on every file you change before calling it done (2 Dec 2026). Never the course demo brain (eddie-brain): it is a different system.
- Any Figma write: `figma-use` first, `figma-pixel-perfect` before and after, then `node scripts/figma-lint.mjs` to 0.
- A new BELLA part: `new-component`. Anything built on BELLA: `bella-on-rails`.
- Before anything is called done: `ui-polish-pass`, then the widths in rule 3.
- An explanation for her: `explain-scannable`.

Rules are filed by the thing they cover, each with its date and the reason it serves her. How a rule came about: `docs/reference/decisions-while-away.md`, "Rule history, moved from CLAUDE.md, 23 Nov 2026".

## READ FIRST: how CHIP shows things (23 Nov 2026)

- **Nothing sends her out of CHIP.** A report, plan, audit or log opens inside the drawer or panel on the page, never a new tab or a raw file. Why: she will not read a file in another browser pane.
- **A drawer is a reading surface**, like History and the chats: a short title, one plain line, the data as a picture or chart first, then the explanation in short bullets with the few key words marked, and the action at the right edge. Never a bare list of sentences, a markdown dump or table pipes.
- **A report is explained, not pasted**: summary, what it means for her, what to do first, then detail on request. Its numbers come from the saved report, never typed.
- **Selecting and marking up works from the board and from every list**, one at a time or all at once.
- **One card level, never a card inside a card** (4 Dec 2026, a repeat; the rule sat deep in BELLA's maintaining.md and in single page notes, so builders missed it). A section's title sits on the page, and its tiles or rows sit straight on the page or in one container, never boxed twice. Group with space, a hairline or a list row, the way Apple does in Settings and Health. Why: boxes inside boxes look over-designed and unprofessional.
- **Before showing a drawer, panel or report**, the builder checks it against this block and says which line each part meets.

## The page every session reads (1 Dec 2026)

One page, twelve rules. The rules for each page are in their own note under `docs/rules/`, kept word for word; read the note for the page you work on. Why: the rules file had grown to 18,938 words and long guidance gets skimmed or forgotten, while a short page and checks get followed. A rule that a check already enforces stays only in the note until it is trimmed with her; a rule with no check stays a sentence until it gets one.

1. **BELLA only.** Tokens and components, never a new look made inside a page. A missing part goes into BELLA first. Why: one system, nothing to translate.
2. **Show, don't tell (2 Dec 2026, a repeat).** Explaining how something works or connects is an interactive picture she can click, with a read-aloud button and at most one line per step, never paragraphs in chat or on a board. **Show before asking.** Pictures first, one decision at a time, A and B named, her answer given inside CHIP, nothing sends her to another site. A new look is agreed in Figma before any code is written, and brand work lives in the "CHIP · Guidelines and Governance" file, Brand page (2 Dec 2026). Why: she never decides from words alone, and the Storybook Welcome was built in code three times before a picture was agreed.
3. **Look before saying done.** 1440, 1024, 768 and 320, light and dark, then say which width was checked. Why: no broken screen reaches her.
4. **Measured, never typed.** Every number comes from its source, or says "Not measured". "Done" or "complete" comes with the count checked against the source and what is missing; partly is said as partly (1 Dec 2026). Why: one wrong number or a done that isn't makes her doubt all of them.
5. **Private stays private.** No client names, personal items or keys in the repo. Client folders stay off until the safety review passes. Why: the repo is public.
6. **Nothing leaves without her yes.** No push, merge or publish. No button merges into main. One integrator commits, by path. Why: main changes only when she does it.
7. **Don't break a running job.** Read the runs before restarting CHIP. Port 6006 is for CHIP's runs. One browser check at a time. Why: a stopped run wastes her usage.
8. **Plain words.** State words (Failing, Needs work, Healthy), a short title, the key words marked, no branch names or PR numbers, never quote her back. Why: she scans, she doesn't read.
9. **One look.** One status dot, one style of drawer, card, list and tool row everywhere. No sparkles. Woman emoji for people. Why: every new mark is a new thing to learn.
10. **Her words decide.** Write a decision into the rules the same turn, with its date and why. If she repeats herself, the rule was missing. Why: she says it once.
11. **Add nothing she didn't ask for.** Delete what you replace, list every new file, suggest extras in one line. Less is more (1 Dec 2026): CHIP reads as over-designed, so every pass on a page removes boxes, repeated numbers and extra labels before it adds anything, and a brief says what not to do. Why: less to review, and a calmer screen she can scan.
12. **Keep the cost down.** Short builder sessions on the cheapest model that has passed that job; show the model before Start. Why: usage costs her money and energy.

### Which note to read

| Working on | Read |
|---|---|
| Work board, Needs you, her 24 Nov review | `~/DEV/chip/docs/rules/work-board.md` |
| Side menu, header, phone, Mac app | `~/DEV/chip/docs/rules/navigation.md` |
| Components page | `~/DEV/chip/docs/rules/components.md` |
| Health, audits, fix plans, the demo | `~/DEV/chip/docs/rules/health.md` |
| Any drawer or report | `~/DEV/chip/docs/rules/drawers.md` |
| Lists, tables, cards in a row | `~/DEV/chip/docs/rules/lists-tables.md` |
| Charts, Processes | `~/DEV/chip/docs/rules/charts-processes.md` |
| Figma, the code build | `~/DEV/chip/docs/rules/figma-build.md` |
| Release, Mac app signing, cost | `~/DEV/chip/docs/rules/release-cost.md` |
| Before writing any UI; checks, answers, relay, the integrator | `~/DEV/chip/docs/rules/process.md` |
