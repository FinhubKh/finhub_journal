# FinhubKH Journal — notes for Claude sessions

## Parallel sessions: one worktree each

More than one Claude session may work on this repo at the same time. They must never share a checkout: on 2026-11-29 one session switched branches in the main folder, committed another session's unfinished edit, and that session then deployed code nobody had reviewed.

- **Start every task in its own worktree.** Do not edit, switch branches, commit or deploy in the main checkout (`finhubkh_journal/`).
  ```bash
  sh scripts/new-worktree.sh <task-name>      # .claude/worktrees/<task-name>, branch from origin/main
  cd .claude/worktrees/<task-name>
  ```
  (Or use Claude Code's worktree tool, which also creates them under `.claude/worktrees/`.)
- **Commit only your own paths**: `git commit -- <paths>`, never `git add -A` / `git add .`.
- **Before merging, check `main` hasn't moved under you**: `git fetch origin`, then merge `origin/main` into your branch and re-run the checks.
- **Deploy only what you have reviewed**: before deploying, run `git log <last-deployed-sha>..origin/main` and make sure every commit in it is yours or reviewed. If not, stop and tell the user.
- When the branch is merged: `git worktree remove .claude/worktrees/<task-name>` and delete the branch.

## Checks

`npm test`, `npm run lint`, `npm run build` must pass before merging. Tests ignore `.claude/` (worktree copies).

## Deploying

The user has authorized merge → push → deploy without asking. Git-triggered Vercel deploys are blocked ("Account is blocked"), so a push alone does not update https://journal.finhubkh.com — deploy with the Vercel CLI from a clean `git archive` of `main` (never upload `.env*`). Steps: `.claude/skills/deploy/SKILL.md` (local, git-ignored).

Supabase (CLI linked to the only, live project): read-only queries are fine; migrations, deleting data or functions, and secret changes need the user's OK first.
