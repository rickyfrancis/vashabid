# Issue 261: prepared tests, print, and the answer sheet for mock exams

Part of #255, on top of #256, #257, #259 and #260.

## What it does

An admin prepares a test from outside for everybody: link or book, name, parts, and the right answers marked on the
answer sheet. Learners begin it with one tap on the start page, or are offered it when they enter its link. The sheet
can be printed on A4, filled in or empty. A mock exam done on paper can have its marks typed in on the sheet, and a mock
on the screen can be answered on the sheet, beside the tasks on a computer and instead of them on a phone. Terms:
`GLOSSARY.md` (Prepared test, Mock exam).

## How

- **Prepared tests** (`sheets/prepared.ts`, `…/practise/sheets/prepare`): an outside test with no learner, as #256 made
  room for. The page is for admins who have the exam; to everybody else it is not found, and its actions ask again.
  "Take from the list" is a flag beside the parts in their JSON (`parseTestParts`), so old rows stay as they are and no
  migration was needed.
- **A changed key** (`sheets/key-change.ts`): an `afterChange` hook of the collection scores the sheets of every learner
  again in the same transaction, so the admin panel does it too. Sheets whose result or shown answers changed say since
  when.
- **Print** (`ui/print-copy.tsx`): a copy of the sheet for paper only, portalled to the body, made when the browser says
  it is about to print. The rest of the site is hidden while it is there.
- **Mock on paper** (`mock/sheet-marks.tsx`): the sheet draws the mock's own numbers and boxes; the form sends the same
  `m-<number>` fields to the same action.
- **Mock on the screen** (`mock/with-answer-sheet.tsx`): the sheet calls the same `answer` of `useAttempt` as the tasks
  do, in both players. The tasks stay on the page while the sheet is shown, so recordings, clocks and saving are
  untouched. In the player of the new design a text and its questions stand under each other while the sheet is there:
  beside each other they were three thin columns.
- **First tries** (`sheets/first-tries.ts`, from #259): a learner's own sheet of a video and the prepared test of the
  same video are two tests with two ids, so the rule groups them by their source, the `same_as` column. That is the video
  id, else the address as compared elsewhere; for a book it takes in the test's name, as all tests of a book share their
  address.

## With Schreiben and the exam clock (#260)

- A prepared test offers no Schreiben of its own. The one tap on the start page begins it without letter or clock; the
  offer under an entered link takes what is ticked in the form.
- Paper has no field to scroll: the printed letter is text on ruled lines that go over as many pages as it needs. The
  tasks, clocks and grade are not printed. An empty sheet has the lines where Schreiben is ticked.
- A background of a box that breaks across pages is painted on the first page only, unless the box has
  `box-decoration-break: clone`.

## Small things from review

- A save of a test takes its row after the shared lock, before Payload reads it, so that an admin's edit of a learner's
  own test does not write back the key from before a check of that moment.
- A key that knows one of richtig and falsch as wrong is read as the other being right.
- **Tests from outside are edited one at a time**, also in the admin area: an edit of several names none whose row could be
  held, and Payload would write back the keys it read before a learner's check changed one.

## Tests

- Postgres: `sheets/prepared-postgres.test.ts` (no key before hand-in, rescoring from both places, who may prepare).
- Components: the prepare page, the start page's prepared tests and empty sheet, the print copy, the marks on the sheet,
  the sheet of a mock in both players.
- Browser: `exam-answer-sheet-prepared`, `exam-answer-sheet-print` (A4 and the number of pages of Chromium's own PDF),
  `exam-mock-answer-sheet`.

## What can be learned

- Chromium takes the paper's size from a plain `@page` rule, not from a named one. The rule is put on the page with the
  print copy, so it holds only where there is a sheet to print.
- `page.pdf()` prints as the screen looks after `emulateMedia({ media: 'screen' })`; `media: null` gives it back.
- A form's `action` empties the form when the action has answered. A form that keeps its values calls the action itself
  in `onSubmit`, and keeps `action` for the time before React has the page.

## Known follow-ups

- The sheet of a mock has no Schreiben page, as decided: the page #260 builds is for outside tests.
