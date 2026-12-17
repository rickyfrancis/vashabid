# Issue 87 Implementation Log: shadowing

## What was achieved

- **Learners repeat German sentences after native recordings** on `/{locale}/shadowing`, ten a session: listen, repeat
  in a pause as long as the recording, speak along, repeat with the text hidden. Speed, loop, replay, skip and next all
  work by keyboard.
- **They can record themselves and compare.** The attempt plays right after the native recording. It never leaves the
  page, and the microphone is off again after every attempt. Without one the session works the same.
- **"Shadow" on every recorded sentence**, on word, grammar topic and reading pages, opens the session on it.
- **Sentences shadowed per day** are a figure of their own in the progress view. Reviews and the streak don't change.
- **Visitors can use all of it**; nothing is kept for them.
- **The privacy policy says so**: the shadowed sentences, and that a recorded voice is neither sent nor stored.

## How it was implemented

See "Shadowing (#87)" in `docs/architecture.md`. In short:

- `src/features/shadowing` has a pure state machine (`session.ts`), a player that carries it out (`player.ts`), the
  choice of sentences (`choice.ts`) and the records (`service.ts`, `repository.ts`).
- **The judgement of comprehensible sentences is the learning engine's** (`judgeSentence`), and a sentence is the same by
  `sentenceIdentity`, as in the sibling rule.
- **`shadowed-sentences`** is owned like read marks. A unique index on learner, sentence and day makes two requests one
  record.
- **Only the shadowing page's headers changed**: `microphone=(self)` and `blob:` for media.

## Tests added

- Without a browser: the session (`session.test.ts`), the player with a fake audio element, clock and recorder
  (`player.test.ts`), the microphone's tracks (`browser-recorder.test.ts`), the choice, the service, the actions.
- On a real Postgres: reads and writes, two requests at once, the account's download, the migration up and down.
- `tests/e2e/shadowing.spec.ts`, with Chromium's fake microphone and a recording made in the test: a whole session by
  keyboard, an attempt while every request is watched, a refused microphone, plain HTTP, a failing recording, a visitor,
  the "Shadow" links, Bangla.

## What can be learned

- **A browser takes the microphone's permission from the page it loaded**, not from one the app moved to without
  loading. A `Link` to the shadowing page would open it without a microphone. Links to it are plain `<a>`s.
- **Chromium's fake microphone needs both flags**, the fake device and the fake question. With the first alone,
  headless Chromium answers "not supported", which looks like a missing microphone. `=deny` on the second refuses.
- **The generated `down` fails** when a table goes with `CASCADE` before its constraints, as in #97 and #107. Running it
  up, down and up again finds it.

- **A step as short as a test's recording is missed by looking now and then.** Playwright looks up to a second apart. The
  page now notes every step for the test.
- **A click before React has taken over the page is lost.** A test that ran many times showed it. The start button is
  disabled until then.
- **Whatever the learner waits for can arrive after they have left.** More sentences did, and played on the next page.
  All news now carries the number of what it answers, and leaving always makes that number old.
- **"Today" can change between two requests that belong together.** A rating after midnight UTC made a second record. The
  first request now answers its record, and the rating names that; it can change a record but never make one.
- **Stopped is not dropped.** The recorder kept the last attempt's audio until the next one. Whether memory is let go can
  be tested: a `WeakRef` and the garbage collector, which Node turns on at run time.

## Measured on the full import

133,417 examples and 15,100 reading sentences, 5,825 of them recorded; a learner with 6,000 known words and 2,000
sentences shadowed before; on the development machine, warm:

| What | Queries | Time |
|---|---|---|
| Reading all recorded sentences | 1 | about 80 ms |
| The days they were last shadowed | 1 | about 10 ms |
| Choosing a session, with the first row | 4 to 5 | 115 to 250 ms, 360 ms the first time |
| The learner's state, loaded on every page that judges sentences | 5 | about 550 ms |

The number of queries depends on neither the vocabulary nor the number of sentences.

## Known follow-ups

- The Bangla texts need a native check. They cover the interface only: the sentences' translations stay English (#43).
- If a first save reached the server but its answer was lost, and the learner rates or tries again only after midnight
  UTC, the sentence is kept for both days: the browser cannot know the record, and may not name a day.
- The choice reads every recorded sentence for each session. That is fine at today's number of them; with many times
  more it would want a limit per batch.
