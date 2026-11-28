# Running the ready-for-agent issues in parallel

How a coordinator session implements the `ready-for-agent` issues (the sub-issues of spec #15) with parallel worker
sessions. The start prompt is `scripts/coord/START_PROMPT.md`.

## Roles
- **Coordinator:** one Claude Code session in the main checkout, inside a tmux session. It does no issue work
  itself. It picks the next issues, writes briefs, starts workers, has each branch reviewed by Codex, sends fixes
  back, opens and merges the pull requests, cleans up, and keeps the board current.
- **Workers:** one fresh Claude Code session per issue, in its own tmux window, git worktree, Postgres database and
  port. They work test-first. Their rules are `scripts/coord/worker_rules.md`, copied into each worktree with the
  worker's name, issue, port and database filled in.
- **Reviewer:** Codex (`codex review`), run by the coordinator with `~/.codex` or `~/.codex-maria`.

## Files
- `.claude/coord/` (git-ignored): `STATUS.md` (the live board and log), `briefs/<name>.md`, `reviews/`, `ports`,
  `codex-account` (the Codex account in use), `codex.log` (reviews and usage limits), `worter/` (the Wörter snapshot).
- `.claude/worktrees/<name>/` (git-ignored): the workers' worktrees, each with `.coordination/` (rules, brief,
  progress, report, fix requests).
- `scripts/coord/`:
  - `env.sh`: Node 24 from nvm, the coordination Postgres (container `vashabid-coord-pg`, port 55432, because 5432
    and 3000 are taken by other projects on this machine), paths.
  - `db.sh up | create <name> | drop <name> | list`.
  - `snapshot_worter.sh [tag]`: downloads the newest worter `db-*` release (private repo, `gh` auth) into the
    read-only snapshot and checks its hash.
  - `new_worker.sh <name> <issue>`: worktree off `origin/main`, database, port, `.env.local`, `pnpm install`, the
    Matt Pocock skills, and a Claude Code session in a new window of the current tmux session.
  - `review.sh <name> <issue> <round>`: Codex review against `origin/main`; switches account on a usage limit; exit 3
    = both accounts limited.
  - `codex_probe.sh codex|codex-maria`: is this account usable again?
  - `finish_worker.sh <name>`: after the merge, removes the window, worktree, branch, database and port, and updates
    `main`.
  - `stallwatch.sh`: exits with `STALL: <name>` when a worktree has had no change for 45 minutes.

## Order of work
- An issue can start when every issue it is blocked by is closed (GitHub's native "blocked by":
  `gh api repos/rickyfrancis/vashabid/issues/<n>/dependencies/blocked_by`).
- Among the issues that can start, take first those that block the most other open issues, directly and
  transitively. That keeps the critical path (#16 → #17 → #18, then the content and learning chains) moving.
- At most 4 workers at once (each runs a dev server, a build and Playwright).

## Loop per issue
1. **Brief** `.claude/coord/briefs/t<n>.md`: the issue and its goal (all acceptance criteria), what it may touch,
   the decisions already taken that apply (earlier reports, comments), what is out of scope. Keep it short; the
   worker reads the issue and the spec itself.
2. **Start** `scripts/coord/new_worker.sh t<n> <n>`, then a background watcher on the worker's
   `.coordination/report.md` or `blocked.md` (wait on the files; never a `pgrep -f` loop).
3. **Check** the report and the branch yourself: the criteria, the tests, the red runs, the migration.
4. **Review** `scripts/coord/review.sh t<n> <n> <round>` in the background. Triage the findings (use a subagent to
   verify a doubtful one against the code). Valid findings → `fix-<round>.md` in the worker's `.coordination/`, rename
   its report to `report-<round>.md`, and tell the worker in its window (`tmux send-keys -t :t<n> "<message>" Enter`).
   Repeat until the review has no blocker or important finding left (at most 3 rounds; after that, decide and record
   the open items on the issue).
5. **Merge:** the branch must contain the current `origin/main`
   (`git merge-base --is-ancestor origin/main t<n>`); if not, the worker merges main, regenerates its migration and
   types, and re-runs `pnpm run ci`. Then push the branch, open the PR (`Closes #<n>`, a summary from the report, the
   review rounds), wait for CI, and squash-merge with `gh pr merge --squash --delete-branch`.
6. **Finish** `scripts/coord/finish_worker.sh t<n>`, update `STATUS.md`, start the next issue.

## Codex accounts
- `review.sh` uses the account in `.claude/coord/codex-account` and switches to the other on a usage limit,
  logging it in `codex.log`.
- When **both** are limited (exit 3), tell the user (a push notification if available, and a line in the
  conversation) which accounts are limited, so they can reset them. Keep the other workers going; finished branches
  wait for review. Probe with `codex_probe.sh` every 30 minutes and resume as soon as one is usable.
- Never merge a branch without a Codex review.
