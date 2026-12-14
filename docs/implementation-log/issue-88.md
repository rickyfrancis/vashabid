# Issue 88 Implementation Log: shared-sentence cards and collocation cards

## What was achieved

- **Two review card options, off by default**, on the learning options page
  for a signed-in learner, each with its description in English and Bangla:
  *shared-sentence cards* (its description says the sentences hold two words
  still being learnt, so they are harder) and *collocation cards*, with the
  daily cap of new collocation cards (5 unless chosen, 1–50), enabled only
  while collocation cards are on. With both off, review is unchanged; the
  existing review tests pass untouched.
- **Shared-sentence cards.** Two words being learnt that share a
  comprehensible sentence get it on their meaning cards, the tested word a
  gap until the answer fills it in, the other word shown as a link. Pairs
  #25 links (a collocation or a fixed preposition) come first.
- **Sibling rule.** Cards sharing a sentence never both come up on the same
  UTC day: a card whose sentence another card shows in the session, or
  showed at any answer earlier that day, stays out of the queue, its due date
  unchanged. A sentence is its German text, so the same sentence imported
  under two words is one sentence. The review page counts only the cards a
  session would bring.
- **Sentence rotation.** After an answer other than Again, the card shows
  another comprehensible sentence next time when it has one; after Again it
  keeps the same.
- **Collocation cards.** One card per pair per learner, with its own FSRS
  schedule, for pairs whose words are both in the vocabulary, strongest
  first, within the daily cap and at most half of the daily new words; each
  takes a slot of the daily new-word limit.
  The card asks the pair with one word gapped (*die Angst ___* → *vor*
  + Dativ; *Angst ___* → *haben*), with #25's example. It retires with either
  word, is hidden (its schedule kept) while the option is off, and is deleted
  with the learner.

## How it was implemented

- **Options** (`learning-options/review-card-options.ts`): profile fields
  `sharedSentenceCards`, `collocationCards`, `dailyNewCollocationCardLimit`
  on `learner-profiles`; `SessionProfile.reviewCards`; the learner context's
  `review`. Kept apart from the five learning options, so the visitor cookie,
  onboarding and `learningOptionNames` are unchanged. The form
  (`review-card-options-fields.tsx`) enables the cap with the collocation
  checkbox; a disabled field is not posted, so the stored cap stays
  (`reviewCardOptionsFromForm` leaves it out).
- **Collocation cards** (`collocation-cards.ts`, `collocation-repository.ts`,
  `review-engine.ts`): card type `collocation` on `review-cards` with
  `partner` and `gapped`; `word` is the pair's lower id. The unique learner +
  word + card type index became two partial unique indexes
  (`collections/schema-indexes.ts`, Payload's `afterSchemaInit`), one for word
  cards and one per pair. `PayloadCollocationPairs.findPairs` is one query
  over `words_collocations` (strong only, partner by import key) and
  `words_fixed_prepositions` (the preposition's list word by lemma).
  `ReviewEngine.start` makes the new collocation cards before the day's new
  words, so they take their slots of the daily new-word limit first.
  `comesUp` lets a collocation card come up only while the option is on and
  `LearnerState.pairsWith` holds for both words (in the vocabulary, not
  retired, not hidden). Word state, card types, card sets and `findByLearner`
  leave collocation cards out. `toCollocationCardView` builds the prompt
  from #25's phrase, else the other word's lemma.
- **Shared-sentence cards** (`shared-sentences.ts`,
  `shared-sentences-repository.ts`, `review-service.ts`): with the option on,
  the session carries the vocabulary, the words being learnt and every
  sentence shown today (`findSentencesShownSince`, from the review log). The service reads the
  candidates in one query (`token_links @> [{"word": id}]` per meaning card's
  word through a new GIN `jsonb_path_ops` index; every token a vocabulary
  word; published, active, no news; at most 24 per word) and their words in
  a second (`SentenceWordRepository`). `chooseSentences` ranks them, applies
  rotation and the sibling rule, and gaps the tested word
  (`SentenceSegment.gap`), all by `sentenceIdentity` (the normalised German
  text; the port also returns the text of the examples shown today and each
  card's last). Comprehensibility is `judgeSentence`, not forked.
  Sentences with a word the learner hides are left out, as with the usual
  examples. Without a candidate the card keeps `meaningCardExample`.
- **Rotation**: the answer names the example shown (`example`, sent by the
  screen only when the card has `exampleId`, kept by the service only with
  the option on); `recordAnswer` writes it on the review log entry
  (`review-logs.example`, nullable: the sibling rule) and stores
  `lastExample` and `lastRating` on the card (rotation only).
- **Review page**: `ReviewEngine.previewSession` gives the preview and the
  session its due cards make (the same `sessionOf` as `start`);
  `ReviewService.preview` runs the same `chooseSentences` and leaves out the
  cards it leaves out. With collocation cards on, the preview gives the words
  their slots with `LearnerState.withLearner` instead of loading the learner
  again.
- **Screen**: the collocation card (prompt with the gap, answer with the
  case), the preview's new collocation cards, the gap in a shared sentence
  (`LinkedSentence` `revealGaps`, a screen-reader label).
- **Migration** `issue_88_review_card_options`: the profile fields, the card
  columns, the review log's `example`, the enum value, the partial indexes and
  the GIN index.

## Decisions

- **A shared sentence** is comprehensible as #38 judges it (every other word
  in the vocabulary) and holds exactly one other word being learnt (in the
  vocabulary, neither known nor retired nor hidden). A sentence with two or
  more other words being learnt is not shown. One with none is still a
  candidate (after the shared ones), so rotation has somewhere to go.
- **Order**: shared sentences whose pair #25 links, then other shared
  sentences, then those with no other word being learnt; ties go to the
  word's own examples, then Wörter's order, then id.
- **"Successful"** means anything but Again (Hard rotates too). After Again
  the card keeps its sentence. `lastExample` and `lastRating` are stored on
  every answer that names an example; an answer showing the usual example
  names none (null), so rotation starts over.
- **Sibling rule placement**: in the service, after choosing; the left-out
  card keeps its due date. It reads the day's sentences from the review log,
  one per answer, so a card that moves on within the day (Hard on a new card
  comes back in minutes) doesn't free its earlier sentence. The card's
  `lastExample` is only for rotation.
- **A sentence is its text** (Codex round 1): NFC, trimmed, whitespace
  collapsed; case and punctuation kept. The seed already has *Das ist schön.*
  under *sein* and *schön*. Normalised in TypeScript, not stored: the query
  returns each example with its text, and the text of the examples shown
  today and each card's last comes from a second lookup by id only when
  there are some.
- **The review page's count** comes from the same choice as the session.
  Only due cards can be left out of the count: today's new words are counted
  as words, and a new word is introduced even when its card is left out.
- **Collocation pairs** count known words as "in the vocabulary"; weak
  collocations are left out; order is sentences together, then score. The
  gapped word is the preposition, else the verb, else the adjective, else
  the row's partner.
- **Collocation cards take their slots first.** At first today's new words
  went first, but the batch path always fills the limit, so collocation
  cards would never have come for a learner on the batch path (found while
  writing the e2e). They take at most `min(cap, floor(limit / 2))` a day, so
  they never crowd out the words (coordinator, round 1): a limit of 1 makes
  none.
- **The partial indexes' predicates list the word card types**
  (`IN ('meaning', 'gender-and-plural', 'principal-parts')` and `NOT IN`),
  not `collocation`. Postgres refuses to use an enum value in the
  transaction that adds it, and a cast to text is not immutable. A new word
  card type will need the index migrated.
- **The sentence query runs without JIT** (`SET LOCAL jit = off` in a
  transaction): its estimated cost sets JIT off, and compiling took longer
  than running.
- **Down migration** deletes collocation cards and their review log entries
  before narrowing the enum, and drops the partial indexes first.

## Tests added or updated

- `learning-options/review-card-options.test.ts` (3),
  `review-card-options-form.test.tsx` (5, English and Bangla, the cap
  enabled with the option), `review-card-options-service.test.ts` (3).
- `learning/collocation-cards.test.ts` (8, engine with in-memory repositories
  and the fake scheduler: strongest first, daily cap, shared new-word limit,
  the batch path, off and on, answered, retired with either word, removed or
  hidden word), `collocation-card-view.test.ts` (3),
  `collocation-daily-share.test.ts` (3: cap 20 / limit 20 → 10 + 10, cap 5 /
  limit 20 → 5 + 15, limit 1 → 0 + 1).
- `learning/shared-sentence-cards.test.ts` (12, service with in-memory
  repositories, the fake scheduler and a fixed clock: gap, sibling rule over
  two sessions and the next day with the due date unchanged, not
  comprehensible, #25 pairs first, rotation after Hard and after Again,
  option off, option off keeps no example, hidden words; with the real FSRS
  scheduler, a card that moves on within the day keeps its earlier sentence
  taken; the same text under two words; rotation past a duplicate; the
  review page's count), `sentence-identity.test.ts` (1).
- `learning/review-screen-card-options.test.tsx` (5): collocation card,
  preview, Bangla, the gap, the answer's example.
- Real Postgres: `review-cards-postgres.test.ts` (4: card uniqueness per
  pair and per word card, stored sentence and rating and the day's sentences
  from the log, the indexes, deletion with the learner),
  `collocation-pairs-postgres.test.ts` (2), `shared-sentences-postgres.test.ts`
  (3: the text of shown examples whatever their state).
- **Existing tests changed** (schema and SQL text only, no behaviour):
  `review-repository.test.ts`, the `ON CONFLICT` clause now names the
  partial index's predicate; `payload/review-collections.test.ts`,
  `ReviewCards.indexes` is now undefined (the indexes moved to
  `schema-indexes.ts`; the real-Postgres test checks them).
- E2E: `collocation-cards.spec.ts` (*sein in* within a cap of one while
  *werden zu* waits; the card due again; *in* retired and the card gone),
  `shared-sentence-cards.spec.ts` (*Frauen sind schön.* on Frau's card with
  Frau gapped; schön's card out of that day's sessions, still due, and not
  counted on the review page).

## Verification

- Merge of `origin/main` (#91, seed links) before generating the migration;
  types and import map regenerated (unchanged). The migration runs on a fresh
  database after all earlier ones; its down was tested empty and with a word
  card, a collocation card and their log entries, then up again. Its first
  version failed on a fresh database (see Decisions).
- On a recreated database: `pnpm lint` clean; **unit 306 files / 2,667 tests
  passed** (the real-Postgres tests included); `pnpm build` and `pnpm seed`
  passed; e2e against `pnpm start`, one worker: **259 passed, 1 failed**:
  `token-links.spec.ts:121` (a visitor's settings save not confirmed in
  time; it passed twice on rerun; a visitor sees none of #88's fields, and
  issue 41's log records the same flake).
- **Timing** on the full snapshot import (15,033 words, 133,417 examples,
  50,937 collocations), a learner with 200 vocabulary words (120 known, 80
  being learnt, 110 cards due), 7 runs each, medians:

  | | review page (preview) | Start review (start) |
  | --- | --- | --- |
  | both options off | 158 ms | 797 ms |
  | both options on | 336 ms | 1,282 ms |

  With both on, the session showed 52 shared sentences and 5 collocation
  cards. The shared-sentence lookup is two queries per session (the
  sentences through the GIN index, then their words): about 380 ms. The
  first measurement with both on was 1,944 ms: `EXPLAIN ANALYZE` showed JIT
  compiling for 351 of the query's 549 ms, so the query runs with
  `SET LOCAL jit = off` (223 ms). A partial GIN index without news sentences
  saved only 25% more and was not kept. (Round 0. The preview then loaded
  the learner twice with collocation cards on; it now loads it once.)

### Round 1 (Codex round 1 and the coordinator's points)

- `origin/main` had nothing new. The migration was regenerated last (the
  review log's `example`: column, foreign key, index) and its hand edits
  re-applied. On a fresh database, in its own batch, its down ran with a word
  card, a collocation card and log entries (one naming a sentence): the
  collocation card and its entry deleted, the column dropped, the old index
  back; then up again.
- On a recreated database: `pnpm lint` clean; **unit 308 files / 2,676 tests
  passed**; `pnpm build` and `pnpm seed` passed; e2e against `pnpm start`,
  one worker: **259 passed, 1 failed**: `comprehensible-input.spec.ts:129`
  (the reading page's Read button still pending at 5 s; it passed twice on
  rerun; the reading page is not touched by #88).
- **Timing** on the seeded database (the sentence query is unchanged; a
  primary-key lookup of the shown examples' text was added): a learner with
  60 known and 51 words being learnt, 7 runs, medians: Start review 186 ms
  with both off, 301 ms with both on (24 shared sentences, 5 collocation
  cards); after 60 answers naming their sentences, 312 ms. The review page
  with both on now runs the same sentence choice: 128 ms, against 12 ms off.
  On the full snapshot this adds the sentence lookup (about 380 ms in round 0)
  to the review page with shared-sentence cards on; it was not re-timed
  there.

## What can be learned

- An enum value added by a migration can't appear in an index predicate in
  the same migration. Run a generated migration on a fresh database before
  trusting it; push hides this.
- A daily-slot rule must be checked against the batch path, which always
  fills the limit.

## Known follow-ups

- The candidate query takes at most 24 sentences per card word, own examples
  first; a word with many comprehensible sentences may miss a shared one
  further down.
