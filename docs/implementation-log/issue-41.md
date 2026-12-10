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
- E2E `retired-words.spec.ts` (as rewritten in round 1): an admin makes two
  already archived words (*gut* as an adverb, an interjection) and, for a new
  learner, a retired entry, a meaning card answered once and its review log
  entry for each (what past reviews and the import would have left); the
  notice lists both, Move (to the fixture's *gut*) only for the adverb;
  Remove takes the interjection out (its card stays); Move puts *gut* into
  the vocabulary with the card, which then comes up; the review log is
  unchanged. It publishes nothing other specs count.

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

## Round 1 fixes (Codex review)

1. **An answer after a move was logged for the successor.** A tab opened
   before a move could still answer the moved card (same id and review
   count), and the log named the successor though the learner saw the
   retired word. The card view now carries `wordId`, the screen sends it with
   the answer (`ReviewService` requires it), and `ReviewEngine.answer(learner,
   …)` refuses a card now on another word. It also refuses a card whose word
   no longer comes up (removed, retired, known, hidden), the hole the first
   report listed: `LearningEngine.comesUpForReview(learner, wordId)` reads
   one entry and one word (`ContentIndexPort.findWord`: one SQL row, labels
   through Payload's find) instead of the whole learner state, since it runs
   on every answer. Refused answers return `not-found`, which the screen
   already treats as "move on". Engine tests in `retired-words.test.ts` and
   `review-engine.test.ts`; red: `{ status: 'answered' }` instead of
   `not-found` (the first attempt passed for the wrong reason while `answer`
   still took a learner id, so the signature changed first).
2. **The successor's missing cards were not made atomically.** The move
   committed, then making the successor's other card types could fail, and a
   retry said `not-retired`. Making them is now best effort after the move
   (a failure doesn't fail the move), and fix 3's reconcile makes them at the
   successor's next session. Red: `Error: database gone` from the move.
3. **Partial card sets.** Review treated "has any card" as introduced, so a
   word back after a move, holding only the cards that stayed behind, never
   got the rest. `completeCardSets` (`card-sets.ts`), on the new port method
   `ReviewCardRepositoryPort.findCardTypes`, gives every word whose cards come
   up in a session each card type it lacks; idempotent (the unique index
   skips a card made meanwhile). Regression test: move a noun to a numeral,
   restore it, add it again, start: both card types come up. Red:
   `['gender-and-plural']` instead of both. A word whose remaining cards are
   not due yet gets its missing types when one comes due (cost follows the
   session, not the vocabulary).
4. **The e2e changed what other specs count.** It published three words
   while `word-browse.spec.ts` counts published words, which breaks under
   parallel workers. The retired words are now made already archived (never
   in the public catalogue, batches or search), the successor is the seed
   fixture's *gut* (the one active word with that lemma), and an admin sets
   up the learner's entries, cards and review log through the API as the
   import and past reviews would have. Nothing it creates is counted by
   another spec; checked with `word-browse.spec.ts` in parallel (`--workers=2
   --repeat-each=2`, 18 passed).

After the fixes, on a fresh database: `pnpm lint` clean; **unit 201 files /
2,019 tests passed**; `pnpm build` and `pnpm seed` passed; e2e against
`pnpm start`, one worker: **211 passed**.

## Round 2 fixes (Codex review)

1. **Import-archived drafts.** When a dropped word has an editor's
   unpublished draft, the import archives only the draft: the published word
   stays live, so no one is retired, and publishing the archived draft later
   retired no one either until the next import (likewise for a word restored
   on a draft). `markRetiredWords` now takes an optional scope (`wordIds`)
   and `req`, and a Words `afterChange` hook, `retireOnPublish`, runs it for
   the one word on every published, non-import write, in the publishing
   transaction. It runs on any publish of a word, not only on a change of
   its import-archived state: with drafts, Payload's `previousDoc` is the
   latest draft, not the previously published word, so a change can't be
   told reliably; the cost is two indexed reads per publish. Load-seam tests
   in `load-retired-words.test.ts` play both sequences (draft edited → import
   archives the draft → no one retired → publish → retired; and the
   restore). Red: the last step, `retired: false` instead of `true` (and the
   reverse); the steps before it already passed.
2. **Expected word checked atomically.** A move between the engine's check
   and `recordAnswer` still logged the answer against the successor.
   `RecordedAnswer` carries `wordId`, and the card's guarded update requires
   `word = wordId` next to `reps`, inside the transaction that also creates
   the log entry: a moved card matches nothing, the answer is
   `already-recorded`, and the log entry rolls back. The in-memory repository
   does the same. Repository test (the update's `where`, and the rollback)
   and an engine test that lands a move between the check and the write.
   Red: `expected 'answered' not to be 'answered'`, and the update's `where`
   lacking the word.

After the fixes, on a fresh database: `pnpm lint` clean; **unit 201 files /
2,023 tests passed**; `pnpm build` and `pnpm seed` passed; e2e against
`pnpm start`, one worker: **211 passed**.

## What can be learned

- A reconcile from stored state is simpler and sturdier than acting on a
  run's diff: idempotent by construction, and it heals a run that stopped
  half-way.
- Postgres data-modifying CTEs make a multi-table change one statement, so
  idempotence on a double submit comes from the `DELETE … WHERE retired`
  returning nothing, with no transaction bookkeeping.
- E2E specs must not publish content while others count the catalogue:
  cleaning up afterwards only protects the specs that run later. Archived
  content and fixture words keep a spec out of the counts.
- An answer has to name what was shown, not only which card: a card's id and
  review count survive a move. And a check before a write is only a hint; the
  guarantee is the condition on the write itself.
- Anything derived from content must follow what is published, not what an
  import wrote: with drafts, the two differ until an editor publishes.

## Known follow-ups

- #40 shows coverage (and coverage history) and decides a visitor's.
- #39 (grammar path): whoever merges second makes sure retired words don't
  count towards readiness (the engine's vocabulary there should skip
  `retired` entries the way batch progress now does).
- Retired-word marking writes entries one by one; fine for the handful of
  words a Wörter version drops, slow if one ever drops thousands that many
  learners have.
