# Issue 177 Implementation Log: exercise player A in the new design (reading, listening, mock exams)

Slice 7 of the interface redesign (spec #167). Shown where the `players` area is on (admins always); everyone else sees
today's pages.

## What was achieved

- A **player** for one task: a bar (way out, the part's name, save state, clock, progress), the text or recording beside
  the questions on wide screens and behind a Text / Questions switch on narrow ones, and an answer bar.
- **Reading, listening, mock exams** in it: answer keys for choice, true/false and matching (matching as letter keys, with
  "Clear answer" to leave it open again, as the list allows), the recording controls, the question before leaving while a
  recording plays, hand-in, and results with marked keys. The mock result reuses today's page with the new item cards.
- Behaviour is today's: the same hooks run both designs.

## How it was implemented

- The behaviour of the screens moved into hooks (`useEndQuestion`, `useExamPhase`, `usePracticeRecording`,
  `useExamRecording`, `useRecordings`, `useSchreiben`, `useTimeTelling`, `useLeaveGuard`); today's screens use them and
  look as before.
- Generic parts in `src/components/player/` with `src/styles/player.css`; no exam imports, for slice 8 to reuse.
- While a player is on the page, CSS hides the app's header, navigation and footer. Inside it, the colour names of
  today's components (word panel, letter editor, points forms) point at the theme's tokens, so they follow theme and mode.
- A player page is not put in `AppFrame` (slice 4): the player names the page itself and takes the whole screen.

## Tests

- `components/player/player.test.tsx`: the frame, save state and answer keys.
- The screen tests of reading, listening, mock and mock result run over both designs: the same saves, timing, hand-in,
  results, reload and hanging-save cases.
- `tests/e2e/exam-player.spec.ts`: players off; reading, listening and a mock in the new design with keyboard, a save
  in flight, a reload, today's page on the same attempt, axe in 4 themes x light/dark at three widths, layout shift,
  360 px and snapshots per theme.

## What can be learned

- What only a browser showed: the loading state still had the app's header (layout shift), the font fallbacks named a
  font this machine does not have, an old fixed green failed contrast in dark mode, and a scrolling text with nothing
  to focus could not be reached by keyboard. A fresh page load is what layout shift has to be measured on.
- Running a screen's existing tests over its redesign is the cheapest proof that only the look changed.

## Known follow-ups

- The begin pages of reading and listening keep today's look.
- The Sprechen pages of a mock and the letter editor are for slice 8.

## Review round

- On phones and tablets the recording stays under the bar, with icon buttons that keep their names, and holds the room
  of its tallest turn; the answer bar repeats the "press Play" prompt.
- Under exam conditions "Hand in" asks once. The save state is quiet until the first answer and speaks only of a failed
  save and its recovery. The Text / Questions switch returns to where each side was read.
- A button that removes itself has to hand its focus on; a state said about a German answer belongs in a description
  with its own language, not in the key's name.
