# Issue 256: an answer sheet for tests from outside the site

Part of #255.

## What it does

From Practise a learner starts an **answer sheet** for a YouTube video, a web page or a book, whole or single *Teile* of
*Hören* and *Lesen*. The sheet looks like the exam's, filled with the learner's details, in two looks. Boxes follow the
exam's correction rule with a few seconds to undo, and a question can be flagged as unsure. After handing in, the learner
checks the sheet against the test's solutions; what they say becomes the test's key, which scores a repeat by itself. A
finished check can be corrected, and every sheet of that test follows. Terms: `GLOSSARY.md`; why tests are never copied:
ADR 0014.

## How

- Pure modules in `src/features/exam-area/sheets/`: `table.ts` (numbers, boxes, Teile), `pen.ts` (the correction rule),
  `source.ts` (what was typed: video, link or book), `check.ts` (check, key, score).
- A sheet is an exam attempt of kind `sheet`; the test it was done for is in `exam-outside-tests`, which learners can't
  read through the API. `service.ts` and `repository.ts` hold the rules that need the database. The row of the outside
  test is locked while a sheet is begun or settled, so two taps begin one sheet and two checks agree on one key.
- Saving reuses the attempts' `useAttempt`, now generic over what an answer is: a mark (letter, filled boxes, unsure) or a
  statement of the check. Routes, not server actions, so that one tap never waits for another.
- Before the hand-in the page gets only *that* a test has a known key, never an entry of it.
- The sheet's paper colours are its own (`src/styles/answer-sheet.css`); what is around it uses the site's tokens.
- One migration, additive, with what the later steps of #255 will use (letters of a sheet). It adds a database trigger, so
  that a learner's tests go with their account whatever code deletes it: a test without a learner counts as prepared.

## Tests

- Unit: the four pure modules.
- Postgres: the service (`sheets-postgres.test.ts`), routes and actions for this and another learner
  (`boundary-postgres.test.ts`), the migration up and down with rows (`migration-issue-256.test.ts`), account download and
  deletion.
- Components: the sheet in its three states, the start page, the card on Practise in both designs.
- Browser: `tests/e2e/exam-answer-sheet.spec.ts`, on a 360 px phone with touch and keyboard, a failed request, a second
  device, the repeat, the correction and another learner.

## What can be learned

- Payload's generated `down` for a new table with relations drops the table with `CASCADE` and then the constraints that
  went with it: run every `down` against a real database.
- A new value of a Postgres enum can't be dropped; the way down has to remove its rows and build the type again.
- Every page carries all interface texts, so a message group named `errors` puts `"errors":` into each of them, which
  `private-hosts.spec.ts` rightly takes for an API answer leaking to a public host.
- A key that learns can also forget: a correction takes a right letter back. So a sheet keeps, for every answer the key
  decided, that the learner confirmed nothing, and a confirmation is withdrawn for good once the key calls the letter
  wrong. Judging by the key alone would turn such answers into points later. A randomised test over checks and
  corrections found the second case (`check.test.ts`).
- Statements and pages grow older than the key: checks stay open, windows are not reloaded. The rule is at the top of
  `check.ts`. A statement about one test has to lock that test's row first, or it can be held against the old key.
- A full-page screenshot shows a sticky bar in the middle of the page; look at a screen-sized one too.

## Known follow-ups

- A change the server has not confirmed is lost if the page is reloaded meanwhile (the same as for the other attempts).
  The page says to keep it open.
- Prepared tests can be entered in the admin area only; there is no list of them for learners yet.
- Video in the page, results and readiness, Schreiben and the exam clock, and printing are later steps of #255.
