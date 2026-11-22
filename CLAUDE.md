# CLAUDE.md: CHIP

CHIP is the local bridge for the BELLA design system (`~/DEV/bella-chip-theme`). The app in `app/` uses BELLA components and tokens only: no hex values, no px font sizes in `app/src`. BELLA's `AGENTS.md` wins on conflict, except CHIP's relay paths and the import style `@bella/components/<Name>/<Name>`. `emcdanie/chip` is public: no client names, personal items or `.env`. Who CHIP is for: [`docs/CHIP-jobs-to-be-done.md`](docs/CHIP-jobs-to-be-done.md).

**Read first, every session:** this block, then the "READ FIRST" block of `~/DEV/bella-chip-theme/docs/agents/maintaining.md`, then the section here for your page. Briefs paste both blocks verbatim and quote her words as written.

Rules are filed by the thing they cover, each with its date and the reason it serves her. How a rule came about: `docs/reference/decisions-while-away.md`, "Rule history, moved from CLAUDE.md, 23 Nov 2026".

## READ FIRST: how CHIP shows things (23 Nov 2026)

- **Nothing sends her out of CHIP.** A report, plan, audit or log opens inside the drawer or panel on the page, never a new tab or a raw file. Why: she will not read a file in another browser pane.
- **A drawer is a reading surface**, like History and the chats: a short title, one plain line, the data as a picture or chart first, then the explanation in short bullets with the few key words marked, and the action at the right edge. Never a bare list of sentences, a markdown dump or table pipes.
- **A report is explained, not pasted**: summary, what it means for her, what to do first, then detail on request. Its numbers come from the saved report, never typed.
- **Selecting and marking up works from the board and from every list**, one at a time or all at once.
- **Before showing a drawer, panel or report**, the builder checks it against this block and says which line each part meets.

## Before writing any UI (9 Nov 2026)

BELLA's rules do not reach this repo by themselves. Every time, before touching `app/src`:
- Read `~/DEV/bella-chip-theme/AGENTS.md` in full. That checkout is the BELLA CHIP builds against; never read or edit `~/DEV/bella`.
- Import from `@bella/components/<Name>/<Name>`, not `kit`, where BELLA has the component. Never restyle a BELLA component from outside.
- Before writing code, list which BELLA component does each job and which CHIP page pattern you reuse. No new class family. If nothing fits, stop and name the gap; a missing part goes into BELLA first, never invented in a page.
- Check every width from 320 to 1440, and with the Work drawer open, then look at it.
- Never say "on system" without the output of `node scripts/on-system-guard.mjs`. The dashboard number is `npm run check:system`.
- No sparkles anywhere (22 Nov, a repeat): no sparkle emoji, Sparks or Stars icon, or sparkle effect, in CHIP, BELLA parts, stories or mocks. The guard checks. Exception: the official Claude mark, unchanged (BELLA Icon name=Claude), in orange or white on an orange tile.
- No dark cards (15 Nov): call-out cards use one of the light tints; which tint goes to her as pictures.
- Actions end on the right edge (14 Nov): in a card or banner the last button lines up with the right edge of everything above it, and the space above the buttons is bigger than the space between lines of text.
- Notices are one-line bars (16 Nov, picked A): light tint at the top of the content, message left, action at the right edge; stage content centred in its card.
- App regions are separated by a visible line (14 Nov): white sidebar and header, warm work area, a line you can actually see (not a 1.2:1 hairline).
- Little text (12 Nov): a card is a title, one line and a status; more goes behind a click or into a picture.

## Drawers and reports

- Drawers come out over the content, as approved (14 Nov); a review's suggestion never changes an approved layout, it goes to her as a pictured question. A drawer too small to show the picture is wrong; drawers resize.
- Every button that starts an agent run opens its plan first (approve, edit or close), a running run has Stop, and no button pre-types or runs a git push. Starting work shows a result to Accept or Undo, never an empty chat.
- The Terminal can detach into a movable floating window and dock again (22 Nov).
- Progress follows Vitaly Friedman (22 Nov): none under 1 second, a skeleton for 1 to 3, a determinate bar for 3 to 10, and for long work a bar plus a status line of steps done and left, run in the background. One spinner per page at most.
- The keyword marker (22 Nov) goes on the few words a skimmer needs: what changed, the number, the outcome; never on the title or part name. No whole sentence is bold: where a part bolds its title (Step, ListRow), pass a short title and put the sentence in regular text.
- Talking to agents (22 Nov): say who answers (name, model, own avatar, never posing as a person); short answers; buttons and presets beside the box; older chats collapse, bits can be pinned; reasoning shown is adjustable; earlier versions restorable; long tasks a full page, working alongside the side panel, quick asks a widget.
- Ideas, mock first and no build until she has seen it (21 Nov): the likely next question as grey text in each composer (Enter sends); onboarding with no forms (connect a folder, say what the project is, CHIP builds it and shows a result to Accept or Undo).

## Charts

Like Apple's Health, Fitness and Weather (22 Nov): precise and technical, restrained colour. The approved 8-rule chart language (gridlines, bars, number and unit, colours, callout, progress, rows, mini chart) applies to every chart so no mock feels inconsistent. Page: /screens/2026-11-22-dataviz/.
- Style: thin dashed gridlines; rounded bars, round-capped lines; the big number with a small-caps unit above; a scrubber with a callout; trend arrows in a tinted circle; mini bar sparkline on summary cards; rings; glow only on the active data. Hover or scrub shows the value; D/W/M/Y animates.
- One chart per question: Health, number against target. Drift, sorted bars, never a pie. Needs you, a short list. Gates, columns per half hour with failures red (picked "C, Apple style"), never a line across gaps. Tasks, a bar plus the step running. A part over time, a dated timeline. What uses a part, a ranked list. Component checks, one row per check (picked "C, Weather rows"). Network and flow charts only on Processes.
- A value shows against its target in its own unit (7:1, not a percent). Scales start at zero; labels sit on the data; colour is never the only signal. Every chart has a table and one-line summary behind it, works by keyboard, respects reduced motion, and always prints the main number.
- At most three chart types per page, five colours per chart; one meaning per colour everywhere (green pass, yellow needs you, red fail, blue target and selection). No pie or donut for comparing.
- Each chart card ends on one grey line: source and when it ran; commit ids sit behind the link.
- Lexend for sentences, Geist Mono for numbers only. Two text sizes in a chart, no rotated labels, rounded numbers.
- System health: picked B, "only some parts of this"; show the earlier gauge mock beside the current one before replacing either. Gate on the dashboard: no.

## Lists and tables

- Tables (picked A, 22 Nov): swatches, contrast pills, usage rings. Lists are flat rows, labels always shown.
- A component list is judged by how fast she finds a known component and the next "Needs work" one (15 Nov): search first and always visible, grouped by her task (Needs work, pinned, all), not by BELLA category.
- Dashboards show insights, not data (22 Nov): highlights top left say what changed and what to do. Every chart answers a named question and points to a next step; five or fewer key items per view; things you compare sit side by side; headings start with their keyword. Show freshness (cached figure with its time if live data is missing). Numbers carry a change arrow and sparkline; alerts have "Why this?"; skeletons, not spinners; a view is shareable by URL. Columns can be hidden, pinned, reordered.
- Needs you is a mark-up view (21 to 23 Nov): each item shows its picture large with A or B, thumbs and a comment, so she goes through the list in one pass or takes one, then sends. It opens inside CHIP as the full review page over the board with Next and Back, Choose one or all, and one Send all to POST /answers; the pane resizes, zooms and pans. Why: 29 items wait. Not a checkbox bar. `NeedsYouView.jsx`.

## Work board

The board shows the workflow we use every day, refined, not a new one (22 Nov). You talk to your agents; each task they take is a card.
- Every card shows how far along it is: steps done, the step running now, what is left, updated as the agent works. This matters most, because without it nothing seems to be getting done.
- A card that needs her opens its review page (see Needs you above).
- Lanes follow her Notion BELLA Roadmap (plain words for where a thing is): Ideas, Next, Now, Shipped, Not doing; cards carry an area tag (Tokens, Components, Figma, Docs, Accessibility, Tooling & gate). Components needing work are cards too; dragging one into Now starts the work.
- Dragging sets order in Next and moves an idea toward Now, pauses a running task and picks another up; every drag has a "Move to" menu. Order and pause are saved and agents follow them.
- One row of tools above the board like Notion's: Filter, Sort, Search, New task; only tools that work with real data.

## Components page

- B, the studio layout (22 Nov): the object big in the middle, a thin tool column beside it (zoom, fit, light/dark, mark up), lists left, details and assistant right, a strip below. The board moves and zooms, the right card resizes (23 Nov).
- The studio shows, for the selected component and variant: gaps (Figma vs code parity, drift, contract, contrast, stories, a11y), how readable it is to AI, last audit, lint findings, blast radius (what uses it), suggested fixes, and every check we run with its latest real result (gate, contract parity, contrast, spec validation, figma-doc-check, on-system guard, data sweep, pixel, craft, clip, inspection skills, and TJ Pitre's figma-console lint, audit, parity and accessibility tools, run only when no session writes through the Bridge). One search. A/B picks open in Playground.
- Its main job is updating everything from one place: a fix goes to code, Figma or both, specs, Storybook and docs follow, each step shown as it lands. History is bulleted, one type size. Every Accept, Undo and edit is kept so suggestions improve.
- Documentation is read live from Figma and the spec as structured rows (purpose, use and don't use, states, anatomy, tokens, interaction, motion, accessibility, development, decisions as a dated timeline), only current values.
- Anatomy pins have a red leader line to a label, and clicking one changes something on screen (23 Nov; reverses "pins only"). Why: a bare number doesn't say what it points at.
- Do and Don't and How to use show pictures on the stage. Fix "include" must do something; Add file key reads the key from a Figma link; Projects open the new board (23 Nov).
- The strip below follows her MediSync reference: large bright thumbnails, current one outlined in selection blue, arrows right of the title.

## Navigation

- One side menu, like Notion (picked C, 22 Nov): one menu in plain words is easier to follow than an icon rail plus a project panel of branch names. The earlier narrow icon rail is retired.
- Minimal chrome, like the Claude desktop app (22 Nov): the frame stays quiet. Small icon buttons in a row, each with tooltip and accessible name (menu toggle, back and forward, a few view switches); plain tabs, flat rows; the account at the foot of the menu as name plus plan.
- Top-bar search is basic (21 Nov): typing lists matching components and pages (name, where); click or Return opens; Cmd+K focuses; no filters, Ask answers or recents; reads GET /search.
- Under review (23 Nov, pending her pick): Health shows Work as its tab instead of Home; Components, Foundations and History become one System place; Playground stays its own.

## Processes

The System map is now Processes (22 Nov): a set of maps to pick from (agent map, design flow, skills map, audits, BELLA pipeline), so every process we run is visible. Layout like the Components workbench: maps left, a board you pan and zoom in the middle, step details right. Flat nodes joined by real connector lines that follow the nodes, never cards inside cards. It stays a board at every width, never a list.

## Health, audits and the demo

- Audits (22 Nov): CHIP app (product-inspection), CHIP Figma screens, BELLA system (ds-inspection), BELLA tokens (ds-token-architecture), accessibility, agents. One card each: score and trend, last run, red and yellow items, top three work orders, link to the report. "Run all" opens a plan first (audits, read-only, plan-usage cost). Reports save to `docs/reference/audit/<date>/`; unsaved counts as not run.
- Course skills run unasked (12 Nov): `ds-token-architecture` before any BELLA token change and weekly; `product-inspection` and `ds-inspection` weekly and before calling a page done; `ds-adoption-plan` before moving screens onto BELLA.
- The demo (Tue 24 Nov) works on :3160 with real data: Health stats and audits; the Work board with live progress; a card's review page (A or B, thumbs, comment); ask for a change and watch it happen; History with key words marked; check a component in the studio and send a fix. Sunday a full click test, Monday her look and a second test, Tuesday morning no changes unless broken. A failing demo step outranks new design.
- The heart is drift, gaps and making changes: drift shows real Figma, spec and code differences per part; gaps lists what BELLA can't do yet; a change goes from finding to approved plan to landing in code, Figma or both, with progress live. These work end to end first.

## Figma

- New mocks are built from BELLA instances (11 Nov); where BELLA has no part, name the gap and update BELLA first, on a new page. Doc pages follow BELLA's "Doc pages" section (12 Nov): pictures first, one-line leads, no tables, inside the docs shell, one sample before any rollout.
- Order. Until Tue 24 Nov: code first from her approved review-page pictures with existing BELLA parts, then the screens go into Figma matched to the code (22 Nov, picked A). After Tuesday: Figma first, every flow screen on system, audit, improve, her yes, then code (14 and 15 Nov). Why: she keeps the designs she has.
- Approved screens go on system as they are (13 and 14 Nov): rebuild from BELLA instances part by part, measured from the source, compared side by side at the same scale. Where a part can't match, adapt its Chip theme (Figma first, then code); never restyle from outside. The approved look wins over a BELLA rule (corners, shadows, fonts), but the floors stay: 44px targets, 16px reading text, AAA. Approved Flow screens are never edited; on-system versions go on a separate page, improved only where one fails accessibility or best practice, each change marked.
- Gaps get closed, not listed (14 Nov): a screen is not ready while any "BELLA can't match yet" remains; close it in BELLA and publish first. A brand or colour call goes to her as a pictured question. A difference with no named rule is wrong, never taste.
- Show before adding a control (15 Nov): a control not on the approved screen goes to her as A/B pictures first.
- CHIP · Dashboard work happens on "01 · CHIP flows" only (21 Nov), apart from the Icon swap.
- Every screen starts from the CHIP / Screen template (14 Nov), content only in its slots; a global change is made once, in the template or Chip theme. Space between groups exceeds space inside them.
- Layout (14 and 15 Nov): every frame in a named Section titled at top, screens left to right with arrows. Pages: Cover (Docs Kit Cover, Theme=Light, checked against Docs Kit 22:335), Approved, Working, Archive, with dividers; titles carry icon, number, date. Each section opens with the Docs Kit page header and holds its screens in Docs Kit cards, each labelled by an INT_Flow-title instance (511:19784), "Screen <n> · <name>". A stage grows to its tallest screen.
- Flows show where you click (15 and 17 Nov): a numbered dot on the exact element, an arrow to the next screen, one short note on why, as a native Figma annotation (Interaction, Behaviour, Accessibility, Data), not canvas text; red leader lines and red locator dot (BELLA rules/stage-and-anatomy.md); linked as a prototype. No extra note layers.
- Every BELLA part is machine-readable before use (14 Nov): any part, variant, property or token added or changed gets its spec the same session (`scripts/figma-spec-read.js`, then `node scripts/spec-build.mjs <Name> --figma <json>` in `~/DEV/bella-chip-theme`).
- Adding an icon means republishing the whole Icon set, then swapping old copies (16 Nov, third break): publish with Icon ticked, then unasked re-import each Icon key and swapComponent every older instance on all pages in Foundations and CHIP Dashboard until dupsLeft is 0, and only then ask her to click Update.
- A library change reaches the screens the same day (21 Nov): after every BellaComponents publish, the CHIP Dashboard writer accepts it, rebuilds any detached copy on the 01 screens and shows before and after.
- One writer per Figma file (12, 13, 21 Nov): calls under about 20s; `figma_navigate` with `lock: true` first; every script checks `figma.fileKey`; others use only the official Figma MCP while one writes. Why: extra writers closed the plugin only she can reopen.
- Measure from nodes and variables, never a screenshot; a 100% screenshot is proof only, and nothing is done until looked at.
- Her own Figma edits are the decision (22 Nov): compare with her latest published version before changing a part; keep her edit and make specs and code follow.
- Showing her (14, 18, 21 Nov): both pictures in view at once at the same scale, each linked to its 100% file, served by the `chip-review` preview (http://localhost:3122/...), never file://. Review pages name their flow and screen and show the approved original beside the new, never a test tool's diff. A message naming a part or finding links a localhost:3123 page with it pinned (red numbered pins), open in the browser pane.
- Before she sees it: a fresh agent checks it against the Doc pages rules, measured variables and her reference, rates reader clarity (interface-critique), and confirms nothing overlaps or floats loose. Search the Docs Kit, BellaComponents, covers and her Fabrik exports (`~/DEV/fabrik/exports/<component>/`, layout only) before making anything; after two rejected rounds of a visual, ask for a reference.

## Code build

- Code is built by page (18 Nov): BELLA tokens, then library parts in BELLA code, then the CHIP shell, then one page at a time with every state. Flows are the click-through test once their pages exist. Plan: `docs/plans/code-build-2026-11.md`.
- Docs are generated from specs, never hand-built (12 Nov): component doc pages come from structured specs (props, variants, states, anatomy, tokens; `docs/smashing-conf-nathan-curtis-2026-04-15.md`, `/spec-export`) rendered by a script, then `figma-doc-check`. Agents fix only what the check flags. Never ask whether to automate repeated work.
- Local CI: the local `.git/hooks/pre-commit` blocks hex or px font sizes in `app/src`, a failing `npm run app:build`, and NDA terms.

## Checks and process

**Everything earns its place** (4 Nov). Before anything goes on screen:
- Function: it helps her decide, fix, check, find or hand off, or it is cut.
- Real: real data only; where nothing is measured it says "Not measured".
- Next step: every item says why it matters (rule and source) and offers the action that follows; nothing is display-only.
- Measured, never typed (22 Nov; 19 of 45 numbers were wrong): every number, status and date is computed from its source on load, re-synced when BELLA moves, and checked by `scripts/data-sweep.mjs` before every report. No typed claims ("gate green").
- Nothing designed gets cut (22 Nov): each page's approved features are in `docs/reference/designed-features.md`; check it before and after every change; a missing feature is a fail, like a clip.
- Works means clicked (21 Nov): done only when an agent has clicked it on the running app (:3160) and seen it work; a picture or look-check is not proof. A click-through against `designed-features.md` runs before every report on CHIP code, and new designs wait while designed features don't work. It never presses anything that starts a paid run.
- Commit messages are user-facing (22 Nov): History shows them as each record's words and Why. First sentence: what changed for the person using CHIP and why it helps; no quotes of hers, no "batch N", no session names.

**Before a builder reports** (22 Nov): re-read the page's section of `designed-features.md` and the sections here; run `node scripts/on-system-guard.mjs` and the data sweep; click every feature touched at 320 and 1440; list the rules that apply and how each was met; commit by path. Anything a check can catch becomes a guard check; reviews stop after two clean ones. A mistake becomes a rule the same day, and a reversed rule is deleted; each report says which changed.

**Answers.** She answers in whichever session she is looking at. Right before every message to her, re-read `answers.json` and route every newer entry (cards and mark-up notes) first; read the linked sessions before saying "she hasn't said yes". A thumbs down with no note means find what is off yourself, fix, show before and after. Her latest answer replaces an earlier one. Before asking, grep `decisions-while-away.md` and both CLAUDE.md files; apply and cite. A decision she makes goes into this file the same turn, with date and the reason it serves her, never her quote.

**Relay.**
- Instructions arrive in `docs/reference/inbox/liam-next.md` (gitignored); on "go", read and do it, then move it to `docs/reference/inbox/done/<date>-<short-name>.md`. Reports go to `docs/reference/inbox/liam-report.md`: under 15 lines, then "Needs Elleta" (empty if none); screenshots in `docs/reference/screens/`, named in the report.
- Say it back first: when a request could mean two things, restate it in one line before building.
- Decide alone and log it in `decisions-while-away.md` (what, why, how to undo): what house rules already answer (highlight never dim, ochre for fill and highlight only, blue #2b8fd0 focus ring, 44px targets, BELLA's type floor), what passes the gate and contrast checks, tests, snapshots and docs. When rules or earlier answers settle a choice, make it and report; fix passes repeat until 5/5.
- Stop and ask only for: a brand change beyond an approved theme; removing or renaming a public BELLA API; git remotes or pushes; a gate failing after two fixes; a library publish. Never push or merge without her OK.
- Prove a step is hers before asking (12 and 14 Nov): show the evidence; only the publish window proves a publish is needed.
- Overnight runs never stop (12 and 22 Nov): no questions or messages; her-only steps (deletes of approved work, publishes, brand calls, two failed fix rounds) go on "Needs Elleta" with a picture and the run moves on. No new design work; builders finish and fix. A fresh agent then runs the full demo click test and a rules sweep and writes the morning report.
- Mechanical work (scripts, moves, screenshots, counts) runs on Sonnet; coordinators and fresh reviewers on the top model (12 Nov).
- Clean, not set aside (15 Nov): delete what you replace in the same step and list it (name, where, why). Her approved frames, components and screen pages wait for her to see the list.
- Shared checkouts (22 Nov): commit only your files by path, `git commit -- <paths>`; never a bare commit; leave nothing staged.

**Earned trust** (11 Nov): agents start as interns who suggest while she Accepts or Undoes. Low risk and high confidence: fix on a local branch, gates passing, one item she can Undo. Low risk, low confidence: draft and ask. High risk: never without her. A kind of fix moves up after 10 Accepts in a row with no Undo (CHIP's run log); one Undo drops it back. First kinds: a raw hex where a BELLA token exists, a px font size where a type token exists. Pushes, merges, remotes, BELLA's public API and brand never move past intern.

**Second review** (7 Nov): `npm run review -- <plan.md>` or `-- <git range> [repo path]` has Copilot challenge every plan and diff. Forward only findings you measured; "NOT REVIEWED" never counts as a pass.

**Security** (12 Nov): every route that changes something or calls a model refuses other websites (`server/lib/origin.mjs`) and has a test proving it. `npm audit --omit=dev` before each commit; `security-review` before any merge or push; no keys, tokens or `.env`.
