#!/usr/bin/env bash
# Stall watchdog: exits with "STALL: <worker>" when a running worker's worktree has had no file change for 45 min.
# Run it in the background; restart it after handling a stall. Never stop it with pkill -f.
#   scripts/coord/stallwatch.sh [worker-to-skip ...]
source "$(dirname "$0")/env.sh"
cd "$WORKTREES" 2>/dev/null || exit 0
skip=" $* "
while true; do
  for w in */; do
    w=${w%/}; [ "$w" = "*" ] && continue
    case "$skip" in *" $w "*) continue ;; esac
    { [ -f "$w/.coordination/report.md" ] || [ -f "$w/.coordination/blocked.md" ]; } && continue
    recent=$(find "$w" \( -name node_modules -o -name .next -o -name test-results -o -name playwright-report \) -prune \
      -o -type f -mmin -45 -print -quit 2>/dev/null)
    started=$(find "$w/.coordination/brief.md" -mmin +45 2>/dev/null)
    if [ -z "$recent" ] && [ -n "$started" ]; then echo "STALL: $w"; exit 0; fi
  done
  sleep 300
done
