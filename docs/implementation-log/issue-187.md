# Issue 187 Implementation Log: polish and accessibility sweep of the exercise players

Second half of slice 9 of the interface redesign (spec #167). Shown where the `players` area is on (admins always);
everyone else sees today's pages. No migration.

## What was achieved

- On narrow screens the recording that stays under the bar has a height limit, so the focused question stays clear of
  it, also below a notch. On a phone held sideways it goes with the page.
- Time that runs out with the hand-in question open closes it: the focus goes to the line that says so, then to the next
  part or the result.
- The test "Leben in Deutschland" is asked about as a test, not as a part.
- The question before leaving names what is waiting: a recording, a text, a typed turn or a photo.
- Speaking says its step once, in the bar; a screen reader still hears it with the heading.
- Reduced motion needed no new rule: the site's global one and the design system's (#184) cover the players. A test now
  holds that.
- A reload of a reading task no longer jumps as the theme's font arrives.
- The line about the time says "as soon as there is a connection" after the grace period only where something waits for
  one: unconfirmed answers or a hand-in that failed.
- Time running out does not take the focus out of an answer field; a refusal shown instead of the line takes it too, and
  what takes it is read once.
- The word review shows the card's number once, in the bar.
- A field taller than the room between the bars is not centred, so the line that was tapped stays in view. The room ends
  at an on-screen keyboard and begins below a stuck recording or part switch.
- The keyboard no longer lands on a control that the answer bar or the top bar covers (speaking, dictation and words
  did).

## How it was implemented

- `player.css`: `--rec-max` for the recording and the matching scroll margin; a landscape rule.
- `answer-bar.tsx` notes that its question was open when the time ran out. `mock-result-player.tsx` takes the focus when
  it arrives.
- `UnsavedGuard` takes `what`, which chooses the words.
- The locale layout puts the theme's font preloads in `<head>`.
- `player-frame.tsx` brings a keyboard-focused control to the middle where it lies partly under a bar; a taller one is
  scrolled only if none of it shows.

## Tests

- Unit: `answer-bar.test.tsx`, `unsaved-guard.test.tsx` (naming, and the handover between two holders).
- `tests/e2e/exam-player-polish.spec.ts`: one test per item above, the bar at 360 px and the leave question with the
  service worker.
- `tests/e2e/exam-player-sweep.spec.ts`: one test per exercise and width, the two languages side by side. The matrix:

  | Width | Axe | Overflow | Keyboard's order, visible focus, not under a bar |
  |---|---|---|---|
  | 440, 1536 px | 4 themes x light/dark | each look | yes |
  | 360, 2048 px | Coded light and dark | each look | yes |

  All of axe's rules run at the first look of a state; then those a look can change (contrast, links in text, target
  size), as in #184.
- `tests/e2e/exam-player-states.spec.ts`: loading, error, offline and time-up, with a picture of each per theme.
- The two older player specs share `tests/e2e/support/player.ts`.

## What can be learned

- `ReactDOM.preload` called in a server layout after an `await` reaches the browser with the page's data, not in the
  head. A font asked for that late swaps in after the text is up. A `<link rel="preload">` in `<head>` does not.
- A cap on a sticky element and a scroll margin taken from the same variable keep the two in step without measuring.
- A browser does not scroll to a focused control that is within the window, though a sticky bar covers it; `scroll-margin`
  and `scroll-padding` did not cure it in every case. An accessibility sweep should check that the focused control is not
  under anything, not only that it is drawn differently.

## Left as it is

- With several things waiting, the question before leaving names the first.
- Today's page (the `players` area off) keeps its own line about the time.
