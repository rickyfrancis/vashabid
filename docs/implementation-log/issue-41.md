# Issue 41 Implementation Log: retired words

## What was achieved

- **Marking** (spec #15, user stories 92–93): when a Wörter import archives a
  word, every learner who has it in their vocabulary keeps the entry, its
  review cards and its review log; the entry is marked **retired**. A retired
  word that comes back active in a later import is no longer retired, and its
  kept cards come up for review again.
- **Retired words leave the engine's answers**: their cards don't come up,
  they count for no batch progress or current batch, take no slot among
  today's new words, and are left out of coverage.
- **Review screen**: a "Retired words" notice above the session lists them
  (German as `lang="de"`), each with **Remove** and, where a **successor** can
  be told, **Move to *successor***. English and Bangla.
  - **Remove**: the word leaves the vocabulary; its cards stay (out of
    review) so the append-only review log never points at nothing.
  - **Move**: the cards go to the successor where it can have their card
    type; the successor enters the vocabulary as the retired word was; the
    retired word leaves it. The log is untouched and still names the word
    each answer was for.
  - Both are server actions for the session's learner, idempotent on a
    double submit.
- **Coverage** in the learning engine (no UI yet; #40 shows it): seen (every
  vocabulary word) and learnt (learnt words), spoken and written, the sums of
  the words' coverage shares, retired words left out.

## How it was implemented

- **Import** (`src/lib/worter-import/retired-words.ts`, `markRetiredWords`):
  the words loader calls it after the words are loaded, in every run (one
  place in `load.ts`). It reconciles the vocabulary with the words as stored
  rather than with the run's archived list: entries for words with
  `archivedByImport` and `lifecycleStatus: archived` become retired; retired
  entries whose word is not import-archived any more are un-retired. So a run
  that stopped between archiving and marking is made good by the next. A
  re-import that changes nothing reads (archived words; their non-retired
  entries; retired entries) and writes nothing. Writes go through the Local
  API with the import's request context, one entry at a time (archived words
  are few).
- **Engine** (`src/features/learning/`, own files; `engine.ts` and
  `types.ts` only registered):
  - `coverage.ts` (`coverageOf`) and `LearnerState.coverage()`; `IndexWord`
    gains optional `coverageShareSpoken` / `coverageShareWritten`, which
    `PayloadContentIndex` now reads in its one SQL query
    (`measures_coverage_share_*`, numerics from Postgres as text).
  - `engine.ts`: batch progress and the current batch count only entries that
    aren't retired; the words introduced today need a vocabulary entry to keep
    their slot; the batch path skips words that have review cards (a removed
    word: it would otherwise take a slot every day without ever being
    introduced).
  - `retired-words.ts`: `RetiredWords` (`list`, `remove`, `move`) on
    `RetiredWordsRepositoryPort`, `WordLookupPort`, the review cards, card
    facts and the scheduler; `successorOf` (exactly one active word with the
    same lemma and another part of speech). The successor is computed when
    asked, not stored: always current, no new field, no migration; retired
    words per learner are few. `move` tells the successor again (never from
    the request), takes its card types from `cardTypesFor`, moves, and gives a
    successor in review the card types it was missing, new.
  - `retired-words-in-memory.ts` and two small helpers on the in-memory
    repositories (`removeWhere`, `repoint`) for the engine's tests.
  - `retired-words-repository.ts`: `PayloadRetiredWords` (for one learner,
    refusing any other id): reads and removal through the Local API under the
    learner's access; the move is **one SQL statement** (data-modifying CTEs:
    delete the entry only if still retired, insert the successor as it was
    `ON CONFLICT DO NOTHING`, repoint the cards of the allowed types unless
    the learner has that type for the successor), so it is whole or nothing
    and a double submit finds nothing to do. `PayloadWordLookup`: retired
    words by id past the public's access (identity fields only, ids from the
    learner's own vocabulary), successors as the public sees them.
  - `retired-words-service.ts` (views, zod-validated `{ wordId }`),
    `retired-words.server.ts`, `retired-words-actions.ts` (revalidate the
    review page and the batch pages), `retired-words-notice.tsx`; the review
    page passes the list to `ReviewPageContent`. `review.server.ts` exports
    its per-process `fsrs()`.
- **Access**: `canDeleteVocabulary` lets a learner delete only their own
  retired entries (`learner = me AND retired = true`); everything else still
  only through an admin.
- Messages `RetiredWords` in English and Bangla. Glossary: **Retired word**,
  **Successor**. `docs/architecture.md`: *Retired words and coverage*.
- **No schema change**, so no migration: `retired` existed since #36;
  `generate:types` and `generate:importmap` change nothing.

## Decisions

- **Remove keeps the cards** (attached to the retired word, out of review)
  rather than deleting them: the review log is append-only and every entry
  points at its card (`card` is required). A card without a vocabulary entry
  never comes up and counts for nothing.
- **Move**: a card type the successor can't have (gender and plural on a
  verb) stays with the retired word, out of review. Where the learner already
  has the successor's card of a type, theirs is kept and the moved word's
  stays behind. The successor enters the vocabulary with the retired entry's
  added how, added at and known flag; an existing successor entry is kept as
  it is. Log entries keep their word (the retired one) and point at their
  card, now the successor's.
- **Successor lemma match is exact** (case included), as spec #15 says "same
  lemma": a case-insensitive match would pair *der Morgen* with *morgen*.
- **Admin-archived words are not retired**: the brief and spec say "an import
  archives"; an admin may archive a word for a while. Their cards don't come
  up anyway (not in the content index).
- **Un-retiring** happens on the next import run (also for a word an admin
  restored); the kept cards resume with their FSRS state.
- **Coverage for a visitor** is null until #40 decides it.
- A word retired the day it was introduced gives its slot back (the existing
  #36 rule), so the batch path may offer new words in its place.

## Tests added or updated

- `learning/coverage.test.ts` (4): seen and learnt sums, retired left out,
  empty vocabulary, visitor.
- `learning/retired-words.test.ts` (13, in-memory repositories, fake
  scheduler): batch progress and current batch without retired words; the
  list with the successor rule (one, several, none; another learner's not
  listed); remove (entry gone, cards kept and not due, log whole; slot given
  back and the batch path not bringing it back; double submit; not retired;
  another learner); move (cards and FSRS state moved, successor entry as it
  was, missing card type made, log untouched; a card type the successor
  can't have; an existing successor card kept; double submit; no successor,
  not retired, another learner).
- `learning/retired-words-repository.test.ts` (8), `retired-words-service.
  test.ts` (3), `retired-words-actions.test.ts` (2),
  `retired-words-notice.test.tsx` (6), `review-screen.test.tsx` (+2),
  `repository.test.ts` (+1, coverage shares; two expectations updated).
- `worter-import/load-retired-words.test.ts` (4, fake Payload): archiving
  marks the learner who has the word and no one else; a re-import that
  archives nothing writes no entry; a word back in a later import is
  un-retired; an admin-archived word is not retired.
- `payload/vocabulary-collection.test.ts`: the new delete access.
- E2E `retired-words.spec.ts`: an admin makes three words (an adjective and a
  verb sharing a lemma, an interjection), the learner adds two, reviews them,
  the admin archives them and marks the entries retired (as the import does);
  the notice lists both, Move only for the adjective; Remove takes the
  interjection out (its card stays); Move puts the verb into the vocabulary
  with the card; the review log is unchanged. The spec archives its own words
  afterwards.

## Verification

- Merge of `origin/main`: already up to date.
- On a fresh database: `pnpm lint` clean; **unit 201 files / 2,012 tests
  passed**; `pnpm build` and `pnpm seed` passed (the seed runs the import, so
  the marking step ran on Postgres); e2e against `pnpm start`, one worker:
  **211 passed**.
- The first full e2e run had 2 failures: `word-browse` counted 107 published
  words (my spec's successor verb stayed published; fixed by archiving the
  spec's words in a `finally`) and `token-links` (a visitor's second settings
  save not confirmed within 5 s; passed on the rerun, untouched here).

## What can be learned

- A reconcile from stored state is simpler and sturdier than acting on a
  run's diff: idempotent by construction, and it heals a run that stopped
  half-way.
- Postgres data-modifying CTEs make a multi-table change one statement, so
  idempotence on a double submit comes from the `DELETE … WHERE retired`
  returning nothing, with no transaction bookkeeping.
- E2E specs that create published content must clean it up: other specs
  count the catalogue.

## Known follow-ups

- #40 shows coverage (and coverage history) and decides a visitor's.
- #39 (grammar path): whoever merges second makes sure retired words don't
  count towards readiness (the engine's vocabulary there should skip
  `retired` entries the way batch progress now does).
- Answering a card of a removed or retired word by a forged request is not
  refused (`ReviewEngine.answer` checks only ownership and the review count,
  as before for known and hidden words).
- Retired-word marking writes entries one by one; fine for the handful of
  words a Wörter version drops, slow if one ever drops thousands that many
  learners have.
