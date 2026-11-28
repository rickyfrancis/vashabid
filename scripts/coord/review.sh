#!/usr/bin/env bash
# Codex review of a worker's branch against origin/main. Uses the Codex account in .claude/coord/codex-account
# (codex or codex-maria, i.e. ~/.codex or ~/.codex-maria) and switches to the other one on a usage limit.
#   scripts/coord/review.sh <name> <issue> <round>
# Exit 0: review written to .claude/coord/reviews/<name>-r<round>.md. Exit 3: BOTH accounts hit their usage limit
# (tell the user). Exit 2: another Codex error (see the .log file).
set -uo pipefail
source "$(dirname "$0")/env.sh"
name=$1 issue=$2 round=$3
d=$WORKTREES/$name
mkdir -p "$COORD/reviews"
out=$COORD/reviews/$name-r$round.md log=$COORD/reviews/$name-r$round.log
acct_file=$COORD/codex-account
acct=$(cat "$acct_file" 2>/dev/null || echo codex)
other() { [ "$1" = codex ] && echo codex-maria || echo codex; }
prompt="Review this branch against origin/main. It implements GitHub issue #$issue of rickyfrancis/vashabid (read it: gh issue view $issue), part of spec #15 (gh issue view 15). Check, in this order: correctness bugs; whether every acceptance criterion of #$issue is met; whether the behaviour is covered by tests at the spec's seams (prepare and load of the Wörter import, the learning engine, Playwright), testing external behaviour rather than internals; consistency with GLOSSARY.md and the ADRs in docs/adr/; Payload migrations and access rules; anything that breaks existing pages. Do not report style nits. List each finding with severity (blocker, important, minor), file:line, what is wrong and a concrete failure scenario. If there is nothing to report, write exactly NO FINDINGS."
git -C "$d" fetch -q origin
for attempt in 1 2; do
  ( cd "$d" && CODEX_HOME="$HOME/.$acct" codex review --base origin/main "$prompt" ) > "$log" 2>&1
  rc=$?
  if [ $rc -eq 0 ] && [ -s "$log" ]; then
    cp "$log" "$out"
    echo "$(date -Is) $name r$round reviewed with $acct" >> "$COORD/codex.log"
    echo "REVIEW_DONE $out (account $acct)"; exit 0
  fi
  if tail -40 "$log" | grep -qiE "usage limit|rate limit|quota|limit reached|too many requests|429|try again (at|in)"; then
    echo "$(date -Is) $acct hit its usage limit ($name r$round)" >> "$COORD/codex.log"
    acct=$(other "$acct"); echo "$acct" > "$acct_file"
    continue
  fi
  echo "CODEX_ERROR rc=$rc, see $log"; exit 2
done
echo "BOTH_LIMITED: ~/.codex and ~/.codex-maria both hit their usage limit; see $COORD/codex.log"; exit 3
