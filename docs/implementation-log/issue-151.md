# Issue 151 Implementation Log: mock exams under exam conditions

## What was achieved

- **A written exam of a form in one sitting**: *Hören*, *Lesen* and *Schreiben* in that order, about 100 minutes, each section
  on its own clock. The server holds the deadlines: a section closes when its time is up also while the page is closed, an
  answer that arrives late is not counted, and nothing goes back to an ended section. Within a section answers change until
  it closes. Answers are saved every few seconds and survive a reload, a lost connection and a second window.
- **One mock is open at a time**; *Practise* and the list of mocks go on with it until its time is up, and then it closes by
  itself. Nothing of the right answers, explanations or transcripts reaches the page before the written exam is closed, and
  the answer key of a form is not given while a mock is open.
- ***Hören*** plays each recording once, after time to read its items, with nothing to stop it or go back; one that began
  before a reload does not play again. A form whose *Hören* lacks a recording is listed as unavailable with a plain message,
  as is one that is not whole.
- ***Schreiben***: task A or B, then the letter in the editor of writing practice, kept as it is written and handed in as
  stored when the time is up. It is graded by AI where the account has AI and consent; otherwise the learner types the points
  a person gave it.
- **Sprechen with a partner**: once the written exam is closed, parts 1, 2 and 3 of the form in order, about 16 minutes for
  two people at one device, without time to prepare, the partner reading the examiner's lines; in part 2 each person has their
  own task and photo. The partner then gives points by the official criteria.
- **Sprechen alone** (with #149's recording, transcript and grading): parts 1 and 2, each question said once and not again,
  the transcript still correctable, then graded by AI where the account has AI and consent. Part 3 needs a partner. Alone
  gives at most 70 points and never the points of *Sprechen*: the result shows them and says that parts 3 and the partner's
  sheet are still missing, so no overall result is made up.
- **The result in the official form**: points and level of each area, then B1, A2 or below by the rule in force since
  November 2026, and the shortest way to B1. An open area says why; no overall result is made up from missing parts. Below it
  every item: the answer given, the right one, why, and the sentence of the text or recording that proves it; the letter
  beside the model letter.
- **Results** lists mocks beside the exams on paper by their day, each area's points over time with the lines of A2 and B1,
  and marks repeats: only the first attempt of a form tells how ready one is.
- **On paper**: a printable answer sheet (boxes for *Hören* and *Lesen*, lines for the letter, an empty place for a name), the
  questions, and the answer key, each its own print-friendly HTML file. The marks of a sheet can be typed in afterwards and
  are scored the same way. The letter of a mock can be downloaded for a person to rate, with an empty rating sheet of the
  official criteria; the grade by AI goes in only when ticked, and a name only when typed.
- Mocks and their letters join the account's download and deletion. English and Bangla; the tasks and the names of the
  sections stay German. 360 px, keyboard and screen reader: the clock is said when asked and at 5 and 1 minutes left.

## How it was implemented

- **A mock is a row of `exam-attempts`** of kind `mock`, with its form, the form's tasks as they were when it began, the open
  `section` with its `sectionStartedAt` and `deadline`, the recordings `played`, and answers by their **number on the answer
  sheet** (*Hören* 1 to 20, *Lesen* 21 to 45, `numberedItems` in `mock/rules.ts`). `results` and `hoerenLesen` are written only
  when the written exam closes: learners can read their own attempts through the API.
- **`PayloadMocks` writes with the row locked** (`FOR UPDATE`): an answer is kept only before the deadline (with the grace of
  item tasks), and of two windows the answer given last stays (`withChanges`). Beginning takes an advisory lock per learner,
  so two begins at once open one mock. `attemptNumber` counts the learner's mocks of the form.
- **Catching up**: whenever a mock is read, each section whose time passed is ended, and the next one began at that deadline,
  not now. So a page closed for an hour finds the mock where the clock says, and the last section's end closes it.
- **Section times** (`sectionMs`): *Lesen* the minutes of its parts under exam conditions (45 for a whole form), *Schreiben* 30
  minutes, *Hören* its recordings with listening's time to read and answer, and at least 25 minutes for a whole form.
- **Reuse**: `useAttempt` and `askServer` of item tasks for *Hören* and *Lesen*; the `ExamPlayer` of listening; `ReadingTexts`,
  `ItemField` and `GapField`; the `LetterEditor` and `LetterKeeper` of writing through a `LetterConnection` (practice or
  mock); `WritingService.handInStored` hands a draft in as stored; `scoring.ts` and `paperResult` for every point and level;
  the `SpeakingScreen` of speaking for two with a mock mode; `CheckedItemCard` with the proving sentence (`proofOf`).
- **Only for tests**: `MOCK_CLOCK_FACTOR` (0 to 1) shortens every clock, and `MOCK_SHORT_FORMS=true` lets a form that is not
  whole be taken; its result has points but no level. Neither is in `.env.example`; production takes whole forms only.
- **On paper** (`printables.ts`): pure functions write each file from what `MockService.printable` gives; the key is null
  while a mock is open. `typeSheet` makes a closed mock marked `onPaper`, whose *Schreiben* then waits for typed points.
- **Sprechen alone**: `exam_speaking_answers` gain a `mock`; `SpeakingPracticeService.open`/`begin` take `{ mock }`, which
  allows only `aloneTasks` of that learner's closed mock (the first task of part 1 and A's task of part 2) and one answer per
  mock and task; a step is refused (`once`) when it was recorded before. Mock answers do not count in practice progress.
  `alonePoints` adds the points of each task and the mean of each language criterion. The record page of a mock
  (`exam/mock/[mock]/speaking/[task]/record`) is the practice screen in a mock mode, allowed the microphone like practice.
- **Migration** `20261218_104434_issue_151_mock_exams`: the new columns and the `mock` kind; its down step first deletes what
  only a mock had (mock attempts, their letters, spoken answers and recordings), so that the old schema takes the rest.
- Routes take `application/json` only, limit the body and answer `private, no-store`; logs get only the kind of an error.

## Tests added

- `mock/rules`: numbering, section times, the run of *Hören*. `proof`: the proving sentence, also for a gap of *Lesen* 5.
- `mock-postgres` (real Postgres): forms available or not and why; the view of a section with nothing that tells an answer;
  one open mock, also for two begins at once; two windows and a late older answer; a page closed past a deadline; an answer
  after the deadline and one just before; no going back; other accounts; scoring of a whole form and the review; recordings
  once; *Schreiben* with and without AI; the overall result at each boundary; repeats; the results list; the typed answer
  sheet; the key held back while a mock is open; *Sprechen* with a partner; *Sprechen* alone, recorded once, apart from
  practice, and what the result says is missing.
- `migration-issue-151` (real Postgres): up keeps paper attempts and practice answers, down deletes only mock rows and gives
  the old schema back, up again gives the same schema.
- `routes`, `mock-clock`, `mock-screen`, `mock-result`, `mock-speaking`, `printables`, and more in `results-page-content`,
  `security-headers`, `access` and the account download and deletion.
- `tests/e2e/exam-mock.spec.ts` at 360 px on its own server with the clock shortened: a short invented form built in the test,
  *Hören* closing by itself while the page is away, *Lesen* through a reload, *Schreiben* handed in, the result and the
  results list. `private-hosts` knows the new pages.

## What can be learned

- **Make the clock the server's and catch up lazily**: with no job running in the background, reading a mock ends what is
  over and starts the next section at the old deadline, so time passes the same whether the page is open or not.
- **A module mock replaces exports, not closures**: a helper built inside `requests.ts` from its own functions slipped past
  the writing tests' mocks; building it where it is used kept them meaningful.
- **The transcriber takes only recordings of accounts that have the exam area stored**: a test that hands a service an
  account with `features: ['exam']` must also give the stored account the feature, or the transcript never comes.
- **A whole form has two tasks of *Sprechen* 2**, one for each person; the session runs part 2 once with B on the second task.

## Fixes after review

- **No key by another way while a mock is open.** Typed marks are refused inside the same advisory lock that begins a
  mock; the list and the marks page say why instead of offering them. While a mock of a form is open, its questions file
  is not served, and an earlier result of the same form shows no answers, explanations, proofs or model letter; it says
  they come back when the open mock closes. The key stays withheld while any mock is open.
- **The letter of a mock is the mock's alone.** `SubmissionRepository.save` matches `mock_id` (practice passes none), and
  the practice route's hand-in and second version refuse a mock's letter, so only the mock, which holds the deadline,
  writes it.
- **One letter per mock**: the choice is made with the mock's row locked (`beginLetter`), and does not wait for letters of
  other mocks; the page says so when a choice is not taken.
- **Numbering kept**: `formTasks` stores each task's part and item count when the mock begins; numbers, points, sections and
  whether a form is whole come from that. A task taken back later leaves its numbers empty. Forms are named by id, also
  when no longer given.
- **Points**: Sprechen only from the sheet of its criteria and only for a form that has it; no Schreiben points over a
  letter never written. A letter whose grading failed for a passing reason can be graded again from the result.
- The clock's answer is said again when asked again; a server with a test knob says so once at its start; the mock routes
  read bodies capped, and print files are named by `Object.hasOwn`.

What can be learned:

- **Every way to a key needs the same rule**: the key file was guarded, but a result made by typed marks and an earlier
  result of the same form were other ways to the same answers.
- **Rows shared between features need the owner's rule in the shared statement**: a mock letter is a row of writing, so
  writing's own update had to know about mocks.
