# Issue #214: exam key on exam content and attempts

## What was achieved

- Every exam content collection and every exam attempt has an `exam`: `dtz-b1` or `lid`, from one registry of exams
  (`src/features/exams/registry.ts`).
- Reads of content and attempts give only their exam's documents. Learners see no change.
- An exam bundle may name its exam in `bundle.json`; the import stores it and replaces only that exam's content. The
  catalogue of "Leben in Deutschland" questions is stored as `lid`.
- [ADR 0012](../adr/0012-several-exams.md) records the model and what a new exam needs.

## How it was implemented

- `collections/exam-field.ts`: the one field, used by ten collections.
- Import keys are unique within an exam (`indexes: (exam, importKey)`), so two exams may both hold `form-1`. The update
  rules take an `exam`: they look only at its documents and at the import conflicts on them.
- Repositories and reading functions take the exam's key with a default (`dtz-b1`; `lid` for the catalogue and the
  tests), so no page changed.
- Readiness and the tasks finished today read the exam's attempts and the "Leben in Deutschland" tests: the plan covers
  both.

## Tests added

- Two exams side by side on a real Postgres: every content reader, and every attempt repository with its writes
  (`src/features/exams/`).
- The checker on `bundle.json`; the import of a second exam with the same keys, what it retires and its conflicts.

## What can be learned

- A conflict found by import key alone stops being one document's once keys are unique per exam only.
- A required field with a default is still required by Payload's types for `create`.

## Known follow-ups

- The admin area lets a form hold a task of another exam; the site then leaves the form out as incomplete.
- Study marks are keyed by the letter's key without the exam: a second exam with study letters needs it.
- The learner's lists of letters and spoken answers are not filtered by exam (their tasks' exam is the only one there
  is for them today).
