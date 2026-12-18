# Issue 149 Implementation Log: speaking practice alone, with our own speech-to-text, a corrected transcript and feedback

## What was achieved

- **A learner answers a task of *Sprechen* Teil 1 or 2 alone.** The questions come one at a time, as in the exam, without
  time to prepare. Each answer is recorded with the clock on the screen and a stop button, up to 2 minutes, and can be
  recorded again before going on. The task for two links to it; the plan for the day offers speaking every day.
- **Our own speech service writes down what was said**, in the background: the page shows that it is on its way and never
  waits on a request. A failed transcription can be asked for again; nothing is lost.
- **The learner corrects the transcript beside the recording.** The page says that the speech recognition may have put
  mistakes right without showing it, and that "ss" for "ß" is no mistake. Only a confirmed text is graded. Two windows or a
  lost connection never overwrite a corrected text: the other text is shown, and the learner chooses.
- **The sound is private and short-lived.** Only its learner can play it, through a checked route. It is deleted once the
  transcript is confirmed, and after 7 days at the latest; the transcript stays.
- **Feedback without AI**: what was said, the words on the sheet as a checklist, words per minute and long pauses from the
  words' times, and the possible answers.
- **With AI and consent**, one grading request with the confirmed text only. The AI names a level for each criterion with
  quotes; our code makes the official points (1A and 1B 5 each, 2A and 2B 10 each, fluency 10, grammar 15, words 15).
  Pronunciation is not graded, and the page says why. It is a "practice estimate". Grammar mistakes are "at least" so many.
  Three of the learner's own sentences come said better, each to say again: only that sentence is recorded and written down,
  the difference is shown word by word, and nothing is graded again.
- **Results** show per part the latest points per criterion and the speed over time, "not enough yet" below three answers.
- **The account download and deletion, the privacy policy, English and Bangla** cover it all.

## How it was implemented

See ADR 0011, "Speaking alone" in `docs/architecture.md`, "Speech to text" in the README and the glossary. In short:

- **The speech service** (`services/speech/`) is a small Python program on the standard library around faster-whisper 1.2.1
  with a German model (Apache 2.0), int8 on 4 CPU threads, `de`, beam 5, temperature 0, no prompt, no conditioning on the
  text before, word times and the voice filter. It loads the model once, transcribes one recording at a time and queues the
  rest (20 at most). It decodes the sound itself, from memory and at most 130 seconds of it, so a small file can't hold it
  for hours; nothing is written to disk, and it logs sizes and times only. Its container
  has no public port, 3 GB of memory and a health check that turns healthy when the model is loaded.
- **The site's side** is `src/lib/speech/`: one interface, an HTTP client with a time limit that turns every failure into
  `not-available`, `not-audio` or `failed`, and a fake for development and tests. `SPEECH_URL` is checked at start.
- **Two collections**: `exam-speaking-answers` (one per round, graded like a letter) and `exam-recordings` (one per step, or
  per better sentence said again). The sound is in `MEDIA_DIR/speaking-recordings`, a folder of its own: the voice samples'
  clean-up removes every file it doesn't know.
- **Transcription and grading run like the grading of letters**: taken with a lease, after the request, at start and every
  minute. The grading runner was made general: a *desk* names the table and the request, so letters and spoken answers share
  the lease, the take-back of a paid grade and the store. A grade is never sent twice by accident, and a paid one is kept.
- **The transcript is kept like a letter**: each save names its revision and the one it builds on.
- **The page asks a route like the letter page does**; both now share `answerPageRequest` and `askPage`. Uploads are a route
  of their own (`application/octet-stream` only, one at a time per account, the size in the address), the sound another,
  with `Range`. Voice samples' recorder and Range answer are reused, not copied.
- **The microphone** is on for `/exam/practise/speaking/<task>/record` only, with `media-src 'self'` for the sound.

- **After review** (two Claude reviews, general and security):
  - A service that can't be reached, is loading or is full leaves a recording waiting, however long; one that fails or is
    slow while it works on it is tried five times. One run per
    process sends one recording at a time, and recordings of a learner without the exam area wait.
  - The site fails a recording whose heard length is far from what the page said, and takes at most 60 recordings and
    20 transcriptions asked for again per account and hour.
  - A task can be practised again; a transcript save sent again keeps its revision.
  - A grading is booked in `ai_usage` with the work it was for, so a letter and a spoken answer of one learner don't count
    as paid for each other.

## Tests added

- `src/lib/speech/*.test.ts`: the HTTP client against a stand-in server (answers, refusals, time limit, bad JSON), the
  settings, the fake.
- `services/speech/test_app.py`, run by hand: health while loading, the answer's form, the settings, one at a time under four
  requests at once, refusals, and that the log holds no text; with `SPEECH_MODEL` set also the real model on a tiny file.
- `measures`, `grade`, `difference`, `progress`: speed and pauses, the official points, the word difference, Results.
- `practice-postgres` (real Postgres): steps one at a time, no skipping, the same take twice, the background transcription,
  a stopped server's lease, the correction with two windows and a lost answer, the 7 days and stray files, feedback without
  AI, one grading request with the confirmed text only and never twice, a failed grade asked for again only by the learner,
  saying it again, progress, the download with the sound and the deletion with its files.
- `routes`, `practice-screen`, `speaking-screen`, `results-page-content`, `privacy-page-content`, `plan`, security headers.
- `tests/e2e/exam-speaking-practice.spec.ts` on the production build at 360 px, with Chromium's fake microphone playing a short
  recorded sentence and stand-ins for the speech service and the AI: one task of each part, a transcript corrected, feedback
  without AI and with the fake AI.

## What can be learned

- **A textarea's text follows its value in React.** `getByText` found the corrected text in the box before it was saved, and
  a test that "waited" for the confirmation asked for the sound too early. Wait for what only the saved state shows.
- **Under 10 words nobody is asked** (letters need 20). Without AI the plain feedback shows however short the answer.
- **The real model is fast enough on 4 CPU threads**: a 3-second answer in about 4 seconds, a minute of speech in about 16,
  with about 2 GB of memory. It wrote "heisse" for "heiße", as the page warns.
- **Playwright empties `test-results/` on every run**: copy what you want to keep before the next one.
- **A shared lint rule caught a state change in an effect.** Letting the recorder call back with each finished recording is an
  event, and simpler than watching for it.

## Known follow-ups

- The grades are not calibrated against rated recordings; until then they are a practice estimate.
- *Sprechen* Teil 3 with an AI partner, the whole 16-minute exam, pronunciation and a GPU are not part of this.
- Each language criterion is graded on its whole-exam scale for a single part, so a part's total is not a share of the exam's.
- The plan for the day leads to the task for two, which links to practising alone; it does not know whether a speech
  service is there.
- A 5-minute day still belongs to the reviews alone.
