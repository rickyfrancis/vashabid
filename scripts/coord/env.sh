# Sourced by the coordination scripts: tool paths and shared settings.
export NVM_DIR="$HOME/.nvm"
node_bin=$(ls -d "$NVM_DIR"/versions/node/v24.*/bin 2>/dev/null | sort -V | tail -1)
[ -n "$node_bin" ] && export PATH="$node_bin:$PATH"
export COREPACK_ENABLE_DOWNLOAD_PROMPT=0
# ${BASH_SOURCE[0]} in bash, $0 when sourced from zsh
VASH_ROOT=$(cd "$(dirname "${BASH_SOURCE[0]:-$0}")/../.." && pwd)
COORD=$VASH_ROOT/.claude/coord
WORKTREES=$VASH_ROOT/.claude/worktrees
# Ports 5432 and 3000 are taken by other projects on this machine, so the coordination Postgres gets its own.
PG_CONTAINER=vashabid-coord-pg
PG_PORT=55432
PG_URL_BASE=postgresql://payload:payload@localhost:$PG_PORT
# Read-only copy of the Wörter database (from a worter db-* release), shared by all workers.
WORTER_SNAPSHOT=$COORD/worter/worter.db
