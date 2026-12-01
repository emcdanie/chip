# Branching

How changes move in CHIP, in plain words. Ask your agent "where am I?" at any time; it should answer with the branch and what is on it.

## The branches
- **main**: what everyone on GitHub sees. Only the maintainer changes it, after looking at pictures of the change. It is protected: no force-push, no delete.
- **chip/whole**: where finished work is put together and checked before it goes to main.
- **chip/<short-name>**: one branch per job, made from `chip/whole`. A helper works in its own folder (a git worktree), so two jobs never edit the same files.

BELLA works the same way: its working branch is `chip/parts-dev`.

## The steps
1. Write the spec (`docs/SPEC-template.md`) and get it approved.
2. Make a branch and a worktree for the job: `git worktree add ../chip-<short-name> -b chip/<short-name> chip/whole`.
3. Do the work. Commit by path only (`git commit -- <files>`), so nobody else's files are swept in. The first sentence of the message says what changed for the person using it and why.
4. Run `npm run ship -- --spec <spec> chip/whole..chip/<short-name>`. Every line must say Pass.
5. The integrator brings the branch into `chip/whole`, checks it on screen, and shows pictures.
6. The maintainer presses Push. Nothing goes to GitHub any other way.
7. Delete the worktree and the branch once it has landed.

## Never
- Push, merge into main or force anything without the maintainer's yes.
- Rewrite history that is already on GitHub.
- Work in someone else's worktree.
