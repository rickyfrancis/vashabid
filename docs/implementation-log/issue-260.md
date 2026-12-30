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
- **Nothing typed vanishes unseen.** Where the letter takes no more (the clock ran out, another device handed in) and
  this browser has a newer text, the sheet shows it with a way to copy it, then and after a reload, and the first tap on
  *Yes, hand in* says so instead of handing in. It is the card of the site's own letters, with its own reason.
- **The sheet's saves have no lock**, so the hand-in reads and tries again when one lands in between, and hands the
  sheet in only once the letter is no draft.
- **The box A or B is the server's.** The page takes it over when it reads the letter, and reads it once more before the
  hand-in.
- **The dock offers one start**, that of the clock whose page is in view; a clock that runs stays on every page.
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
- "Saved" must mean that the server has it. A letter that is closed also has nothing left to save, and treating the two
  alike let the sheet be handed in over words that had never arrived.
- A collection that gets a second kind of row needs each of its queries read again, also those that never join the
  column that is now empty.

## Known follow-ups

- The sheet's saves have no lock of their own; the hand-in tries again instead.

## After #259 was merged

- **A sheet's letter counts in Schreiben**, as evidence of the sheet's own kind: its points, a person's before the AI's,
  `first` where no earlier finished sheet of the test had a written letter. `first-tries.ts` stays the one place that
  says so: Schreiben goes through it as a Teil does, and only where something was written.
- **One rule for what is said** (`toldOfTries`): "First try", "Repeat" or "Counted: …" on the score and on Results. A
  first letter is not named as counted before it has points.
- **Left out** takes the letter along, also out of "Mistakes that come back". Its criteria and grammar topics are there
  as those of other letters.
- **The sheet's column stands in a `div` inside its `fieldset`** (`sheet-layout.tsx`). With #259's `fieldset` as the
  column, Chromium left the paper (a container of queries) with nothing laid out whenever something was put above it in
  the same update as it changed: turning to Schreiben, or a letter that closes, on a narrow screen. Only the browser
  specs can see it, so they ask that the sheet is drawn wherever they check a page.

## Second review

- **A text taken over stays when the letter closes.** The keeper keeps such a text where the earlier page left it and
  lists it among those it goes on from, which closing dropped. Closing now spares the one the page goes on with, unless
  the server has that very text. This holds for the site's own letters too.
- **Written** means something on the lines, or a person's points. The queries ask the database for that as a flag, so
  readiness and Results read no letter for it.
- **The box A or B is asked for on the text that is handed in**: `handInStored` puts the question to each text it reads.

## Third review

- **The page's own taken-over text** also stays when the page comes back out of the browser's history, and when it was
  taken while a save was on its way. Every place that goes by `builtOn` asks whether this is what the page goes on with.
- **No estimate of an AI** beside a person's points for a letter too short to be read, on a sheet and on the site.
- **A thrown sheet's kept texts** go from the browser that throws it away. In another browser they stay up to 30 days, as
  any kept text does: finding them would take the server's list of every sheet's letter on the start page.

