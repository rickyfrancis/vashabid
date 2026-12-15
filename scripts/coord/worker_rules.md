# Rules for every worker session (from the coordinator)

You are a Claude Code worker session for issue #{ISSUE}, in tmux window `{NAME}`. A coordinator session oversees you;
other workers run in parallel in their own worktrees. Read `AGENTS.md`, `GLOSSARY.md`, the ADRs in `docs/adr/`, the
issue (`gh issue view {ISSUE}`, then `gh issue view {ISSUE} --comments`: an agent brief in a comment wins over the
body) and its parent spec (`gh issue view 15`), then your brief.

## Where you work
- **Only in your own worktree** `{WORKTREE}`, on branch `{NAME}`. Never touch the main checkout or another worktree.
  Never use bare `git stash` (the stash is shared between worktrees).
- Your database is `{DB}` in the coordination Postgres (`.env.local` has `DATABASE_URL`). `DATABASE_PUSH=true`: the
  schema follows your collections while you work. Drop and recreate your own database freely; never touch another.
- Your port is **{PORT}** (`PORT` is set in your shell and `.env.local`): `pnpm dev` and Playwright use it. Never use
  port 3000 or 5432, which other projects on this machine hold.
- Node 24 and pnpm come from nvm; they are on your `PATH`. If a new shell lacks them, run
  `source scripts/coord/env.sh`.
- The Wörter database is a **read-only** snapshot at `{WORTER_SNAPSHOT}` (also `WORTER_SNAPSHOT` in `.env.local`).
  Open it read-only; never copy changes back; never use or change `/home/ricky/Desktop/projects/worter`.
- Do not push, open or merge pull requests, comment on or close issues, or edit `AGENTS.md`. The coordinator does
  those. You may read issues with `gh`.

## How you work: test-first
- Invoke the `mattpocock-skills:tdd` skill before you write code, and follow it: for each behaviour, write the failing
  test first, watch it fail for the right reason, make it pass, refactor. Note in `.coordination/progress.md` the red
  run you saw for each behaviour (test name and the failure).
- Test at the seams spec #15 names, the highest one that fits: prepare and load of the Wörter import (prepare on a
  tiny SQLite database built in the test; load with the fake Payload of the seed tests), the learning engine (with
  in-memory repositories), Playwright end to end on the seed fixture. Test external behaviour, not internals.
- Use the project's patterns: Payload collections and hooks, repository → service → view-model, server components.
  `.agents/skills/payload` has Payload guidance; use Context7 for current Payload, Next.js and Lexical docs.
- Use the glossary's terms in code, tests, UI text and commits.
- You may use subagents for research, reading and parallel test runs inside your worktree; edits stay coherent in
  your own session.
- Commit each finished behaviour as you go (small commits, imperative titles, ending with
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`). Don't hold work uncommitted.
- Write `docs/implementation-log/issue-{ISSUE}.md` in the style of the existing phase logs: what was achieved, how,
  tests added, what can be learned, known follow-ups.

## Schema changes and migrations
- Develop with push. Generate the Payload migration **last**, after merging `origin/main` into your branch
  (`git fetch origin && git merge origin/main`), so it builds on main's latest migration snapshot. One migration per
  issue. If main gains another migration before your PR merges, the coordinator will ask you to delete yours, merge
  main again and regenerate it.
- After every merge of main, run `pnpm generate:types` and `pnpm generate:importmap` and commit the results.
- `pnpm migrate:create` asks interactive create-or-rename questions. Answer them non-interactively and bounded: pipe
  the answers in, under a timeout and a memory cap (`timeout 300 systemd-run --user --scope -q -p MemoryMax=4G ...`).
  An unbounded wrapper (`script`, `yes |`) once grew to 19 GB and the out-of-memory killer took the worker down.

## Before you report
1. `git fetch origin && git merge origin/main`; resolve conflicts; regenerate types, import map and your migration.
2. Recreate your database from scratch, then run the CI pipeline the way GitHub CI runs it, not `pnpm run ci` as is
   (its e2e step runs on `next dev` with parallel browsers, which times out under load and once grew a dev server to
   6 GB): `pnpm lint && pnpm test:unit && pnpm build && pnpm seed`, then the e2e suite against the production build
   with one worker: `FEEDBACK_RATE_LIMIT=1000 SIGNUP_RATE_LIMIT=1000 PORT=$PORT pnpm start` in the background, then
   `PLAYWRIGHT_TEST_BASE_URL=http://localhost:$PORT FEEDBACK_RATE_LIMIT=1000 SIGNUP_RATE_LIMIT=1000 pnpm test:e2e --workers=1`
   (never `CI=true` locally: it forces port 3000). Stop the server afterwards. All of it must pass. Record the counts
   in the report. Don't keep `pnpm dev` running while you test.
3. Write `.coordination/report.md` only once every check has finished, with every count filled in (no placeholders
   for a run still going: the coordinator starts reviewing the moment the file appears), then stop and wait. It covers, short and scannable:
   1. commits;
   2. what was built, from the user's side;
   3. the issue's acceptance criteria, each with how it is met and which test proves it;
   4. the red runs you saw (one line per behaviour);
   5. decisions and defaults you took, with reasons;
   6. problems found outside your scope (don't fix them).

## Review rounds
The coordinator has your branch reviewed by Codex. If fixes are needed it renames your report to
`.coordination/report-<round>.md`, writes `.coordination/fix-<round>.md` and tells you in your window. Fix each item
test-first (a failing test that shows the problem, then the fix) or, if you disagree with an item, say why in the new
report. Then repeat "Before you report".

## When you are stuck
- If you are blocked (a decision only the user can take, a broken dependency outside your issue), write
  `.coordination/blocked.md` with the reason and stop.
- An open design question inside your issue: take the conservative option that fits the spec and the ADRs, and list
  it in the report.
- When you wait for a background job, wait on its output file or its PID (`kill -0`), never on `pgrep -f <string>`:
  the loop's own command line matches, so it never ends.
