#!/bin/sh
# Create an isolated git worktree for one Claude session (or one task), so parallel sessions
# never switch branches, commit or deploy in each other's checkout.
#
#   sh scripts/new-worktree.sh <name>          # new branch <name> from origin/main
#   sh scripts/new-worktree.sh <name> <branch> # use / create <branch> instead
#
# The worktree lands in .claude/worktrees/<name> (git-ignored). node_modules is a symlink to
# the main checkout's, so no reinstall and no extra disk use; run `npm install` in the main
# checkout if package.json changes.
set -eu

name="${1:?usage: sh scripts/new-worktree.sh <name> [branch]}"
branch="${2:-$name}"
root="$(git rev-parse --show-toplevel)"
main_root="$(git -C "$root" worktree list --porcelain | sed -n '1s/^worktree //p')"
dir="$main_root/.claude/worktrees/$name"

if [ -e "$dir" ]; then
  echo "already exists: $dir" >&2
  exit 1
fi

git -C "$main_root" fetch --quiet origin
if git -C "$main_root" show-ref --verify --quiet "refs/heads/$branch"; then
  git -C "$main_root" worktree add "$dir" "$branch"
else
  git -C "$main_root" worktree add "$dir" -b "$branch" origin/main
fi
ln -s "$main_root/node_modules" "$dir/node_modules"

echo "worktree ready: $dir (branch $branch)"
echo "remove when merged: git worktree remove .claude/worktrees/$name && git branch -d $branch"
