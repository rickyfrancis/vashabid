# Issue 36 Implementation Log: vocabulary and the batch path

## What was achieved

- The learning engine's core (spec #15, ADR 0004: progress is measured by
  the vocabulary, not the batch): a learner's **vocabulary**, the **current
  batch**, **batch progress**, **today's new words** under a **daily
  new-word limit**, and the **learning stage**.
- **Word pages**: a signed-in learner gets "Add to my vocabulary" and "I know
  this word". Both are idempotent, and "I know this word" also turns a word
  they are learning into a known word. The page then says "In your
  vocabulary" or "You know this word". Visitors get a sign-up prompt, and
  nothing is locked.
- **Starting batch**: onboarding and the settings page put every word of
  batches 1..N−1 into the vocabulary as known words (added how: starting
  batch). A later, higher starting batch adds the newly covered batches; a
  lower one adds nothing, and no word is ever removed.
- **Current batch**: the first batch whose words are not all in the
  vocabulary, however they were added. When the learner hides vulgar and
  offensive words, hidden words don't count. A visitor's current batch is
  the one in their cookie (#35).
- **Batch progress**: the batch list shows each batch's "64/100" and marks
  the current batch; a batch page shows "64/100 words in your vocabulary".
  Visitors see nothing extra.
- **Daily new-word limit** on the learner profile (default 20, 1–200),
  settable in settings ("Daily new words"; learners only).
- **Today's new words** (engine only until #37's review shows them), within a
  UTC day: words already introduced today keep their slots (unless since
  marked known, or hidden now that the learner hides such words); then words the
  learner added themselves, in the order added; then, on the batch path, the
  current batch in rank order, carrying on into the next batch when it runs
  out. Words already in the vocabulary are skipped; known words take no
  slot; hidden words are left out.
- **Learning stage**: a known word is learnt; a word in review is learnt from
  an FSRS stability of 21 days (the hook for #37). Nothing about review cards
  is stored here.

## How it was implemented

- `src/features/learning/` is one deep module behind one interface:
  - `types.ts`: the ports (`ContentIndexPort`, `VocabularyRepositoryPort`,
    `ReviewStatePort`), `LearnerContext` (a learner, or a visitor with a
    current batch), the vocabulary entry, `IndexWord` (id, rank, batch, usage
    labels).
  - `engine.ts`: `LearningEngine` with commands `addWord`,
    `applyStartingBatch` and `entryOf(learnerId, wordId)`, and
    `load(learner)`. The latter returns a `LearnerState`, which answers
    `currentBatch`, `batchProgress`, `progressOf`, `todaysNewWords` and
    `entryOf` from memory. Later issues add questions to `LearnerState`
    (#38 comprehensible sentences, #39 topics, #40 coverage and CEFR shares,
    #41 retired words) and replace `noReviewCards` with #37's cards. The hide
    rule is #35's `isHiddenWord`, used as it is.
  - `in-memory.ts`: the in-memory repositories of the engine's tests.
  - `repository.ts`: the Payload adapters. `PayloadVocabularyRepository` is
    built for one signed-in learner and refuses any other learner id. Reads,
    `add` and `markKnown` go through the Local API with
    `overrideAccess: false` as that learner; `add` leaves `learner` out, so
    the collection stamps the owner. `addMany` (the starting batch) is one
    `INSERT … SELECT … FROM jsonb_to_recordset(…) ON CONFLICT ("learner_id",
    "word_id") DO NOTHING`, with the rows as one JSON parameter (drizzle
    expands a JS array into one parameter per element).
    `PayloadContentIndex` reads id, rank and batch of every published,
    active word in one query. The usage labels come through Payload's find
    (with the public's access), and only for the words that carry a label
    the hide rule hides.
  - `starting-batch.ts`: `StartingBatchPort` with a lazily loaded Payload
    default, so `OnboardingService` and `LearningOptionsService` stay light
    to import.
  - `vocabulary-service.ts`: a word page's slug → word → engine;
    `addFromPage` and `statusOf`.
  - `learner-state.server.ts`: `getLearnerState()` (per-request `cache`),
    `learningEngineFor`, `findPublishedWordId`.
  - `vocabulary-actions.ts` (`addToVocabulary`; the learner comes from the
    session, never the form) and `vocabulary-controls.tsx`.
- **Vocabulary collection** (`collections/Vocabulary.ts`): learner, word,
  added how, known, retired, added at, plus a unique compound index on
  learner and word. Owned like the learner profile: `forceVocabularyOwner`
  (stamps the requester; an admin may file for someone else) and
  `stampAddedAt`. Read and update are scoped to `learner = me`, except for
  admins; create needs an active account; only admins delete; `learner` and
  `word` can be repointed only by an admin; learners can't write `retired`.
  Access lives in `src/lib/payload/access/vocabulary.ts`.
- **Learner profile**: `dailyNewWordLimit` (number, default 20, 1–200, not
  required; unset reads as 20 via `profileDailyNewWordLimit`). The session
  profile carries it. The settings form shows it to learners, and the action
  passes it to `LearningOptionsService`, whose schema extends
  `learningSetupSchema` with it.
- **Onboarding and settings** apply the starting batch after the profile
  write (visitors and accounts without a profile: nothing).
- **Batch pages**: `BatchListPageContent` and `BatchPageContent` take an
  optional progress; the pages feed it from `getLearnerState()`. **Word
  page**: the server page asks `VocabularyService.statusOf` and passes the
  status to `WordDetailPageContent`, which renders `VocabularyControls`.
- Messages in English and Bangla (`Vocabulary`, `Batches.progress…`,
  `Batches.currentBatch`, `LearningOptions.dailyNewWordLimit…`; the starting
  batch's description now says earlier batches become known words). The
  glossary gains **daily new-word limit**; `docs/architecture.md` gains a
  *Learning engine and vocabulary* section.
- **Migration** `20261208_121331_issue_36_vocabulary`: the `vocabulary`
  table with its enum, indexes and unique index, `learner_profiles.
  daily_new_word_limit` (default 20), and the locked-documents link. The
  generated `down` dropped the locked-documents constraint after
  `DROP TABLE … CASCADE` had already removed it (the #27 problem). It was
  reordered, and `migration-issue-36.test.ts` covers the order.

## Tests added or updated

- `learning/engine.test.ts` (in-memory repositories, 25 tests): adding from a
  page; adding again keeps one entry; marking known (new word, word being
  learnt, never back); starting batch 5 → batches 1–4 known and batch 5
  current; batch 1 adds nothing; a later starting batch adds only what is
  newly covered and keeps hand-added entries; current batch (however added,
  empty vocabulary, hidden words only when hidden, every batch done →
  null, visitor); batch progress (whichever way added, hidden words out of
  both counts, nothing for a visitor); today's new words (batch path in rank
  order skipping known and hidden words, hand-added first then the batch
  path, hand-added beyond the limit, no batch path, on into the next batch,
  words introduced today taking slots on a UTC day boundary, visitor gets
  none); learning stage at 20.9 / 21 days; a single word's entry.
- `learning/repository.test.ts`: reads under the learner's access, single
  add without an owner, one bulk statement, refusing another learner, the
  content index's two reads.
- `learning/vocabulary-service.test.ts`: add from a page, mark known (also
  when already learning), visitor, unpublished word, status.
- `learning/vocabulary-controls.test.tsx`: both buttons, learning, known,
  result of the last save, failed save, visitor prompt, Bangla.
- `lib/payload/vocabulary-collection.test.ts`,
  `lib/payload/vocabulary-hooks.test.ts`: fields, unique index, field and
  collection access, hooks.
- `lib/payload/learner-profiles-collection.test.ts`: the daily limit field.
- `lib/payload/migration-issue-36.test.ts`: up adds only; down's order.
- `learning-options/service.test.ts`: starting batch applied for a learner,
  not for a visitor or an account without a profile; daily limit stored;
  0, 201 and 2.5 refused. `auth/service.test.ts`: onboarding applies the
  starting batch (existing tests get a stub port).
- `learning-options/learning-options-form.test.tsx`: "Daily new words" for
  learners, none for visitors.
- `batches/page-content.test.tsx`: "100/100", "64/100" and the current batch
  on the list; "64/100 words in your vocabulary" on a batch page; nothing for
  visitors.
- E2E `vocabulary.spec.ts` on the seed fixture: a visitor's sign-up prompt
  on a word page; no progress for visitors; a learner adds *sein*, marks
  *ich* as known (both survive a reload), and batch 1 then shows 2/100 on
  its page and the list, marked as the current batch; the daily limit is
  saved and read back; the controls in Bangla.

## Verification

- **Merge of main**: `d0e64c6` (coordination scripts only); no conflicts,
  types and import map unchanged by it.
- **Migration** with push off on a fresh database: main's 16 migrations up,
  seed, then this migration as its own batch, seed, down (also with 100
  vocabulary entries present), up, seed: all clean.
- **Starting batch 151 on a full Wörter import** (15,033 words): 15,000
  known entries in **520 ms**; applying it again adds 0 in 213 ms; loading the
  learner state (content index and 15,000 entries) 319 ms; the content index
  alone 107 ms. The current batch is then 151 (0/33), batch 150 shows
  100/100, and today's new words are ranks 15,001–15,020. Before the content
  index read rank and batch by SQL, it took **4,312 ms** through Payload's
  find (3.1–3.4 s even with only rank and batch selected); the labelled words
  alone take 70–90 ms that way.
- **Checks on a fresh database, the way GitHub CI runs them**: `pnpm lint`
  clean; **unit 133 files / 1,548 tests passed**; `pnpm build` passed;
  `pnpm seed` passed; e2e against the production build (`pnpm start`, one
  worker): first run **154 passed, 1 failed**
  (`scenario-browse.spec.ts` › pagination: the URL had not moved to
  `?page=2` within 5 s after the click; untouched by this issue; 27/27 on
  `--repeat-each=3`), second full run **155 passed**.
- **After the round 1 fixes**, again on a fresh database: `pnpm lint`
  clean; **unit 134 files / 1,554 tests passed**; `pnpm build` and
  `pnpm seed` passed; e2e against `pnpm start`, one worker: **156 passed**
  (the new Back test included; `vocabulary.spec.ts` also 18/18 with
  `--repeat-each=3`).
- **After the round 2 fixes**, again on a fresh database: `pnpm lint`
  clean; **unit 134 files / 1,556 tests passed**; `pnpm build` and
  `pnpm seed` passed; e2e against `pnpm start`, one worker: **158 passed**
  (the two account-deletion tests included). The deletion tests and the
  rest of `vocabulary.spec.ts` also passed (16/16, `--repeat-each=2`) on a
  database built by `pnpm migrate` with push off.

## Round 1 fixes (Codex review)

1. **Stale batch pages after Back.** Adding a word changed batch progress,
   but Back showed the browser's cached batch page. `addToVocabulary` now
   calls `revalidatePath('/(frontend)/[locale]/batches', 'layout')` after a
   successful change (not for visitors or failed saves). Next derives a
   page's layout tags from its route pattern, route group included, so this
   one call covers the list and every batch page in both locales, and a
   server action's revalidation also drops the client router cache.
   Tests: `vocabulary-actions.test.ts`; e2e "after adding a word, Back shows
   the new progress…" (batch list → batch 1 → *sein* → add → Back → Back,
   with no `page.goto` for the return). Red against a production build of
   the old action: "Expected 1/100 … Received 0/100".
2. **A word introduced today and then marked known kept its slot.**
   `todaysNewWords` now leaves known (and retired) entries out of the words
   introduced today before counting the remaining slots. Engine test.
3. **Hand-added words without a rank or batch were missing.** The content
   index left out words with no rank or batch, so a word made by hand in the
   CMS could be added from its page but never came up among today's new
   words. `IndexWord.rank` and `batch` may now be null; the index reads every
   active, published word (`ORDER BY "rank" NULLS LAST, "id"`), and the
   engine builds batches, progress, the current batch and the starting batch
   from ranked words only. Engine and repository tests.

## Round 2 fixes (Codex review)

1. **A hidden word introduced today still came up.** The words already
   introduced today skipped the hide rule, so a vulgar or offensive word
   introduced before the learner turned hiding on still showed among
   today's new words (spec #15). They now go through `hides()` like the
   other paths, and a hidden one gives its slot back (the remaining slots
   are counted from the words actually kept). Engine test.
2. **Deleting a user with vocabulary entries failed.** `vocabulary.
   learner_id` is `NOT NULL` with an `ON DELETE SET NULL` foreign key. The
   e2e red run showed the same for learner profiles: their cleanup ran in
   `afterDelete`, after Postgres had already refused the delete, so deleting
   any learner who had a profile failed too (since phase 16, #14). One
   `beforeDelete` hook, `removeLearnerData` (`collections/hooks/users.ts`),
   now deletes the user's vocabulary entries and learner profile with
   `req`, inside the user delete's transaction, and replaces the
   `afterDelete` hook. Being a hook,
   it works the same on push and migrated schemas. Tests:
   `users-collection.test.ts` (registered in `beforeDelete`, both deletes
   share `req`); e2e in `vocabulary.spec.ts`: an admin deletes a learner
   who added *sein* (their entry and profile are gone), and deletes a second
   admin who added a word to their own vocabulary. Both were red (500) on
   the old build, and green on a database built by migrations with push off
   as well as on the pushed one.

## What can be learned

- Payload's find costs about 0.2 ms per document even with a two-field
  `select`, so reading all ~15,000 words through it takes seconds. A
  whole-index read belongs in one SQL query. Payload stays for the reads
  that need access rules or nested fields, which here are small.
- drizzle's `sql` template expands a JS array into one parameter per element.
  For a bulk insert, one JSON parameter with `jsonb_to_recordset` keeps the
  statement to a handful of parameters at any size.
- Payload's CLI runs the migration files in the directory, not
  `migrations/index.ts`. To check a migration as its own batch, move its
  files out for the first `migrate`.

## Known follow-ups

- **Today's new words** are computed but not shown anywhere: #37's review
  introduces them (and supplies `ReviewStatePort`, so introduced words take
  their slots). Batch-path words enter the vocabulary when #37 introduces
  them (added how: batch path).
- **Starting batch in e2e**: the seed fixture lists batch 1 only, so
  onboarding and settings offer no later batch. The starting batch is
  covered by the engine and service tests and measured on the full import.
- **The starting batch applies whether or not the batch path is on**: it is
  the learner's statement of what they know. Hidden words of earlier
  batches are added as known too, so switching the hide option off later
  doesn't move the current batch back.
- **Removing a word from the vocabulary**: only admins can delete entries;
  #41 offers learners a removal for retired words.
- The `learner` foreign key still uses `ON DELETE SET NULL` on a `NOT NULL`
  column (Payload's default, as on learner profiles). Deleting a user works
  because `removeLearnerData` deletes their entries and profile first (round
  2); a delete that bypasses Payload (plain SQL) would still fail.
