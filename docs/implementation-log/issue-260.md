# Issue 260 Implementation Log: answer sheet, Schreiben and the exam clock

## What was achieved

- At the start of an **answer sheet** a learner can pick *Schreiben* and paste the letter task: the situation and its
  four points, task A alone or A and B. The sheet has a third page with the box A or B and lines to write on. The letter
  is saved as it is typed.
- After the hand-in the letter is graded as the site's own letters are, by the pasted task's points, with the learner's
  consent and the account's AI feature. A person's points can be entered instead or in place of the grade, and stand
  before it. Without AI that is the only way.
- An **exam clock**, off by default: *Lesen* 45 minutes, *Schreiben* 30, each begun by the learner and held by the
  server. At its end that part locks and the rest goes on.
- *Schreiben*'s points of 20 and its level stand beside *Hören* and *Lesen*, never added to them.

## How it was implemented

- **The letter is a row of `exam-submissions`** with `sheet` and `sheetTask` and no `task`, kept by the same
  `LetterKeeper` as every other letter. So a reload, a failed request and two devices behave as they already did, and
  grading, consent, corrections, mistake cards and a person's points are the existing ones. No migration: #256 had made
  the room.
- **Rows without a task are new**, so every reader and writer of the collection was gone through. Two counted them
  wrongly: readiness took a sheet's letter for a letter of one of the site's tasks, and the weekly email counted a letter
  that had not been written yet.
- **The clock** is a few pure rules beside `item-tasks/rules.ts`, with the same grace for an answer on its way. Its start
  and end are in the sheet's own JSON, by the server's clock. The page counts down from what the server said last.
- **The hand-in order matters.** The page first has the letter and the crossed box saved; the server hands in the letter
  before the sheet, so that a failure leaves the sheet open.
- **The pasted task** goes to the AI as data, marked off like the learner's text.

## Tests added

- Pure rules of the clock and of a pasted task.
- Real-Postgres tests of the whole way on the server: two devices, a repeat, consent, grading with the fake provider,
  person points, clocks, deletion.
- Component tests of the sheet's Schreiben page, the clocks, the finished sheet and the start page.
- `exam-answer-sheet-letter.spec.ts`: a phone, a stand-in for the AI's provider and shortened clocks, and the new states in
  four themes, light and dark, with axe.

## What can be learned

- A server action that the page shows optimistically is not done when the box is crossed. A browser test that reloaded
  at once lost it, and so could a quick hand-in: the hand-in now waits for it.
- A collection that gets a second kind of row needs each of its queries read again, also those that never join the
  column that is now empty.

## Known follow-ups

- Readiness does not count the letter of an answer sheet yet (#259 owns readiness).
