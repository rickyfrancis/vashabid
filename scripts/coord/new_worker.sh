#!/usr/bin/env bash
# Start a worker for one issue: a worktree off origin/main, its own database and port, dependencies installed, the
# Matt Pocock skills enabled, then a Claude Code session in a new window of the current tmux session.
# The session runs in its own systemd scope capped at 10 GB, so a runaway process is killed there, not machine-wide.
#   scripts/coord/new_worker.sh <name> <issue>      (needs the brief at .claude/coord/briefs/<name>.md)
set -euo pipefail
source "$(dirname "$0")/env.sh"
name=$1 issue=$2
brief=$COORD/briefs/$name.md
[ -f "$brief" ] || { echo "no brief at $brief" >&2; exit 1; }
[ -n "${TMUX:-}" ] || { echo "run this inside the coordinator's tmux session" >&2; exit 1; }
session=$(tmux display-message -p '#S')
d=$WORKTREES/$name
cd "$VASH_ROOT"
git fetch -q origin
git worktree add -q -b "$name" "$d" origin/main
# a free port from 3101, not used by another worker or any process
touch "$COORD/ports"
port=3101
while grep -q " $port\$" "$COORD/ports" || ss -ltn | grep -q ":$port "; do port=$((port + 1)); done
echo "$name $port" >> "$COORD/ports"
"$(dirname "$0")/db.sh" create "$name"
cat > "$d/.env.local" <<ENV
DATABASE_URL=$PG_URL_BASE/vashabid_$name
PAYLOAD_SECRET=$(openssl rand -base64 32)
DATABASE_PUSH=true
PORT=$port
# Read-only Wörter snapshot; point the Wörter import's local-path override at it.
WORTER_SNAPSHOT=$WORTER_SNAPSHOT
# The seed loads the invented exam word list only where this is true (never on the live sites).
SEED_EXAMPLE_EXAM_WORD_LIST=true
ENV
mkdir -p "$d/.coordination"
# /tmp on this machine is a 16 GB RAM-backed tmpfs: four workers' Playwright profiles and Claude Code's task output
# filled it once and stopped every session (ENOSPC). Give each worker a temp directory on disk instead.
tmp=$HOME/.cache/vashabid-coord-tmp/$name; rm -rf "$tmp"; mkdir -p "$tmp"
sed -e "s|{NAME}|$name|g" -e "s|{ISSUE}|$issue|g" -e "s|{PORT}|$port|g" -e "s|{DB}|vashabid_$name|g" \
  -e "s|{WORTER_SNAPSHOT}|$WORTER_SNAPSHOT|g" -e "s|{WORKTREE}|$d|g" \
  "$(dirname "$0")/worker_rules.md" > "$d/.coordination/common.md"
cp "$brief" "$d/.coordination/brief.md"
(cd "$d" && pnpm install --frozen-lockfile --prefer-offline >/dev/null && echo "dependencies installed")
(cd "$d" && claude plugin install mattpocock-skills@claude-plugins-official --scope local >/dev/null && echo "skills enabled")
tmux new-window -d -t "$session:" -n "$name" -c "$d" -e "PATH=$PATH" -e "PORT=$port" -e COREPACK_ENABLE_DOWNLOAD_PROMPT=0 -e "TMPDIR=$tmp" -e "CLAUDE_CODE_TMPDIR=$tmp" \
  "systemd-run --user --scope -q -p MemoryMax=10G -p MemorySwapMax=2G claude --permission-mode auto -n vashabid-$name 'You are a worker session for issue #$issue. Read .coordination/common.md, then .coordination/brief.md, then the issue (gh issue view $issue, and gh issue view $issue --comments: an agent brief in a comment wins over the body) and its parent spec #15, and carry out the brief exactly, test-first. Work autonomously: do not ask questions; take the conservative default and note it in the report. To wait for a background job, wait on its PID (kill -0) or its output file; never loop on pgrep -f, which matches the loop itself.'; exec zsh"
echo "started $name (#$issue) in window $session:$name, port $port, database vashabid_$name"
