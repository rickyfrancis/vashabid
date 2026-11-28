# Issue 27 Implementation Log: batches and coverage

## What was achieved

- Learners can follow frequency order (spec #15, ADR 0004). Three pieces of
  Wörter's learning design came in through the Wörter import:
  - **Batches** (new collection): for each of Wörter's 151 batches, its words,
    the spoken (film and TV German) and written (news) **coverage** of the
    words up to it, and what the batch adds (the gain). Measured figures,
    read-only in the admin, written only by the import.
  - **CEFR milestones** (new global): the batch at which each CEFR level is
    reached, with the share and counts behind it.
  - **A word's measured figures** (new read-only tab on words): frequency,
    per million, spoken and written per million, written rank, register flag,
    coverage up to the word (spoken, written) and the word's own **coverage
    shares**: its share of all spoken and of all written tokens, so a
    learner's coverage is a sum.
- **Pages**: `/[locale]/batches` lists every batch with its coverage, what it
  adds and the CEFR level reached at it, above the CEFR milestones;
  `/[locale]/batches/[n]` lists the batch's words in rank order with the
  coverage after the batch and what it adds, and links the neighbouring
  batches. The word page links its batch to the batch page and shows the
  coverage up to the word. A Batches link sits in the header.
- `BatchRepository` holds the batch queries (batches in order, a batch, its
  words in rank order) for the learning engine of #35 and #36.

## How it was implemented

- **Prepare** reads three Wörter tables, each in a module of its own,
  registered in one line of `prepareBundle`:
  - `batches.ts`: `batches` → `PreparedBatch`, import key the batch number.
    A seed-fixture subset keeps only its batches (the fixture: batch 1).
  - `cefr-milestones.ts`: `cefr_batches` → one `PreparedCefrMilestones`
    document, milestones in level order. Every milestone also in the fixture.
  - `word-measures.ts`: `words` joined with `word_frequency` → each word's
    `measures`, by rank.
- **Corpus totals and coverage shares.** Wörter stores neither corpus total;
  prepare derives them (`corpusTotals`):
  - **spoken**: Wörter's spoken figures are per million spoken tokens, so the
    total is 1,000,000 (the OpenSubtitles corpus behind them has about
    151,705,391 tokens: frequency / per million);
  - **written**: the total Wörter's written coverage was computed against,
    read off the last word with a written coverage: Σ news counts up to it
    × 100 / its coverage = **15,312,231** news tokens on the snapshot. The
    per-million written figure uses another base (about 15.05 M), so it cannot
    give the coverage.
  - share (percent) = per million × 100 / 1,000,000 (spoken), news count ×
    100 / written total (written).
- **Load**: batches go through the shared update rules
  (`loadImportedCollection` with `importedBatches`), like words; the words
  rules gained `measures` among their imported fields, so measured figures
  are in the fingerprint.
- **The global and the re-import rules** (`imported-global.ts`). A global is
  one document, so the rules treat it as one imported document with a fixed
  import key and a fingerprint over all its imported fields:
  never imported → written (counted created); unedited and changed → updated
  with a fresh fingerprint; unchanged → untouched (no write); edited and
  changed → left as it is, flagged `openImportConflict` and counted as a
  conflict. A global is never archived: milestones Wörter drops are an
  update. The run lists no `import-conflicts` document for it: an import
  conflict links a collection document, and the milestones are read-only
  everywhere (field and global access), so only a write outside Vashabid can
  edit them. The run counts the global next to the collections
  (`bundleTargets`), and the count check asks for its fingerprint.
- **Bundle**: `PreparedBundle.globals`, one `<global>.json` per global;
  manifest counts per collection and global.
- **Payload**: `collections/Batches.ts` (no drafts; versions, so an update
  keeps a version row; public reads active batches; nobody writes but the
  import), `globals/CefrMilestones.ts` (public read; versions),
  `collections/words/measures.ts` (the words tab, one line in `Words.ts`).
- **Pages**: `features/batches/` repository → service → view model, server
  pages, presentational components; `features/words/coverage.ts` maps a word's
  coverage, `word-frequency-facts.tsx` renders rank, batch link and coverage
  in the word page's quick facts.

## Tests added or updated

- `prepare-batches.test.ts`: batches with their figures and import keys; the
  fixture subset; the CEFR milestones in level order, all of them in a subset,
  an unknown level stops prepare.
- `prepare-word-measures.test.ts` (a tiny Wörter with a 1,000-token news
  corpus, so the shares are known by hand): the figures, the shares, **the
  sum of the shares of ranks 1..N reproduces Wörter's coverage up to N**, a
  word without figures.
- `load-batches.test.ts`, `load-word-measures.test.ts`,
  `load-cefr-milestones.test.ts` (fake Payload, which now has globals): first
  import, repeat untouched, changed updated, missing batch archived; row ids
  read back unedited; edited and changed → conflict; edited and unchanged →
  untouched.
- `batches-collection.test.ts`, `cefr-milestones-global.test.ts`,
  `word-measures-fields.test.ts`: read-only figures, access, the run counts.
- `features/batches/service.test.ts` (in-memory repositories): list, milestones
  and the batch reaching each level, batch page in rank order, articles,
  neighbours, not found for anything but a listed batch number.
- `page-content.test.tsx`, `word-frequency-facts.test.tsx`,
  `words/coverage.test.ts`: the rendered pages and the word page's facts.
- E2E `batches.spec.ts` on the seed fixture: batch list (coverage, the five
  milestones), batch 1 (100 words, ranks 1–100 in order, coverage, link to a
  word), unknown batch 404, the word page's batch link and coverage, Bangla.
- Existing tests made indifferent to other targets: load tests build bundles
  with `test-support/prepared-bundle.ts` (every target defaulted) and look at
  the words row of the counts; collection tests check `relationTo` contains
  `words`; the fixture seed test reads the fixture's Wörter version.

## Verification

- **Shares against Wörter's coverage, full snapshot** (prepare on all 15,033
  words): the running sum of the shares matches Wörter's coverage up to every
  rank within 0.000144 (spoken) and 0.000094 (written) percentage points, and
  every batch's coverage within 0.000141; no word lacks a share. Stored in
  Postgres after the full import, the shares sum to 94.2992 % spoken and
  80.3983 % written: batch 151's coverage exactly.
- **Full import** of the snapshot into a fresh database (`pnpm import:worter`):
  15,033 words, 151 batches and the CEFR milestones created in **4 min 2 s**
  (4 min 7 s wall time). **Re-import** of the same bundle
  (`pnpm import:worter:load`): every document untouched (15,033 words, 151
  batches, 1 global) in **7.3 s** (10.4 s wall time): measured figures read
  back from Postgres hash to their fingerprints. 151 batch version rows, one
  global version row.
- **Migration** with push off: main's migrations, then this one as its own
  batch; seed; down (with batch rows and run counts for the new targets
  present: words kept); up; seed (1 batch, 5 milestones). The generated
  `down` dropped the links to batches after `DROP TABLE … CASCADE` had
  removed them, and could not cast run rows naming `batches` back to the old
  enums; both are fixed and covered by `migration-issue-27.test.ts`.
- **E2E**: the first `pnpm run ci` found that the batch list showed no CEFR
  milestones to visitors (the repository told the global by its fingerprint,
  which access hides from them); fixed test-first. The way GitHub CI runs it
  (production build, `pnpm start`, one worker): 131 passed.
- `pnpm run ci` on a fresh database: lint clean; unit **98 files / 1,208 tests passed**; build passed; seed passed (101 words); e2e on `next dev` with parallel workers (load average ~30 from the parallel workers): **95 passed, 36 failed**, all navigation waits (`toHaveURL` / visibility after a click or `goto`) running out while `next dev` compiled pages, across auth, onboarding, feedback, browse, search, translate and detail specs; the two `batches.spec.ts` failures are the same kind (the click to `/batches/1` from the list and from the word page; their content assertions passed). An earlier run on the same code before the milestones fix: 115 passed, 16 failed (same kind, plus the real milestones failure, since fixed). The e2e suite the way GitHub CI runs it (production build, `pnpm start`, one worker): **131 passed**.

## What can be learned

- A corpus total that a dataset doesn't store can often be read back from a
  cumulative figure it does store; checking the derivation against every
  cumulative value (here all 15,033 ranks and 151 batches) shows whether it is
  the right base. Wörter's written per-million figure uses another base than
  its coverage, which only that check reveals.
- A global fits the re-import rules as one document with a fixed import key;
  only archiving and the conflict document (which links collections) need a
  different answer.

## Known follow-ups

- **Adding an imported field to an existing collection** (here the words'
  `measures`) changes the fingerprint's projection: a word stored by an
  earlier import no longer hashes to its fingerprint, counts as edited, and
  the next import reports it as an import conflict instead of updating it.
  Every issue that adds word fields hits this. On a fresh database it does
  not show. A database already holding an import (the live deploy) needs a
  rule-level answer before its next import, for example a migration that
  re-fingerprints documents whose stored fingerprint matches the projection
  without the new fields, or "edited" ignoring fields absent from the
  fingerprinted projection.
- The seed fixture holds batch 1 only; das Okay (batch 6) links to a batch
  page the fixture does not have (404 there, not on a full import).
- #35/#36: the batch path and batch progress through `BatchRepository`;
  hiding vulgar and offensive words in batch lists (a learning option of #35).
