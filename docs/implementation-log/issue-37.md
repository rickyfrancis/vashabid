# Issue 37 Implementation Log: review cards and FSRS

## What was achieved

- **Review cards** (spec #15): when a word enters review it gets the cards
  its kind needs. A **meaning** card (German → English, with an example) for
  every word; a **gender-and-plural** card for a noun with a gender or a
  plural to ask; a **principal-parts** card for a verb that is strong, mixed
  or marked irregular. A plural-only noun (*die Leute*) has no gender and no
  other plural, so it gets no gender-and-plural card; a singular-only noun is
  asked its gender only; a verb without both past forms gets no
  principal-parts card.
- **Words enter review** when the learner starts a review session: today's
  new words (#36, under the daily new-word limit) not yet in review are
  introduced. A batch-path word enters the vocabulary (added how: batch
  path); words the learner added keep their entry; known words get no cards.
  Starting again the same day introduces nothing more; the next day brings
  the next words.
- **FSRS**: answering a card (Again, Hard, Good, Easy) reschedules it with the
  scheduler provider and writes a **review log** entry with the rating, the
  time and the card's FSRS state before and after, in one transaction. A
  double submit (or a second tab) is never logged twice.
- **Learnt at 21 days**: a word is learnt once every one of its cards has an
  FSRS stability of at least 21 days; a lapse brings it back to learning.
  Known words stay learnt.
- **Review screen** at `/[locale]/review`, linked from the header (account
  menu) for signed-in users: what waits ("3 cards due · 20 new words today"),
  then one card at a time (prompt, Show answer, the four ratings), then a
  summary. Space shows the answer, 1–4 rate it; German is marked `lang="de"`;
  English and Bangla. Visitors get a sign-up prompt.

## How it was implemented

- **Scheduler provider** (`src/features/learning/scheduler.ts`): the planned
  `SchedulerProvider` (`id`, `initialState(now)`, `next(state, rating, now)`),
  with `SchedulerState` (due, stability, difficulty, elapsed and scheduled
  days, reps, lapses, state, learning step, last review).
  - `createFsrsScheduler()` (`fsrs-scheduler.ts`): **ts-fsrs 6.0.1**, its new
    `DefaultScheduler` with the **FSRS-6** model and default parameters (90 %
    retention, learning steps 1 and 10 minutes, relearning 10 minutes), fuzz
    off. ts-fsrs 6 defaults to FSRS-7, released weeks ago and adding a second
    stability (`stabilityFast`) to the card state; FSRS-6 keeps exactly the
    state the issue lists and is the long-proven model. Elapsed days are
    whole 24-hour days since the last review (FSRS's own count; ts-fsrs 6
    no longer returns it).
  - `FakeScheduler` (`fake-scheduler.ts`): plain multiples (Good on time: 2,
    5, 12.5, 31.25 days) for the engine's tests.
  - `describeSchedulerProviderContract()` (`scheduler-contract.ts`), run by
    `scheduler.test.ts` against both: stable id; a new card is new, due now,
    never reviewed; any answer counts one review and schedules later; a
    better answer never brings a card back sooner; Again on a review card
    counts a lapse, relearns and comes back sooner with lower stability than
    Good; elapsed days; purity; Good on time reaches 21 days.
- **Review engine** (`review-engine.ts`): `ReviewEngine` on the learning
  engine's ports plus `ReviewCardRepositoryPort` (which is also the
  `ReviewStatePort`), `CardFactsPort` and the scheduler. `start(learner,
  now)` introduces and returns the session (due cards already answered first,
  by due time, then new cards in the order made; cards of known, retired or
  hidden words left out) with `knownUpToBatch` (the batches before the
  current batch). `preview` counts the same without writing. `answer`
  checks the card's review count as shown, asks the scheduler and records.
  `LearnerState` gains `hasReviewCards` and `comesUpForReview`.
  `review-cards.ts` holds the card-type rule.
- **Collections**: `review-cards` (learner, word, card type, the FSRS state;
  unique learner + word + card type; owned like the vocabulary:
  `forceReviewOwner` stamps the owner, read and update own, only admins
  delete or repoint) and `review-logs` (learner, card, word, rating, reviewed
  at, review number, FSRS state before and after as groups; unique card +
  review number; append-only: learners add and read their own, nobody
  updates or deletes). `requireOwnCard` refuses a log entry for another
  learner's card (and takes the word from the card): without it a learner
  could post entries against someone else's card and block that learner's
  answers through the unique index. `removeLearnerData` now deletes the log,
  then the cards, then the vocabulary and the profile. Both in the admin's
  *Learners* group. Shared field set: `collections/review-fields.ts`.
- **Payload adapters** (`review-repository.ts`), for one signed-in learner
  (refusing any other id): `findByLearner` is one `GROUP BY "word_id"` query
  (introduced at the first card's `created_at`, the lowest stability);
  `findDue` and `findCard` go through the Local API under the learner's
  access; `addMany` is one `INSERT … SELECT … FROM jsonb_to_recordset(…) ON
  CONFLICT ("learner_id", "word_id", "card_type") DO NOTHING`;
  `recordAnswer` opens a transaction, creates the log entry first, then
  updates the card only where its `reps` still match, and commits. A second
  submit's log insert waits on the first's unique-index entry and then fails,
  so its transaction rolls back whole; it is reported as `already-recorded`
  (also when the card moved on: an update matching no row and reporting no
  errors). A card update that fails (Payload's bulk update returns it in
  `errors`, not as an exception) rolls back and fails the answer, which the
  screen offers to retry. `PayloadCardFacts` reads gender, plural,
  plural/singular only, verb type, irregular and the past forms with the
  public's access. `noReviewCards` is gone: `learningEngineFor` and the
  starting batch use `PayloadReviewCards`.
- **Meaning card example** (`meaning-card-example.ts`, the one function #38
  replaces). An example is readable when its other words' highest batch is
  within the batches the learner knows, and named when its meaning has
  English. In order: the main (first) meaning's first readable example in
  Wörter's order, when that meaning has English; else the word's first
  readable named example; else the main meaning's first readable example,
  then the word's; else the example reaching the lowest batch, among the
  main meaning's (when it has English), else the named ones, else the main
  meaning's, else the word's. News sentences are left out (round 3 added the
  English preference). Hidden words don't come up at all, so the hide rule needs nothing
  more here until #24's token links.
- **Screen**: `review-content.ts` (the cards' words and examples, two
  queries), `review-view-model.ts` (per card type: prompt and answer; up to
  three meanings, the example's own meaning first; *der Mann* / *die Männer*; *geht · ging · ist gegangen*),
  `review-service.ts` (start, preview, zod-validated answers),
  `review.server.ts` (the session's learner context and Payload-backed
  service; one FSRS scheduler per process), `review-actions.ts`
  (`startReview` revalidates the batch pages, since batch-path words entered
  the vocabulary; `answerReviewCard`), `review-screen.tsx`, the page
  `app/(frontend)/[locale]/review/page.tsx` (preview only; nothing is
  written until Start) and the account menu's Review link. Messages `Review`
  and `Navigation.review` in English and Bangla.
- **Migration** `20261209_175139_issue_37_review_cards`: both tables, their
  enums, indexes and unique indexes, and the locked-documents links. The
  generated `down` dropped the locked-documents constraints after `DROP TABLE
  … CASCADE` had removed them (the #27 problem); reordered (links first, the
  log before the cards), covered by `migration-issue-37.test.ts`.
- Glossary: **Learning stage** says "every one of its review cards";
  **Review log** and **Rating** added. `docs/architecture.md`: *Review cards
  and FSRS*.

## Tests added or updated

- `learning/scheduler.test.ts` (16): the contract for FSRS and the fake.
- `learning/review-engine.test.ts` (12, in-memory repositories, fake
  scheduler): card types for nouns, plural- and singular-only nouns, strong,
  mixed, irregular-only and regular verbs and other words; batch-path words
  entering the vocabulary, hand-added words first, known words without
  cards; no batch path; starting twice the same day; the next day; session
  order with known and hidden words left out; answering reschedules and logs
  before/after; a second submit not logged; another learner's card not
  found; learnt at 21 days by the lowest card and back to learning after a
  lapse; the preview; the known batches.
- `learning/review-repository.test.ts` (10): the grouped review state, due
  cards under the learner's access, bulk cards, the answer's transaction
  (commit; rollback on a logged review, on a moved card, on a card update
  reported in `errors` and on other failures), refusing another learner, card facts.
- `learning/meaning-card-example.test.ts` (10), `review-view-model.test.ts`
  (7), `review-content.test.ts` (2), `review-service.test.ts` (6, with the
  *wie* pairing and the article's first session), `review-screen.test.tsx` (14: visitor, preview, nothing
  due, each card type, rating, keyboard, a failed save and its retry, an
  answer saved elsewhere, the summary, a failed start, Bangla).
- `lib/payload/review-collections.test.ts` (12), `review-hooks.test.ts` (4),
  `migration-issue-37.test.ts` (2); `users-collection.test.ts` (the deletion
  order); `auth/account-menu.test.tsx` (the Review link).
- E2E `review.spec.ts` (4): a visitor's prompt; a first review session (daily
  limit 2: *der / die / das* and *sein*, three cards; answered by click and
  by keyboard; the stored cards and the review log with the state before and
  after; batch 1 at 2/100; nothing more to review); Bangla; deleting a
  learner who reviewed.

## Verification

- **Real database** (script, not committed): bulk cards made once (2, then
  0); three concurrent submits of the same answer → one `recorded`, two
  `already-recorded`, one log entry; a log for another learner's card
  refused; a learner's log update refused; deleting the user removes cards
  and log. Run on the pushed schema and again on the migrated one.
- **Migration** with push off on a fresh database: main's 19 migrations,
  then this one as batch 2, seed; with review data present, down (tables,
  enums and locked-documents columns gone), up, seed: all clean.

## Review round 1

- **The meaning card's answer missed its example's meaning.** The example
  can come from any of the word's meanings (rule 2: the word's first
  readable example), but the answer listed the first three meanings. With
  the fixture's *wie* and batch 1 known, the card showed "Du bist wie ich."
  and answered "how", "how", "as, when", never "like". The answer now lists
  the example's meaning first, then the others in Wörter's order, and only
  then keeps three. Covered through the review service
  (`review-service.test.ts`, the *wie* case: red with the old answer, green
  with `["like", "how", "how"]`); the seeded database's *wie* examples carry
  the same meaning ids as its meanings, so the pairing holds on real data.

## Review round 2

- **A failed card update was reported as already recorded.** Payload's bulk
  `update` (with `where`) does not throw when a row fails, for example on a
  statement timeout or a validation error; it returns `docs: []` with the
  failure in `errors`. `recordAnswer` read only `docs`, took the empty
  result for "the card moved on", rolled the log entry back and answered
  `already-recorded`. The screen then moved on although nothing was saved.
  `recordAnswer` now checks `errors` first and throws, so the transaction
  rolls back and the action answers `error`. The screen keeps the card and
  its answer shown, says "Your answer could not be saved. Please try
  again.", and the learner rates it again. Only an empty result without
  errors means the card moved on.
- **Tests**: an adapter test with an update that returns errors (red: it
  resolved `already-recorded`), and a screen test of the retry (a failed
  save, then the same rating saved and the next card). The screen already
  allowed the retry; a mutation that hides the answer after a failed save
  makes the test fail.
- **Real Payload** (script): a bulk update with a failing row returned
  `{ docs: [], errors: ["The following field is invalid: State"] }` without
  throwing. With the card update made to fail, `recordAnswer` threw, left no
  log entry and the card's reps at 0; the retry recorded it once.

## Review round 3

- **The example's meaning could still be left out when it had no English.**
  Round 1 put the example's meaning first, but a meaning Wörter gives no
  English terms or gloss was filtered out of the answer. In the seed
  fixture, a first session's article card (*der / die / das*, where no batch
  is known yet) fell back to the first meaning's lowest-batch example, "Die
  Frau hält das Kind an der Hand.". That meaning has no English, so the
  answer listed "he, him", "who, which, that", "that one" and never "the".
- **Fix**, in two parts:
  - The example rule takes `hasEnglish` and prefers named examples. It
    applies that preference while the batch rules still hold, before falling
    back to the lowest batch: a readable named example first, then a readable
    one without English, then the lowest batch among named examples. The
    article's first-session card now shows "Das ist sie." and answers "the
    one, him" first.
  - When the chosen example's meaning still has no English, the word-level
    English (up to three entries, joined) answers for it, first.
- **Tests**:
  - The rule: 5 unit tests modelled on the article; red on the two
    preference cases.
  - The service: the article's first session, with the fixture's 9 meanings
    and 11 examples; red with the old card.
  - The view model: the word-English fallback; red.
- **Real data**: the 106 seeded words at known batches 0, 1, 2, 5 and all
  (530 meaning cards, 525 with an example). Every answer starts with the
  example's meaning, and none needed the word-English fallback.

## What can be learned

- ts-fsrs 6 changed its API: `DefaultScheduler()` is async, cards are
  `{ dueAt, lastReviewAt, learningStep, scheduleStatus, cardId, … }`, a
  stored card needs a `cardId` back, `elapsed_days` is gone, and the default
  model is FSRS-7. Context7's results still lead with the deprecated `fsrs()`
  and `createEmptyCard`; the package's own types are the reliable source.
- A unique index is the cheapest guard against double submits in Payload:
  write the row that carries it first, inside the transaction, and the
  second request blocks on it and fails before touching anything else.
- Payload's bulk `update` and `delete` (with `where`) report failed rows in
  `errors` and do not throw. Read `errors` before reading meaning into an
  empty `docs`.
- A unique index on user-writable rows is also an attack surface: whoever
  can insert can pre-empt someone else's key. Check ownership in a hook.

## Known follow-ups

- **Cards rated Again** come back after their learning step (minutes) but not
  within the same session: the session is the cards due when it starts.
  "Check for more cards" at the end starts a new one.
- **A main meaning without English**: Wörter gives *der / die / das*'s first
  meaning (the article) no English, so its card only says "the" when the
  example is about that meaning (then the word's English answers for it).
  #38 could let the word's English stand for the main meaning generally.
- **The meaning card's example** is #38's comprehensible-sentence question;
  `meaningCardExample` is the one function to replace. With the seed
  fixture (batch 1 only), a new learner knows no batch yet, so the rule's
  fallback (lowest batch) picks.
- **Retired words** (#41): their cards don't come up (`comesUpForReview`);
  removing or moving them is #41's.
- **The progress view** (#40) can read reviews per day from the review log's
  `reviewedAt` index.
- The review log's and cards' foreign keys are `ON DELETE SET NULL` on `NOT
  NULL` columns (Payload's default); deleting a user works through
  `removeLearnerData`, a raw SQL delete would not. Deleting a word that has
  cards fails the same way (words are archived, not deleted).
