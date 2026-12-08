#!/usr/bin/env bash
# After a worker's PR is merged: close its window, remove its worktree, branch, database and port, update main.
#   scripts/coord/finish_worker.sh <name>
set -euo pipefail
source "$(dirname "$0")/env.sh"
name=$1
cd "$VASH_ROOT"
tmux kill-window -t ":$name" 2>/dev/null || true
# `gh pr merge --delete-branch` may already have removed the worktree and the local branch.
[ -d "$WORKTREES/$name" ] && git worktree remove --force "$WORKTREES/$name"
git worktree prune
git branch -D "$name" 2>/dev/null || true
"$(dirname "$0")/db.sh" drop "$name"
sed -i "/^$name /d" "$COORD/ports"
rm -rf "$HOME/.cache/vashabid-coord-tmp/$name"
git checkout -q main && git pull -q --ff-only origin main
echo "finished $name; main at $(git log --oneline -1)"
