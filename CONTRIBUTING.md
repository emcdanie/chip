# Contributing to CHIP

CHIP is a local home base for the [BELLA design system](https://github.com/emcdanie/bella): it reads BELLA, runs its checks and shows what needs work. Thanks for helping.

## Before you start

- Set CHIP up with [`server/SETUP.md`](./server/SETUP.md).
- Read [`CLAUDE.md`](./CLAUDE.md): it holds the rules CHIP is built by.

## Ground rules

- **BELLA only.** The app in `app/` is built from BELLA components and tokens. No hex colours and no pixel font sizes in `app/src`. If BELLA lacks a part, open an issue in BELLA rather than building one in CHIP.
- **Accessible by default.** Text and controls meet BELLA's contrast floors, every control is reachable by keyboard, and targets are at least 44 by 44.
- **Measured, never typed.** Numbers on screen come from their source, or say "Not measured".
- **Nothing private.** No client names, personal details, keys or `.env` files.

## Workflow

1. Branch from `main`.
2. Make your change.
3. Run the checks:

   ```sh
   npm test
   npm run app:build
   ```

   For a change to a page, also check it at 1440, 1024, 768 and 320 wide, in light and dark.
4. Open a pull request using the template.

## Reporting issues

Use the issue templates: a bug, or an idea. Screenshots help.
