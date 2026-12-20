# Issue 178 Implementation Log: exercise player B in the new design (writing, speaking, dictation, Leben in Deutschland, words)

Slice 8 of the interface redesign (spec #167). Shown where the `players` area is on (admins always); everyone else sees
today's pages.

## What was achieved

- In the player: the letter task (with the photos of a letter written by hand), speaking for two, alone and with the AI
  partner (also in a mock exam), dictation, the Leben in Deutschland quiz, cards and test, the quick check of the exam
  words and the word review.
- The bar holds the way out, the progress, the save state and the clock. The actions of speaking, Leben in Deutschland,
  dictation and the quick check stand in the answer bar.
- Leben in Deutschland uses the answer keys; its test and quiz end in the result head.
- While something recorded or typed is only on the page, leaving a player asks first.

## How it was implemented

- `components/player/task-player.tsx`: the player around today's screen. The screen asks whether it is in a player,
  leaves its own title row to the frame, and puts save state, clock and actions into the two bars (`InBar`,
  `InAnswerBar`). One component serves both designs, so saves, results and points are the same code.
- A player page returns the player alone, not inside `AppFrame` (#172), and `player.css` hides the frame's chrome.
- Today's buttons, cards and fields carry marker classes (`ui-btn`, `ui-card`, `ui-field`); inside such a player they
  take the theme's shape and colours.
- `features/exam-area/player/unsaved-guard.tsx` puts the mock exam's leave guard over the generic leave dialog.
- The leave guard arms once per page: however many parts want it, there is one history entry and one question. It lets go
  one microtask after the last of them, so that a handover in one render does not take the entry away and push another.
- A failed save is read out once: in a player by the bar, the line on the page is then only seen.

## Tests

- `components/player/task-player.test.tsx`: the frame and the two slots.
- The screen tests of all these screens run over both designs (`src/test/designs.tsx`), each with a case for what only
  the player shows.
- `tests/e2e/exam-player-b.spec.ts`: players off; each exercise in the new design with keyboard, reload, today's page on
  the same data, the AI-graded letter and AI partner by the provider stand-in, axe in 4 themes x light/dark at three
  widths, layout shift, 360 px and snapshots per theme of each exercise (where the words are drawn by lot, fixed
  words stand in for them).

## What can be learned

- Once the app has a service worker (#169), `page.route` no longer sees a page's requests: a test that cuts the server
  off blocks service workers.
- Two users of a hook that changes the history are one more than a browser can take: the review found that a draft and a
  recording each pushed an entry.
- A test that asks the page whether it is in a player, and checks only then, passes without a player. Ask the test.
- Under exam conditions the player of slice 7 asks once before a hand-in, so the test "Leben in Deutschland" does too.
- Wrapping a screen whose behaviour is right is cheaper and safer than a second view of it: only what belongs to the
  frame has to be named.
- Only a fresh load in a browser showed that the dictation clips grew as their audio arrived; the player uses the
  controls of slice 7, which keep their room.

## Known follow-ups

- The lists (exam words, topics, dictations, the overview of Leben in Deutschland) keep today's look.
- `tests/e2e/support/player.ts` repeats helpers that `exam-player.spec.ts` has of its own.
