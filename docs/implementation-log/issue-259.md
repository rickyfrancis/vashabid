# Issue 259: what finished answer sheets say — results, readiness and learning from mistakes

Part of #255, on top of #256 and #257.

## What it does

- **Score.** Each wrong answer takes one reason (unknown word, too fast for *Hören*, fell for a trap, misread, guessed).
  A table says how often each came up, on this sheet and on all. Below it stand the answers that were unsure but right,
  and, where the flag was used on the sheet, those that were sure but wrong. A bad test is left out with one tap.
- **Results.** The finished sheets with day, test, parts, points and whether it was the first try, or which Teile counted. Each Teil over time
  with the B1 line, and the weakest Teil of late with what that is based on and a way to practise it.
- **Readiness.** The first try of a Teil counts for *Hören* and *Lesen* like the site's own tasks.
- **Today.** An open sheet is offered to go on with.
- Two points left from #257: a Teil stays ticked on the start page, and nothing takes a tap before the page can answer.

Terms: `GLOSSARY.md` (Answer sheet); how results count: ADR 0014.

## How

- **No migration.** `reasons` (by question number) and `leftOut` join the sheet's JSON.
- **First tries** (`sheets/first-tries.ts`): per Teil, not per sheet. A Teil is a first try where no sheet of the same
  test finished before had it, left-out ones too. Worked out when read, from `finishedAt`, which a correction keeps. The
  stored `attempt_number` still speaks of the sheet as a whole ("Attempt 2 of this test").
- **Readiness** (`readiness/evidence-repository.ts`): a new evidence kind `sheet`, up to two pieces a sheet. An area with
  a new Teil counts by the questions of its new Teile; one with none is a repeat. A sheet left out gives none. The rule
  of enough evidence is untouched.
- **Over time** (`sheets/over-time.ts`): first tries, not left out. "Of late" is the newest sheets until 12 questions of
  a Teil; fewer than 8 is "not enough yet"; the weakest is the lowest share among those with enough and below B1's.
- **Reasons** (`sheets/reasons.ts`): kept only for wrong answers; a correction that makes one right takes its reason on
  every sheet of the test.
- **Charts**: one line a Teil with a dashed B1 line, described for a screen reader, with a table saying the same. One
  series, so nothing hangs on colour.
- **Today** (`design/continue-card.ts`): after an open mock exam, the sheet comes first where it was begun after every
  open reading and listening task. The old design has a card of its own, only while a sheet is open.
- **Before ready** (`sheets/ui/use-is-ready.ts`): the sheet's containers are `fieldset`s, disabled until React has the
  page. Its CSS selects direct children, so no wrapper was added. `role="presentation"` keeps them from being read as
  groups.
- **A tap that was not saved** (`ui/score-mistakes.tsx`): once the last tap of its kind is answered, the screen shows what
  the server said it holds, and says so under the question concerned. A page that comes anew replaces every answered tap.
  An answer that never came is not a refusal: the screen says it cannot tell and loads the page anew, once there is a
  connection (without one, a refresh makes Next leave the page).

## Tests

- Unit: over time and the weakest Teil (`over-time.test.ts`); first tries per Teil through `results-postgres.test.ts`.
- Components: the score's chips, counts and leaving out (`sheet-screen.test.tsx`), the Results section, Today in both
  designs, the not-ready state, the ticks.
- Postgres: `results-postgres.test.ts` (readiness, repeats, left out, correction, reasons, the list), the two new actions
  in `boundary-postgres.test.ts`, the account download.
- Browser: `tests/e2e/exam-answer-sheet-results.spec.ts` at 360 px, and in the new design four themes, light and dark;
  held scripts in `exam-answer-sheet-video.spec.ts`.

## What can be learned

- A test that imports a module which loads the Payload config at the top talks to the development database, not to the
  one `realPayload` makes. Import such modules in `beforeAll`, after it.
- `fieldset disabled` disables all it holds, and CSS by class keeps working when a `div` becomes one.
- A count kept per sheet (`attempt_number`) says nothing right about a sheet that repeats only some of its Teile.
- `break-words` does not narrow a table cell; `overflow-wrap: anywhere` does.
- A `Button` has `transition` and dims when disabled, so enabling it at hydration fades it in on every load, and axe,
  run in that moment, finds too little contrast. The sheet's buttons and Start take no transition of their opacity.

## Known follow-ups

- The counts of reasons have no way to what they are about: a list of the questions behind "too fast" would.
- On the start page "Do it again", "Throw away" and "Change" still do nothing until the page is ready. Nothing is lost.
