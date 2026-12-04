# CHIP

A workbench for a design system, on your own machine. CHIP reads the system's code, tokens, specs and docs, runs its checks, and shows its health, its gaps and the work in progress in one app. It is built from BELLA, its own design system, and opens on BELLA as a working example.

![CHIP's Health page on a fresh clone, reading BELLA](docs/first-screen.png)

## What you need

- macOS (the only system tested so far)
- [Node](https://nodejs.org) 20.19 or newer, and git
- Optional: [Ollama](https://ollama.com) for Ask, CHIP's local answers (`ollama pull qwen3:8b` and `ollama pull nomic-embed-text`). Without it, everything except Ask works.
- Optional: [Claude Code](https://claude.com/claude-code) and the [GitHub CLI](https://cli.github.com), for runs and pull requests. CHIP only uses them when you ask it to.

## Run it

```sh
git clone https://github.com/emcdanie/chip.git
cd chip
npm run first-run
```

Then open <http://localhost:3100>. Next time, `npm start` is enough.

`first-run` uses Node alone and is safe to run again. It:

1. installs CHIP's packages,
2. looks for BELLA (`bella-parts` or `bella`, in `~/DEV` or beside the `chip` folder) and, if none is there, clones it from GitHub beside `chip`, on the branch named in `.bella-ref`,
3. installs BELLA's packages,
4. makes `server/.env` from `server/.env.example` (model names; keys stay empty),
5. builds the app and starts the server.

The server listens on your machine only. Nothing you connect leaves it unless you hand a question to Claude yourself.

## What you see first

The Work board: ideas, what is next, what is running and what shipped, read from the git history and checks of the projects CHIP knows. Health, System and Not again show BELLA's real numbers: checks that pass, contrast pairs, drift between Figma, specs and code. A number CHIP cannot measure says "Not measured"; it is never made up.

To bring in your own system, press **New**, then **Project**: connect its folder, or say in one line what it is. CHIP shows what it understood and the plan, makes nothing until you approve, and then offers **Accept** or **Undo**.

To point CHIP at another BELLA checkout, use **Connectors › Folders** or set `BELLA_DIR`.

## Commands

After `npm link`, from any folder:

| Command | Does |
|---|---|
| `chip ask "…"` | Answers from your sources with a local model, sources listed |
| `chip sync` | Re-reads BELLA and rebuilds the search index |
| `chip audit` | Re-reads BELLA and prints every failing check |
| `chip status` | Models, index size, last sync |

Optional pieces (Notion, other models, private clients) and every setting: [`server/SETUP.md`](server/SETUP.md).

## Where things live

```
app/           the app, built only from BELLA's parts and tokens
server/        the local server: checks, search, runs, the folders CHIP reads
bin/chip.mjs   the terminal commands
scripts/       first-run, the BELLA sync and CHIP's own checks
data/          what CHIP last read from BELLA
```

## Credits

CHIP draws on ideas from Brad Frost, Nathan Curtis, TJ Pitre, Vitaly Friedman, Maggie Appleton, Hardik Pandya, Romina Kavčič, Mark Cianfrani, Dan Donald, Emily Campbell and Projects by IF.

## License

MIT, see [`LICENSE`](LICENSE).
