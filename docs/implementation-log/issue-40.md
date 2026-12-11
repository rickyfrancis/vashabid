# Issue 40 Implementation Log: the progress view

## What was achieved

- **The progress view** (spec #15, stories 107–115) at `/[locale]/progress`,
  linked from the header's account controls (**Progress**, next to Review).
  A signed-in learner sees, in English or Bangla:
  - **Vocabulary by learning stage**: the total, and learning, learnt
    (every review card at an FSRS stability of at least 21 days) and known.
    Retired words count at no stage; when there are any, a line says how
    many are not counted.
  - **Coverage** of film and TV German (spoken) and of the news (written),
    seen and learnt, as figures with bars, while coverage tracking is on; with
    it off, a note links to the learning options.
  - **Coverage over the last 90 days**: a line chart (seen and learnt, spoken
    and written; the latest value as a dot) and the same history as a table
    of the days a snapshot was kept.
  - **Reviews**: the streak ("3-day streak"), the reviews in the last 30 days,
    a bar per day and the 30 days as a table. The page says days are UTC days.
  - **Batches**: each batch with words in the vocabulary, and the current
    batch: "64/100" in the vocabulary and how many learnt, linked to the batch.
  - **CEFR levels**: per level, its words in the vocabulary, "3/106", and the
    share.
  - **Grammar**: "12 of 84 topics ready · 3 done", with what ready and done
    mean and a link to the grammar topics.
  - **Comprehensible sentences**: how many example and reading sentences the
    learner can read now.
- A visitor gets "Progress needs an account" with Sign in and Sign up links.
- **Daily progress snapshots** keep each learner's coverage and vocabulary by
  stage per day; they build the coverage history.
- Every chart is decorative and repeated as a table in a `<details>`: the
  page reads without the charts and without JavaScript.

## How it was implemented

- **Figures, each from one function of the learning engine or its ports**
  (`engine.ts`, `grammar-path.ts`, `types.ts` and `repository.ts` only
  register; the logic is in files of its own):
  - `LearnerState.vocabularyByStage()` → `vocabulary-stages.ts`.
  - `LearnerState.coverage()` (#41's `coverageOf`, unchanged).
  - `BatchProgress` gains `learnt` (known words count as learnt), so
    `batchProgress()` gives both counts.
  - `LearnerState.cefrLevelShares()` → `cefr-shares.ts`; the content index
    reads `cefr_level` in its one SQL query (`IndexWord.cefrLevel`). Hidden
    words are left out when the learner hides them and retired words never
    count, as for batch progress.
  - `GrammarPathState.topicCounts()`: topics, ready and done by #39's
    `isReady` and `isDone`, loaded whatever the grammar path option says.
  - `countComprehensibleSentences` (`src/features/progress/comprehensible-count.ts`):
    #38's `judgeSentence` with no word fixed (every word known, or one list
    word new) over `LearnerState.knownWordIds()`.
  - `reviewsPerDay` and `streakOf` (`review-days.ts`), over the review log
    counted per UTC day, the boundary `todaysNewWords` uses.
- **One view-model function**: `ProgressService.getProgress(learner, now)`
  (`src/features/progress/service.ts`) loads the learner's state, keeps
  today's snapshot, then reads the grammar path, the sentences, the review
  days and the snapshots in parallel and returns `ProgressView`. Ports in
  `types.ts`; in-memory versions in `in-memory.ts` for the tests.
- **Payload side** (`src/features/progress/repository.ts`):
  - `PayloadSentenceIndex`: one plain `UNION ALL` query over published,
    active examples and reading sentences with token links, keeping only each
    token's word (`jsonb_path_query_array(token_links, '$[*].word')`); one
    shared token object per word keeps the index small. `CachedSentenceIndex`
    keeps it per process for 5 minutes, like the grammar index.
  - `PayloadReviewDays`: one grouped query over the learner's review log,
    `to_char(reviewed_at AT TIME ZONE 'UTC', 'YYYY-MM-DD')`.
  - `PayloadProgressSnapshots` (round 2): `revisionOf` reads the day's row
    version (`xmin`); `saveIfUnchanged` writes only while the row is still
    at it (`INSERT … ON CONFLICT DO NOTHING` for a new day, `UPDATE … WHERE
    xmin = <revision>` after) and says whether it wrote; `findSince` and `findLatestBefore` read
    the history window and the row that starts it. All three refuse any
    learner but the signed-in one.
- **Collection `progress-snapshots`** (`collections/ProgressSnapshots.ts`):
  learner, day (a date at midnight UTC), coverage seen and learnt (spoken,
  written), words learning, learnt and known; unique index learner + day.
  Owned like read marks: a learner reads only their own and writes none
  through the API; `removeLearnerData` deletes them with the learner.
- **Writing snapshots lazily** (no scheduler), through `SnapshotKeeper`
  (`snapshot-keeper.ts`, round 2): `begin` reads the day's row revision
  before the learner state is read; `keep` writes only if the row is still at
  it, otherwise reads the revision and the state again and retries (at most
  five attempts). `getProgress` keeps today's row before reading the history
  and shows the state it kept; `getLearnerState` (used by word pages with
  comprehensible input on, batch and grammar pages, and now the review page)
  begins before loading and keeps it after the response (`after()` from
  `next/server`, `beginProgressSnapshot` in `progress.server.ts`), so it
  costs those pages one indexed read. A failed write is logged, never shown.
- **Page**: `app/(frontend)/[locale]/progress/page.tsx` and
  `progress-page-content.tsx` (server-rendered); messages `Progress` and
  `Navigation.progress` in English and Bangla.
- **Migration** `20261211_135552_issue_40_progress_view`: the table, its
  indexes and the locked-documents link. The generated `down` dropped the
  locked-documents constraint after `DROP TABLE … CASCADE` had removed it
  (the #27 / #36 / #39 problem); reordered, and `migration-issue-40.test.ts`
  covers the order. Up, down and up again checked on a scratch database.

## Decisions

- **Comprehensible count per request, not in the snapshot.** Measured on the
  full import (133,417 examples and 15,100 reading sentences with token
  links) with `pnpm start`, a learner with 300 words: the progress page takes
  about 0.8 s on a process's first request (reading the sentence index) and
  about 0.2 s after, the same as the review page (0.19 s) on that database.
  So the figure is always current and the snapshot leaves it out.
- **Snapshots are written on every load**, the latest state read winning,
  rather than written on each review: the review answer path stays
  as it is. A day on which the learner
  only reviews, without loading any of the pages above afterwards, keeps the
  values from that day's first load; the next load (any later day) is right
  again.
- **The word page is not hooked directly** (other workers change it in
  parallel): it keeps the snapshot through `getLearnerState`, which it calls
  with comprehensible input on. The review, batch and grammar pages and the
  progress view keep it in every case.
- **Coverage follows the coverage tracking option**: its description is "See
  how much of film and TV German and of the news your vocabulary covers", so
  with it off the view shows a note and a link instead (ADR 0004: an option,
  not a gate; the snapshots are still kept, so turning it on shows the
  history). Every other figure shows whatever the options.
- **Vocabulary stages**: learning, learnt (in review) and known shown apart,
  as the brief lists them; known words still count as learnt for coverage and
  batch progress. Retired words: one line with their count, only when there
  are any.
- **Batches shown**: those with a word in the vocabulary and the current
  batch, not all ~150.
- **CEFR levels**: estimated levels count as the word's level (the page says
  so); words without a level and levels without words are left out.
- **Comprehensible**: judged like a reading sentence (no word fixed) for both
  kinds: every word known, or one list word new. A word token linked to no
  list word (a name, a rare word) is unknown, as #38 judges it.
- **Ready and done** are counted independently: a done topic counts as ready
  only if it is ready too.
- **Streak**: consecutive UTC days with at least one review, ending today, or
  yesterday while today has none yet.

## Tests added or updated

- `progress/learner-figures.test.ts` (5, in-memory engine): vocabulary by
  stage (and empty), batch progress with learnt, CEFR shares (and hidden
  words).
- `progress/grammar-figures.test.ts` (1): topics ready and done, by
  exercises and by mark, with the grammar path off.
- `progress/review-days.test.ts` (6): the UTC day boundary, 30 days with
  zeros, the streak (today, yesterday, broken, across a year).
- `progress/comprehensible-count.test.ts` (2).
- `progress/service.test.ts` (9): every figure for a learner with reviews;
  coverage equals the sum of the words' shares; batches shown; coverage
  tracking off; no reviews; today's snapshot kept; replaced later the same
  day; the 90-day history carried forward from a row before the window; a
  history starting inside it.
- `progress/repository.test.ts` (8): the sentence index query, the snapshot
  upsert and reads, the review-day query, refusing another learner, the
  cache.
- `progress/progress-page-content.test.tsx` (9): each section, coverage
  tracking off, the visitor prompt, Bangla.
- `lib/payload/progress-snapshots-collection.test.ts` (4) and
  `migration-issue-40.test.ts` (2); `users-collection.test.ts`,
  `account-menu.test.tsx`, `engine.test.ts`, `retired-words.test.ts`,
  `learning/repository.test.ts` updated.
- E2E `progress.spec.ts` (3): a visitor's sign-in prompt; a learner with two
  words reviewed (three cards) and one marked known sees every figure
  (coverage 13.9% / 3.9% spoken, 12.7% / 0.2% written from the fixture's
  shares, today's history row, 1-day streak, 3 reviews, batch 1 3/100, A1
  3/106, grammar, sentences) and the API returns today's snapshot row; with
  coverage tracking off, the note and link.

## Verification

- `origin/main` merged (already up to date). Fresh database: `pnpm lint`
  clean; `pnpm build` and `pnpm seed` passed; e2e against `pnpm start`, one
  worker: **242 passed**.
- Unit: **258 files / 2,415 tests passed** with `--maxWorkers=2`. With the
  default worker count, the machine (other workers' imports and e2e runs,
  load 12–17) made eight Wörter import tests time out at 5 s; `origin/main`
  fails the same eight in the same conditions, and each passes alone.

## Round 1 fixes (Codex review)

1. **A stale snapshot could overwrite a newer one.** `keepProgressSnapshot`
   defers its write with `after()`; with overlapping requests, an older
   request's write could land after a newer one's, and the upsert (which only
   checked that the values differed) took the coverage history back. Each
   snapshot now carries `capturedAt`, taken before the learner state is read
   (`getLearnerState`; `getProgress`'s `now`, taken by the page before the
   load), stored as `captured_at`. The upsert replaces the day's row only
   with a capture at the same time or later. It no longer skips unchanged
   values: a newer capture must always move `captured_at` forward, or an
   older capture with different values could still win afterwards; the cost
   is one row update per load. The in-memory port keeps the same rule.
   - Red: `service.test.ts` "a snapshot of an older state, saved after a
     newer one…": `expected { known: 2, … } to deeply equal { known: 3, … }`;
     `repository.test.ts` "never replaces a snapshot with one captured
     earlier…": the query lacked the capture time; the collection test:
     `Missing field: capturedAt`.
   - The migration was made again (`20261211_133222_issue_40_progress_view`,
     with `captured_at`; main had no newer migration); its `down` reordered
     again, caught by `migration-issue-40.test.ts`; up, down, up checked on a
     scratch database.

## Round 2 fixes (Codex review)

1. **Ordering by request start still lost newer progress.** Request A
   started first and stalled before reading the vocabulary; B started later,
   read the old vocabulary and saved; a word was added; A then read it, and
   its write was rejected because its capture time was earlier. Writes are
   now ordered by the row's own version instead of a clock:
   `SnapshotKeeper.begin` reads the day's row revision (Postgres `xmin`)
   before the state is read; `keep` writes only while the row is still at
   that revision, and otherwise reads the revision and the state again and
   retries. A write that lands was made from a state read after the write
   before it, so the stored row is always from the latest state read, whoever
   started first or saves last. It covers every input of the snapshot
   (vocabulary, review cards, the content index, options) without a revision
   per input. `captured_at` is gone (migration made again:
   `20261211_135552_issue_40_progress_view`).
   - Why not an advisory lock around read and write: the lock's transaction
     would hold a pool connection while the state reads need others, so
     enough concurrent loads could exhaust the pool and deadlock.
   - Cost: one indexed read before a page loads the state; a retry (one more
     state load) only when another request wrote in between.
   - Red: `service.test.ts` "requests overlapping: one that started first but
     read the vocabulary last keeps its newer state" (Codex's reproduction:
     `expected { known: 2, … } to deeply equal { known: 3, … }`); "a page's
     deferred snapshot of an older state, saved after a newer one…" (the
     round-1 case); `repository.test.ts` revision and conditional-write
     tests (`revisionOf is not a function`); the collection test without
     `capturedAt`; the migration test without `captured_at`.
2. **tsc errors in the page test's fixtures** (TS2741, `capturedAt`
   missing): gone with the field; `tsc --noEmit` reports no error in any
   file this branch touches.

## What can be learned

- A per-process cache of only what a figure needs (each token's word, one
  shared object per word) makes judging 148,000 sentences per request cheap
  enough that no precomputation is needed.
- `after()` lets a page that already loaded a learner's state keep derived
  history without making the page wait.
- A write deferred with `after()` can land after a newer request's. Neither
  the time of writing nor a time taken around the read orders such writes
  correctly; an optimistic write on the row's own version does: read the
  version before the data, write only if it is unchanged, else read again.

## Known follow-ups

- If a later issue wants the history exact for days with reviews only, the
  review session's end could keep the snapshot too.
- The streak and per-day counts use UTC days; a learner far from UTC sees a
  day boundary at their local UTC midnight (said on the page). A per-learner
  time zone would change both this and the daily new-word limit.
