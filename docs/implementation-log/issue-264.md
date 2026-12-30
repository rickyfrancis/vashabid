# Issue 264: a letter written after a study letter, checked by AI

## What it does

In the Write mode of a study letter, **Check my letter** has the learner's own text checked as a teacher would: every
mistake is marked in the text, put right and explained in English and simple German, with what is good, what to work on
next, and whether the letter reaches B1 (points of the exam's Schreiben, B1 from 15 of 20). Then the learner writes it
again, from an empty box or from the text, and the next check says how many points it changed. Earlier checks stay to read.

The letter is held against the task and the level B1, **never against the study letter**: that one is not sent, and the
instructions say that other ideas and another order are fine.

## How

- `src/features/exam-area/study/check/`: `instructions.ts` and `verdict.ts` (the grader of letter practice plus all
  corrections, `good` and `next`), `grader.ts` (the request), `desk.ts` (its desk for the grading runner), `service.ts` and
  `repository.ts`, `mark.ts` (where a correction stands in the text), `letter-check.tsx` and `checked-letter.tsx`.
- Attempts are in a collection of their own, `exam-study-attempts`, named by the study letter's key, so they outlive an
  import. They count neither for readiness nor for the plan of the day.
- The grading runner of letter practice checks them, with its leases, agreement, access and money limits (ADR 0009). It
  now also takes desks whose rows have no exam task (`withoutTask`).
- The draft stays on the device as before. Only pressing the button sends it, under a name (`take`) that makes a request
  sent twice one attempt. The same text is not checked twice.
- Writing again sets a text that was not checked aside, with the draft on the device (`earlier` in `modes/draft.ts`), until
  the learner clears it.
- One additive migration.

## Tests

- Unit: `mark.test.ts`, `verdict.test.ts`, `answer-request.test.ts`, the collection. Components: `letter-check.test.tsx`.
- Postgres: `check-postgres.test.ts` (service and runner with the fake provider), `migration-issue-264.test.ts`.
- Browser: `tests/e2e/exam-study-check.spec.ts`, 360 px, every theme and mode, with made-up answers of the server.
- By hand with the real provider, on five invented letters for the example task: a good letter unlike the study letter
  (20 points), one with a point missing (18), a short correct one (13), one with many mistakes (10), another topic (0).
  Each took 16 to 26 seconds and 5 to 8 cents.

## Known follow-ups

- The grades are an estimate until the grader is calibrated with letters rated by people, as in letter practice.
- Corrections are not turned into review cards.
