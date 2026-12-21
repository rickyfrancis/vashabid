# Issue 196 Implementation Log: study modes for study letters

## What was achieved

- A **mode switch** above the study letter: Read (default), Variants, Assemble, Write. The mode lives in the page's state
  and is not kept: a letter always opens in Read. Reading needs the letter's own views, so the other modes replace the
  controls, the letter and the tables below it (they stay in the page, hidden, so highlight and translations are not lost).
- **Variants**: the letter point by point; each variant span is a button whose name says its text, "option n of m" and that
  a tap gives another way to say it. The new sentence is announced politely; "Reset all sentences" puts everything back.
- **Assemble**: the opening, point and closing sentences, shuffled. Tap a sentence (it is selected, and said so), then
  "Place here" of the opening, a point or the closing; a placed sentence can be taken back. "Check" marks each sentence
  right or wrong in words, with the place that is right for the wrong ones (and for those not placed); "Again" shuffles.
- **Write**: the four points as a checklist, a word count (letter practice's `countWords`), a text box, "Compare" (her
  text beside the study letter point by point, stacked under 600 px), "Clear my text", and a line to letter practice.
  The text and ticks are kept in `localStorage` under `study-draft:<letter key>`; they are never sent or graded.

## How it was implemented

- `src/features/exam-area/study/modes/`: `assemble.ts` (items, seeded-by-injection shuffle, `checkPlaced`), `variants.ts`
  (cuts a sentence at its variants), `draft.ts` (the device store), and the client components `mode-switch.tsx`,
  `variants-mode.tsx`, `assemble-mode.tsx`, `write-mode.tsx`.
- **Changes to the reader's markup** (for the merge with #197): `LetterReader` lost the unused `modes` prop and gained
  `random` (the shuffle's luck, for tests); it holds `mode`; `<ModeSwitch>` and the three mode components stand where the
  `modes` slot was; `hidden={!reading}` is on the controls row, the `<article>`, and the two sections below the letter.
  The `tools` slot, the sentence markup and the audio comment are untouched.
- `.study-letter [hidden] { display: none }` in `study.css`, because the letter's own display rules would beat the attribute.
- No server action, route or migration: after one visit everything works offline.

## Tests added

`modes.test.tsx` (switch, cycling and reset, placing / taking back / checking / order / again, checklist, count, kept
draft, compare, clear, Bangla, privacy text), `assemble.test.ts` (items, shuffle, verdicts), the storage guard in the
privacy page test, and Playwright `exam-study-modes.spec.ts` (keyboard use, kept draft after reload, axe 0 and no overflow
at 360 px in four themes × light/dark with reduced motion, English and Bangla, stacked and side by side).

## What can be learned

- Content hidden with `hidden` stays in the page, so tests query inside the mode's labelled region.
- The privacy page test scans the source for browser storage: a new store must be registered there and in the privacy text.

## Known follow-ups

- Switching mode drops the progress of Variants and Assemble (only Write keeps its draft).
- A sentence placed in the wrong order is marked only against the sentences already placed in that place.
