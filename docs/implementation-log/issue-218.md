# Issue 218 Implementation Log: a safer way back from the exam keys

## What was achieved

- After the migration of #214 goes down, up brings every document of the second exam back with its exam and key, and a
  second down works.
- Import conflicts follow their documents' keys, both ways.
- The migration imports no application code.
- `up` gives up after 5 seconds of waiting for a lock instead of holding up every reader behind it.

## How it was implemented

- All SQL is in `migrations/20261225_165438_issue_214_exam_keys.ts`; `src/lib/payload/several-exams.ts` is gone, and the
  tests import the functions from the migration.
- **Down** renames the key of *every* document of another exam, not only of keys two exams share: a key that is not
  shared would otherwise say nothing about its exam, and come back as DTZ B1's.
- **Up** splits off only the other exam's own prefix (`lid:`, and `dtz-b1:` among the catalogue questions), so a key
  that merely contains a colon stays whole. Attempts, audio and dictations take the exam of their task or form.

## Deploy notes

- Where the migration has run, nothing happens. Elsewhere, `up` leaves the same schema and data as before (compared as
  `pg_dump` output on a database with content from before the exams).
- A `lock timeout` error leaves the database unchanged: run `pnpm migrate` again (README, Migrations).

## Tests added

- `migration-issue-214.test.ts`: the lock timeout; down, up, down, up with a second exam's content, conflicts, a
  default-exam key with a colon.

## Known limitation

- A document of the second exam without an import key (written in the admin area) comes back as DTZ B1's.
