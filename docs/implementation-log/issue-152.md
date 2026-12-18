# Issue 152 Implementation Log: "Leben in Deutschland"

## What was achieved

- **The question catalogue comes from a private folder.** `questions/` holds JSON lists of catalogue questions (number,
  general or one federal state, topic, question, four options, the right one, an optional picture with its text
  alternative and credit, an optional explanation in simple German and English), `pictures/` their pictures.
  `pnpm lid:check <folder>` finds mistakes without a database; `pnpm import:lid <folder>` imports, and imports nothing
  if anything is wrong. `docs/lid-catalogue.md` describes the folder. The repository has only an invented example of
  ten questions (one with a picture, one each for two states), which the seed loads with `SEED_EXAMPLE_EXAM_WORD_LIST=true`.
- **Question cards.** Every catalogue question becomes a review card in the FSRS scheduler, ten new a day, the topics in
  turn. They come up on the tab "Leben in Deutschland" only, one at a time: choose, check, see the right answer and why,
  then "Next" (a wrong answer counts as *again*). "I know this" after a right answer at the first time takes the question
  out for good.
- **Quizzes by topic.** A round of up to ten questions of one topic, without a clock, with the right answer and the
  explanation after each. Nothing of a quiz is kept.
- **A test as the real one.** 30 general questions spread over the topics and 3 of the learner's state, in random order,
  60 minutes held by the server; the page shows no key until the end. Answers are kept like those of a reading task
  (newest wins, nothing after the deadline). The test is handed in by the learner or by the end of the time; then the
  score against both lines (15 to pass, 17 for naturalisation) and every wrong answer with the right one and why.
- **Its own tab** in the exam area (**LiD**, read out as "LiD Leben in Deutschland"): readiness (the share of the
  catalogue known, the last tests), the cards, the topic quizzes, the test, and a form for the test date and the federal
  state (both on the exam profile). Only the state's questions are shown.
- **The plan for the day** gives it at most 15 minutes, 30 while its date is before the German test's; none once its day
  has passed or without questions.
- **The download, the deletion and the privacy policy** cover the cards with their log, the tests and the two settings.

## How it was implemented

See "Leben in Deutschland", "Question catalogue", "Federal state", "Question card", "Topic quiz" and "LiD test" in the
glossary. In short:

- **A collection `lid-questions`** under the re-import rules (`importedLidQuestions`): the key is the number and the
  state (`allgemein-4`, `bayern-1`), a question that leaves the folder is retired, an editor's change is kept and
  conflicts are reported. Editors and admins only: learners read questions through the service, never through the API.
- **Pictures are private.** The media library is public, so the import copies each picture into `MEDIA_DIR/lid-pictures`
  under the hash of its content, and `/[locale]/exam/lid/picture/[question]` serves it to exam accounts for questions of
  their state only. No SVG: it could carry scripts.
- **States and topics are fixed in code** (`src/features/exam/lid.ts`) with their German names: the catalogue has no
  topics, so the folder gives each question one, and `bundesland` is exactly the state questions' topic.
- **Question cards are review cards** with a new card type `question` and a `known` flag, in the same table, scheduler
  and review log as phrase cards; the subject check constraint and a partial unique index (learner, question) cover them.
  The word review leaves them out (`comesUp`), so they never take slots of new words.
- **A test is an exam attempt of the kind `lid`**: the question ids in `asked`, answers by place, a `deadline` set when
  it begins. `PayloadLidTests` writes under `FOR UPDATE` and begins under an advisory lock per learner, so two requests
  at once begin one test. The page reuses `useAttempt`, the clock and the hand-in controls of the reading tasks.
- **Lines for smaller catalogues**: 15 and 17 of 33, scaled and rounded up (`linesFor`), so a test of the example's nine
  questions has lines too.
- **The plan** has a kind `lid`; a day that began before it existed gets it, and without it the turns of everything else
  are as they were.
- **While a test runs nothing is checked** (review 1): a card or a quiz question would give its key away. A test whose
  time is over is handed in before anything reads it: the overview, a check, a new test, the account download.
- **A test stores its right answers at the hand-in** (in `results`, by place): the score and the result list both go by
  them, whatever an editor changes later. A question whose right answer or options change makes its cards new again
  (`resetCardsOfChangedQuestion`, in the save's transaction).
- **One migration**, `20261218_090149_issue_152_leben_in_deutschland`, after #149's. Its `down` first deletes question
  cards with their log, the tests, the catalogue's import conflicts and locks, takes `lid` out of stored plans, and makes
  the card-type indexes again around the old enum, as #147's does.

## Tests added

- `catalogue.test.ts`, `commands.test.ts`: the example is clean; every mistake of the folder found with its place.
- `lid-import-postgres`: import with private pictures, refused to a learner's API; the same folder again, retired, back,
  changed; a broken folder imports nothing; the seed's example only without other questions.
- `rules.test.ts`: the choice of a test (30 spread over the topics, 3 of the state), the lines, new cards with topics in turn.
- `lid-cards-postgres`: the state filter, quizzes without a key, ten cards a day, an answer kept once, "I know this"
  only for a right answer at the first time, another learner refused, a retired question's card.
- `lid-test-postgres`: a test needs a state; the choice and the order; the server's 60 minutes; no key in the open test;
  one test of two requests at once; answers dropped after the deadline; the score with every wrong answer; another
  learner refused; the download and the deletion.
- `plan.test.ts`, `today-source-postgres`, `today-postgres`: at most 15 minutes, 30 before the German test, turns, none
  after its day, a day that began before it.
- `practice-screen`, `test-screen`, `exam-header`: German questions with `lang="de"`, the picture's text alternative,
  radio groups, focus after each step, a rating that failed is sent again, both languages.
- `migration-issue-152` (real Postgres): up, down with rows of every kind (and a paper attempt that stays), up again.
- Review 1: no check or rating during a test; an overdue test in the overview and the download; changed answers by import
  and by an editor; a running test without a state; pictures of retired questions in one's tests; score and list agree.
- `editor-drafts-postgres`: the catalogue under the editor-draft rules, read by editors and admins only.
- `tests/e2e/exam-lid.spec.ts` at 360 px on the production build: tab, state, a quiz with the keyboard, the picture,
  cards with "I know this", a whole test with reload and hand-in, Bangla.

## What can be learned

- **A test over a smaller catalogue needs scaled lines**, or the example could never pass.
- **Keys from number and state make the real import take the example's places** instead of piling up beside them.
- **The editor-drafts test publishes a document of every imported collection** by filling what validation names; an
  array with a least number of rows, and a collection visitors may not read, have to be told to it.
- **A practice check is a way to the key**: anything that checks answers has to know whether a test runs.
- **A migration's `down` has to know what the old code stores**: a plan kind the old site does not know would break it.
- **Payload's `migrate:down` goes back one batch**: on a fresh database that is every migration, so a check of one
  migration's `down` puts it in a batch of its own first.
- **A quiz that keeps nothing needs no repository**: the server only checks an answer against the key.

## Known follow-ups

- Pictures left in `MEDIA_DIR/lid-pictures` after going back with the migration's `down` are removed by hand.
- Explanations exist only where the private folder brings them; none are written by the site.
