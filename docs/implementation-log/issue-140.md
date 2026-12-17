# Issue 140 Implementation Log: letters with a plan, a grade by AI and a second version

## What was achieved

- **A learner plans a letter, writes it and hands it in.** The plan has the greeting, the four points and the closing; phrases are
  there to look up and the words are counted. "As in the exam" shows only the task and a clock of 30 minutes.
- **No text gets lost.** It is saved while one writes and survives a reload, a long time offline, an ended session and another
  account in the same browser. When two windows have changed the letter, the learner reads both texts and chooses.
- **An AI grades it, after the learner has agreed.** The question says what is sent, to whom, what for and for how long;
  settings take the agreement back. The grade comes in the background, so the learner may leave.
- **The grade shows a level and points for each criterion**, with passages of the letter and at most five corrections at first.
  It says "practice estimate". The second version is graded too and compared with the first; then comes the model letter.
- **Without AI nothing is lost either**: each reason has its own message, and there are a checklist and the model letter.
- **`pnpm exam:calibrate`** compares the grades with known ratings and shows levels, points, spread, tokens and cost.
- **The plan for the day, the download, the deletion and the privacy policy** cover letters.

## How it was implemented

See "Writing practice" in `docs/architecture.md`, [`docs/exam-calibration.md`](../exam-calibration.md) and "Exam practice" in the
glossary. In short:

- `src/features/exam-area/writing/`, the page `exam/practise/writing/[task]` and the collection `exam-submissions`.
- **The evidence is checked by the schema.** A quote that isn't in the letter makes the answer invalid, and the AI layer already
  asks once more for an invalid answer.
- **A grade is never paid twice by accident.** A letter is taken with a lease. If the server stops, the letter waits again only
  if nothing had been sent; otherwise the learner decides.
- **No state in the program.** The start of the server has its own copy of every module, so who grades what is in the database.
- **The page gives each text its revision, not the server.** Trying the same text again keeps the revision, so a save that arrived
  without its answer is recognised, however long ago that was.
- **The page asks a route, not server actions**, so that a save that hangs can be broken off and tried again.
- **What a feature asks the AI is built in one place** (`src/lib/ai/request.ts`), for the site and for the calibration.

## Tests added

- `letter`, `grade`, `grader`: words, points, quotes, and letters with instructions in them that change nothing.
- `letter-keeper`: saving after a long time offline, with an ended session, another account, a second window, a full storage.
- `requests`, `answer-request`: the time limit, and what somebody is told who may not be here any more.
- `writing-postgres` (real Postgres): handing in, grading once with several servers and with two copies of the program, a server that
  stops before and after sending, failures, the second version, nobody else's letters.
- `writing-screen`, `ai-consent-form`, `practise-page-content`, `today-page-content`, `privacy-page-content`: what is seen, in both languages.
- `calibrate`: the highest cost first, how far off, what is refused.
- `tests/e2e/exam-writing.spec.ts` at 360 px on the production build: the whole way, offline, hanging, signed out and switched off, failures, without AI.

## What can be learned

- **A list of "my last revisions" that is cut is a time bomb.** The first version kept the last 20 in the browser. After some
  minutes offline the confirmed one was gone, and the learner's own text looked like one from another window.
- **The message of a database error holds the parameters.** Logging it would have put letters into the log.
- **The production server can be tested with a made-up AI without a switch in it.** A file loaded with `NODE_OPTIONS=--import`
  replaces `fetch` for the provider's address only. The real adapter runs, and no request leaves the computer.
- **Instrumentation has its own copies of modules.** A counter or a lock in a variable there counts for half of the program.
- **Next.js queues server actions.** A time limit in the page doesn't free the queue; only `fetch` can be broken off.
- **`crypto.randomUUID` is missing on pages without HTTPS**, such as a site in a private network; `getRandomValues` is there.
- **A second version needs no plan**: empty plan fields over the text only looked like work to do again.

## Known follow-ups

- The grades are not calibrated yet. Until then `IS_CALIBRATED` stays false.
- The phrases are a short list of our own. A larger private one needs a `phrases/` folder in the exam bundle and its import.
- Under exam conditions the page locks the text at 0:00, but the server doesn't enforce the time, and nothing is handed in by itself.
- Finishing a letter does not tick it off on Today; the learner does that, as for speaking.
- Photos of handwriting, an export for a teacher, exercises with single sentences and explanations in Bangla are not part of this.
