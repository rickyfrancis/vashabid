# Issue 43 Implementation Log: Bangla content and its review workflow

## What was achieved

- **Bangla fields where there were none**: a translation on examples and reading
  sentences; a meaning, an explanation and the example's translation on
  phrases.
- **One Bangla status on all eight collections with Bangla**: missing, to
  review, reviewed or outdated. It is worked out on every save and stored, so
  the admin lists show it and filter by it. Examples also filter and sort by
  their word's batch and rank.
- **A review record**: who marked the Bangla as reviewed and when, set by the
  server. Marking as reviewed without Bangla is refused.
- **Outdated**: when the German or English a review was based on changes (an
  import included), the Bangla stays visible and the status says so. Ticking
  "Bangla still fits" records the review again.
- **Display** in the support language: word page examples, news sentences,
  reading sentences, quiz and main phrase; the reading page; grammar topic
  examples; phrase cards and pages; meaning cards in review; shadowing.

No Bangla content was written (#98).

## How it was implemented

- **The rule** (`lib/content/bangla-status.ts`): `banglaStatus` and
  `recordBanglaReview`, both pure.
- **What a review is based on** (`lib/content/bangla-texts.ts`): per collection,
  the Bangla texts and the German and English they are written against.
- **One hook** (`collections/hooks/bangla-review.ts`), after the edited-document
  hook on every collection with Bangla. The design is ADR 0013.
- **The gate** is the field access that was already there, on the new fields
  too. Three reads go past Payload in SQL or select their own columns; each
  applies or keeps the reviewed flag.
- **An English reader's word page carries no sentence Bangla**
  (`i18n/page-wants-bangla.server.ts`). Switching away from English fetches the
  page again, so the support mode provider now takes over a newly resolved mode
  instead of being remounted by a key.
- **Examples' batch and rank** are virtual fields through the word, so no row is
  rewritten.

## The migration

Two, so that no reader waits for the long part. `issue_43_bangla_review` adds the columns (constant defaults, no row
rewritten), gives a status to what had Bangla already and adds the reviewer's foreign keys `NOT VALID`.
`issue_43_bangla_indexes` builds the indexes and validates the keys. Both set `lock_timeout`; both have a `down`.
`down` drops the new columns and doesn't put back a tick the backfill took from a document without Bangla.

Measured on the full Wörter import (15,033 words, 133,417 examples, 15,100 reading sentences, 14,979 phrases, 1.1 GB),
busy machine: `up` 3.0 s with Payload's startup (233 ms and 697 ms in the two files), at most 234 ms against reads and
550 ms against writes; a sign-in waited 32 ms at most, a word page's queries 243 ms. No existing row got a new version.
`down` took at most 58 ms against reads. The snapshot holds no Bangla, so the backfill there changed nothing; the
migration test covers what it changes.

**Indexes**: 16 for the reviewer's foreign keys (deleting an account empties them by that column), and four for the
status, on the latest versions of words, examples, reading sentences and phrases, which the admin's lists read. A status
index on the main tables had no query, and the other four collections are too small for one. The slowest filtered list
took 241 ms (a late page of the 110,805 examples missing Bangla, count included); words, reading sentences and phrases
all stayed under 60 ms.

## Decisions

- **Source texts** are the German and the English counterparts of the Bangla
  fields. Rich text counts by its plain text.
- **Changing reviewed Bangla** keeps it reviewed, records the new editor and
  clears "outdated".
- **Bangla reviewed before this change** stays reviewed with no reviewer and no
  time. Its fingerprint starts at the first later save, from the texts as they
  were before that save.
- **No fallback notice on sentence translations**: where a sentence has no
  reviewed Bangla, its English stands alone. A notice per sentence would repeat
  down the page; shadowing keeps the one it had.

## What can be learned

- **A virtual field with a path (`virtual: 'word.batch'`) costs on every
  write.** Payload populates it for the document before and after a save, one
  read of the word each. Measured on a busy machine: creating an example took
  10 ms without and 23 ms with the two fields, updating it 18 ms and 55 ms.
  Reads that `select` their fields, as the learner pages do, pay nothing.
- **The admin's filter builder sends a virtual field as its path**
  (`word.batch`), not as the field's name.
- **Only the Wörter import gives a word its batch**: an API create silently
  drops it.

- **An old migration that reads through Payload uses today's collections.** #29's search index read the whole
  `review` group, so the new columns would have stopped `pnpm migrate` on an empty database. The migration tests stub
  that read; `migrations-fresh-postgres.test.ts` now runs them all with the real config.
- **`isRestoringVersion` doesn't bring field access with it.** A restore drops fields nobody may update before the
  hooks see them.

## Known follow-ups

- A from-scratch Wörter import is slower by the cost above; unchanged documents
  are not written on a re-import.
- Collocations, grammar exercises, mistakes and false friends have no Bangla
  fields (out of scope).
- The gender images global has Bangla descriptions with no review gate.
