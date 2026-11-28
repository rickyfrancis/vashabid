#!/usr/bin/env bash
# Check whether a Codex account can run again after a usage limit, with a tiny prompt.
#   scripts/coord/codex_probe.sh codex|codex-maria      (exit 0 = usable)
set -uo pipefail
out=$(CODEX_HOME="$HOME/.$1" codex exec --skip-git-repo-check --ephemeral "Reply with the single word OK." 2>&1)
rc=$?
if [ $rc -eq 0 ] && echo "$out" | grep -q OK; then echo "USABLE $1"; exit 0; fi
echo "LIMITED_OR_ERROR $1: $(echo "$out" | tail -3 | tr '\n' ' ')"; exit 1
