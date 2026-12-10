# Issue 34 Implementation Log: reading pool and graded input

## What was achieved

- **Learners read whole sentences after each batch.** A new **Reading pool**
  collection holds Wörter's 15,100 reading sentences (100 per batch, batches
  1–151): batch, order, German sentence, English translation, recording link
  (2,564 have one), kind, token links and the i+1 figures (read-only).
- **A reading page per batch** at `/[locale]/batches/<n>/reading`, linked from
  the batch page: the batch's sentences in Wörter's order, each in German
  (`lang="de"`) with its translation, its kind, an audio player where it has a
  recording, and every word tappable to its word page (#24's linked sentence:
  one tab stop per sentence, the arrow keys between its words). "Hide vulgar
  and offensive words" hides a sentence with such a word and says how many,
  as on word and topic pages. English and Bangla UI.
- **A new Graded-Input Links collection** holds Wörter's 23 links to free
  graded news, videos, podcasts and readers: name, publisher, link, CEFR range,
  who rated it, kinds, transcript, free, account, maintained, description,
  license note, terms link, checked date and the batches it fits (from, until).
- **A graded-input page** at `/[locale]/graded-input`, linked from the batch
  list and from every reading page: the links in Wörter's order with the batch
  each fits from (and until), kinds, CEFR range, transcript, account and the
  license note. Outside links open in a new tab with
  `rel="noopener noreferrer"`.
- **Re-import rules apply** to both collections unchanged: each declares its
  import key and imported fields (`ImportedCollection`), so fingerprints,
  edited documents, import conflicts and archiving work as for every other
  imported collection. Both are imported content, published as reviewed
  (ADR 0005), with drafts and versions like examples.
- **The admin relinks a reading sentence on save** (when its sentence or its
  batch changes) and rescores it: all the words' highest batch, the new words
  and the unknown words.

## How it was implemented

- **Own modules, registered in one line each**: `reading-pool.ts` (prepare's
  `readReadingPool` and the `ImportedCollection`), `graded-input-links.ts`
  (the same for the links), `collections/ReadingPool.ts`,
  `collections/GradedInputLinks.ts`, `src/features/reading/` (repository,
  `toReadingSentences` view model, service, page) and
  `src/features/graded-input/` (repository, service, page). Registered in
  `bundle.ts` (types and load order: after examples, as their token links
  need the words), `prepare.ts`, `load.ts`, `payload.config.ts` and the test
  helpers (`prepared-bundle.ts`, `worter-database.ts`).
- **Token links, not copied**: prepare links reading sentences with the
  examples' form lookup over every Wörter word (`preparedTokenLinks`); load
  resolves them with `storedTokenLinks`; the collection reuses
  `tokenLinksField`; the page reuses `sentenceSegments`, `wordsInSentence`,
  `hidesExample`, `SentenceWordRepository` and `LinkedSentence`. #24's save
  hook became a factory, `createRelinkHook({ score, scoredBy })`: examples
  keep their scoring (`relinkExample`, unchanged behaviour, its tests
  untouched), reading sentences score their own figures. The new-words count
  is a pure function next to `iPlusOneScores` (`newWordsInBatch`).
- **The i+1 figures** (`max_batch`, `new_words`, `unknown`): Wörter's
  `max_batch` equals the sentence's batch in all 15,100 rows and counts every
  word, so it is the grammar examples' figure (#31, all the words' highest
  batch), not the word examples' "other words" one; `unknown` is the
  examples' unknown words; `new_words` is new (the distinct words of the
  sentence's batch). So the `scores` group reuses the examples' fields
  (`allWordsMaxBatchField`; `unknownWordsField`, moved out of `Examples.ts`
  into `collections/examples/i-plus-one-fields.ts` for both) and adds
  `newWords`. Measured against Wörter on the snapshot with the current linker
  (below).
- **Indexed query**: the reading page reads a batch's sentences in one query
  (`batch` equals, active, sorted by order), on a compound `(batch, order)`
  index plus the `batch` index. The list goes through one view-model
  function, `toReadingSentences`, which #38 can sort by the learner's
  vocabulary (each sentence keeps its id for read marks).
- **The batch's page need not exist**: the reading page shows a batch's
  sentences even when the batch has no batch page (the seed fixture lists only
  batch 1), linking back to the batch list instead; a number with neither is
  not found.
- **Graded-input values**: kinds are several values from Wörter's comma list
  (`video, text`), in Wörter's order; transcript, level by, account and
  maintained are selects of Wörter's current values; an unknown value (or CEFR
  level) stops prepare, as unknown sources do. The checked date is stored at
  noon UTC and fingerprinted by the day, as news dates are.
- **Safe outside links**: the link and the terms link must be web links
  (`http:`/`https:`) on save; the page service drops any other value again
  before rendering, so an editor's `javascript:` never becomes a link.
- **Seed fixture**: `SEED_FIXTURE_READING_BATCHES = [1, 10]` (a new prepare
  option, `readingBatches`, which defaults to `batches`), so the fixture holds
  batch 1's and batch 10's reading sentences (200) and all 23 links. Batch
  10's sentences link only to the fixture's words (batch 1 and the extras),
  enough to tap words on its page. Regenerated from the pinned release
  `db-2026-11-28-examples-cefr` (the same `worter.db` as the coordination
  snapshot, SHA-256 `589528…`), so the manifest's version and hash stay
  main's.

## Decisions

- **Import key = Wörter's id** for reading sentences (the brief): no other
  natural key exists (no sentence repeats, but a sentence can move batches).
- **Left out**, as for examples (#23, spec #15): `source_id`, `source_url`
  (empty in every row) and the recording's license, author and attribution.
  The source names the kind and is not kept.
- **Kinds as examples'**: the reading pool's `kind` select offers the four
  example kinds (Wörter uses two), so the mapping is the examples' one,
  `exampleKindOfSource`.
- **Link placement**: the graded-input page is linked from the batch list and
  every reading page, not from the header (already seven links wide).
- **Bangla digits**: the Bangla UI shows batch numbers in Latin digits, as the
  existing batch pages do.

## Tests added or updated

- `prepare-reading-pool.test.ts` (4): every field in Wörter's order with token
  links, the kind from the source and nothing of the source or the recording's
  attribution kept, an unknown source stops prepare, the subset by `batches`
  or `readingBatches`.
- `load-reading-pool.test.ts` (5): first import (published, token links by
  stored id, the fingerprinted fields), repeat import untouched, unedited
  change updated with a version row, an editor's change → conflict, removed →
  archived.
- `prepare-graded-input.test.ts` (8) and `load-graded-input.test.ts` (5): the
  same for the links (an unknown kind, transcript, level by, account,
  maintained or CEFR level stops prepare; a date as Postgres returns it is
  untouched).
- `reading-pool-collection.test.ts` (10) and
  `graded-input-links-collection.test.ts` (6): fields, read-only figures and
  import key, bookkeeping, access, the indexed query, web links only, the
  edited flag; the relink on save (a sentence edit relinks and rescores, new
  words included; a translation edit keeps links and scores; a new sentence is
  scored for its batch; a batch move recounts the new words; the import's own
  values kept).
- `src/features/reading/service.test.ts` (6), `repository.test.ts` (1),
  `reading-page-content.test.tsx` (6); `src/features/graded-input/service.test.ts`
  (2), `repository.test.ts` (1), `graded-input-page-content.test.tsx` (4);
  `batches/page-content.test.tsx` (+2: the reading link, the graded-input
  link); `cli-args.test.ts` and `bundle-files.test.ts` adapted.
- E2E `tests/e2e/reading.spec.ts` (6): batch 10's reading page (100
  sentences in order, translations, 3 recordings, tap *mir* → its word page),
  batch 1's page → its reading page and back, the Bangla UI, a batch with
  neither is not found, the graded-input page from the batch list (23 links,
  batches, CEFR, safe outside links), an admin's change relinks a sentence.

## Verification

All on the coordination machine, whose load average stayed between 16 and 24
throughout (other worktrees' imports and tests), so the times are upper bounds.

- **Full import** of the snapshot (`worter.db`, SHA-256 `589528…`) into a
  fresh database with `pnpm import:worter`: **63 min 39 s** (wall clock
  64 min 16 s, peak RSS 2.09 GB). Every collection created, no conflicts:
  15,033 words (1,596 s), 151 batches, 84 grammar topics, 1,642 exercises,
  133,417 examples (2,069 s), **15,100 reading sentences in 116.2 s**, **23
  graded-input links in 0.3 s**, 30 gender rules, the CEFR milestones. So the
  reading pool adds about 2 minutes (3 %) to a full import (~78 min before,
  on a quieter machine); its prepare (reading and linking 15,100 sentences)
  takes 0.24 s. In the database: 15,100 reading sentences, all with token
  links, 2,564 with a recording, 15,100 version rows; 15 MB for the table and
  17 MB for its versions.
- **Re-import** of the same snapshot: **2 min 44 s** with `pnpm
  import:worter` (peak RSS 2.37 GB), and 2 min 46 s loading the prepared
  bundle (`pnpm import:worter:load`). Every document untouched (reading pool
  in 2.5–3.1 s, links in 0.0 s), no version rows added, no conflicts, nothing
  edited.
- **`import:worter:load` of the full bundle runs out of Node's default heap**
  (2,240 MB here) while loading words; it passes with
  `NODE_OPTIONS=--max-old-space-size=4096` (peak RSS 3.24 GB). The reading
  pool's file is 13.5 MB of the 346 MB bundle; whether main's load fits the
  default heap was not measured. `import:worter` (prepare and load in one
  process) fits.
- **Pages on the full import** (production build, 5 requests after a warm-up):
  batch 10's reading page 0.43–1.9 s, batch 151's 0.4–2.0 s, against 0.27–1.45 s
  for a word page and 1.07–4.26 s for a batch page; the graded-input page
  0.05–0.2 s. Batch 10's page has 100 sentences, 592 word links, 3 players.
- **Seed fixture** regenerated after merging main: 200 reading sentences
  (batches 1 and 10), 23 links; `pnpm seed` loads them in 1.6 s and 0.3 s.
- **Migration** `20261210_012545_issue_34_reading_pool_graded_input`,
  generated last, after merging main; applied to a fresh database with
  `pnpm migrate` (0.76 s).
- **Rollback** (fix round 1): Payload's generated `down` dropped the foreign
  keys to the new tables after `DROP TABLE … CASCADE` had removed them, and
  narrowed the import-history enums while rows still named the new
  collections. `down` now clears the two collections' import counts,
  conflicts and admin locks first and drops the keys before the tables
  (`src/lib/payload/issue-34-migration.test.ts`). On Postgres with push off:
  main's migrations, then #34's as its own batch, `pnpm seed`,
  `migrate:down` (0.22 s), `migrate`, `pnpm seed` again, all passing.
- **Checks** on a recreated database: `pnpm lint` (0 errors; the 4 warnings
  in the generated migration removed afterwards), `pnpm test:unit` 213 files,
  2,083 tests passed, `pnpm build`, `pnpm seed`. `pnpm test:e2e --workers=1`
  against `pnpm start`: 216 passed, 1 failed: a token-links test (#24) whose
  learning-options save took over 5 s; rerun three times with the reading
  specs, 38 of 39 passed, the one failure the same 5 s wait in its sibling
  test. The merge did not change learning options; the machine's load did.

## What can be learned

- Wörter's `max_batch` means different things in its tables: a word example's
  other words, a grammar example's and a reading sentence's all words. Check
  each table's figure against the linker before reusing a field.
- Roll a generated migration down after a seed before reporting it: Payload's
  `down` can fail on rows (enum values) and on its own statement order.
- Payload's migration CLI runs every migration file in the folder, not
  `migrations/index.ts`; to roll one back alone, apply it as its own batch.
- Next's streamed not-found page answers 200 once a `loading.tsx` boundary has
  started the response; check the not-found text, not the status.

## Known follow-ups

- #38 sorts `toReadingSentences` by the learner's vocabulary and adds read
  marks (sentence ids are on the view model).
- #42 decides from the measurements above whether reading sentences are
  written by SQL (2 minutes of a full import).
- The load-only import's heap (above).
- Payload names the compound index `batch_order_idx`, without the table: a
  later collection with a `(batch, order)` index would clash.
- The token-links e2e waits 5 s for a learning-options save, too short on a
  loaded machine.
- Recording credits (#54) for the 2,564 recordings, as for examples.
- Names count as unknown words in the linker (Wörter has 0 unknown words in
  every reading sentence); a name list from Wörter would close the gap, as for
  examples (#24).
