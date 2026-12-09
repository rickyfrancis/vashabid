# Issue 23 Implementation Log: examples on the word page

## What was achieved

- **Learners see every word in real sentences.** A new **Examples**
  collection holds Wörter's 132,577 example sentences: German sentence,
  English translation, recording link, the word, the meaning it shows (a
  meaning id from #22), the example kind, the order among the word's
  examples and the i+1 scores (the other words' highest batch and the number
  of unknown words: measured figures, read-only).
- **Example kinds** come from Wörter's source, which is not kept itself:
  Tatoeba → learner sentence; Wiktionary, English Wiktionary and Verbformen →
  dictionary example; OpenSubtitles → film and TV line; Leipzig news → news
  sentence, which keeps its article link and date. An unknown source stops
  prepare.
- **The word page** shows the word's examples in Wörter's order, each with its
  translation (where Wörter has one), its kind, the number of the meaning it
  shows (as the meanings section numbers them) and a plain audio element for
  its recording link. News sentences have their own **"Seen in the news"**
  section, with the news site linked to the article and the date (and
  its recording, where it has one).
- **The admin**: examples have the same publishing model as words (drafts and
  versions, imported as published, ADR 0005). Editors pick an example's
  meaning from a select of its word's meanings, labelled with each
  meaning's German definition and English terms; a meaning id the word does
  not have is refused on save. The list filters by word, example kind and
  "has recording" (a stored flag kept from the recording link on every save),
  and searches the German sentence.
- **Re-import rules apply** unchanged: examples declare an import key (the
  word's import key, the example kind and the German sentence) and their imported fields, so
  fingerprints, edited documents, import conflicts and archiving work as for
  every other imported collection.
- **The words' old embedded examples** (`words.examples`, from the
  hand-written seed era) move into the collection in the migration,
  published ones and those in a word's unpublished draft; the embedded field
  is gone.
- **"Hide vulgar and offensive words"** (#35): with the learning option on
  (visitor cookie or learner profile), a word that is vulgar or offensive,
  itself or in any meaning, shows no examples or news sentences; the page
  says how many are hidden and links to the settings. Implemented in the
  view model with #35's `hidesExample`; tested at the WordService seam, in
  the section component and end to end.

## How it was implemented

- **Own modules, registered in one line each**: `examples.ts` (the prepared
  type, the example kinds and the `ImportedCollection` declaration),
  `examples-prepare.ts` (reads Wörter's `examples`), a `readMeaningIdsBySense`
  export in `meanings-prepare.ts` (Wörter's sense id → #22's meaning id, using
  the same `meaningIdsOf`), the collection in `collections/Examples.ts` with
  its hooks in `collections/hooks/examples.ts`, the picker in
  `src/components/admin/examples/meaning-picker.tsx`, the repository
  (`example-repository.ts`), the view model (`examples-view-model.ts`) and the
  section (`word-examples.tsx`). `examples` comes after the grammar topics in
  `bundleCollections`, so the words are loaded before.
- **Import key and duplicates.** The snapshot has one word with the same
  sentence twice: *Sieger*'s "Es kann nur einen Sieger geben." as a learner
  sentence and as a news sentence. Both are kept, and the key of every
  example names its kind: `Sieger|noun|learner-sentence|Es kann …` and
  `Sieger|noun|news-sentence|Es kann …`. A key depends only on its own
  example, never on the order or on whether the other sentence is there, so
  a re-import without one archives that one and leaves the other alone
  (review round 1; the first version gave the first sentence the plain key,
  so dropping the learner sentence moved the news sentence onto the learner
  document and archived the news one). The spec's key is word + sentence;
  the kind is added because a sentence can be two examples. The same
  sentence twice with one kind stops prepare, so no example collides with or
  silently replaces another. A sentence whose kind changes in Wörter becomes
  a new example (the old one is archived).
- **Left out** (spec #15): `source_id`, the recording's license, author and
  attribution link, and the source itself.
- **The word** is a relationship, written and fingerprinted as the stored id
  of the word (resolved from the import key → id map of the words loaded
  before). A missing word stops the load.
- **News dates** are stored at noon UTC, so they read as the same day in every
  time zone; the fingerprint compares the day only, so the value read back
  from Postgres (`2024-06-20T12:00:00.000Z`) hashes as prepared.
- **The meaning check** (`validateExampleMeaning`) reads the word's meanings
  on an editor's save (one read). The import skips it (its request context):
  prepare derives the ids from the same senses, and a read per example would
  make the 133k-example load slower.
- **No read per example on the word page**: one query (published, active,
  sorted by order, capped at 100: Wörter has at most 17 per word, so the cap
  never shows; it only bounds the query should editors add many more).
- **Load timing per collection**: the load logs how long each collection took
  and what it did (`Loaded examples in … s: …`), so the measurements below come
  from the import itself.
- **Migration**: generated, then edited as earlier issues' were: the embedded
  examples move (`moveEmbeddedWordExamples`) before `words_examples` and
  `_words_v_version_examples` drop. Each becomes an example written in
  Vashabid (no import key) with its German sentence, its English explanation
  as the translation, its word, its order and the kind "learner sentence".
  Which examples move, and how, is a pure plan (`planEmbeddedExampleMove`,
  unit-tested); the SQL reads the rows and writes the plan:
  - a published word's own examples are published, one version row each;
  - when its latest version is an unpublished draft (Payload keeps a draft
    out of the word's own row), the draft's examples move too (review round
    1): one the draft changed (matched by sentence) is published as it was,
    with the draft as its newer, latest version; one only in the draft is a
    draft example; one the draft takes out stays published, with a warning
    (an example is its own document now, so a draft can't remove it);
  - a draft word's examples are drafts, from its latest draft.
  Examples have no Bangla field yet, so each Bangla explanation is logged
  with its word, never dropped silently. The down migration puts the examples
  written in Vashabid back: a published word gets its published examples (a
  draft example never becomes published), a draft word all of them; a
  word whose latest version is a draft gets its examples' latest versions
  back on that draft, and one whose latest version is published gets the
  same examples as its own row on that version (review round 2: Payload
  starts an update from the latest version, so an empty one let a partial
  update wipe the restored examples). Older versions stay without examples. It drops the links before the tables and deletes
  import-run and conflict rows naming examples before the enums shrink.
- **Meaning numbers** (review round 1): an example's meaning number counts
  only the meanings the page shows (`shownMeanings`, shared with the
  meanings section, which leaves out a meaning without definition, gloss or
  English term), so "Meaning 2" is the section's 2.

## Tests added or updated

- `prepare-examples.test.ts` (tiny Wörter database with the snapshot's real
  `examples` table): every field in Wörter's order, kinds per source and no
  source kept, unknown source, news link and date only on news sentences,
  meaning ids equal to the word's meanings', recording link kept and its
  attribution left out, the subset and the manifest count, the key (word,
  kind, sentence) the same for the *Sieger* pair in either order and with
  either sentence alone, the same sentence twice with one kind stopping
  prepare.
- `load-examples.test.ts` (fake Payload with versions): first import
  (published, linked to the word, one version row), repeat import untouched
  with no write, an example as Postgres returns it untouched, unedited change
  updated with a version row, an editor's change → edited → conflict with the
  incoming values, removed → archived, a missing word stops the load, the
  per-collection log line; the *Sieger* transitions through prepare and load
  (the learner sentence dropped: archived, the news sentence untouched; back
  again: restored, the same two documents).
- `examples-collection.test.ts`: fields, read-only scores and import key,
  bookkeeping and lifecycle, access, the list filters, the has-recording hook,
  the edited flag, the meaning validation (accepted, refused, skipped for the
  import).
- `meaning-picker.test.tsx`: options from the word's meanings, picking stores
  the id, a lost id stays visible, no word → disabled.
- `examples-view-model.test.ts` (WordService with an in-memory example
  repository: order, translation, kind, meaning numbered as the meanings
  section numbers them, news sentences apart with their recording link, the
  hide rule), `word-examples.test.tsx` (also a news sentence's recording);
  `detail-page-content.test.tsx`,
  `service.test.ts`, `forms-view-model.test.ts`, `meanings-view-model.test.ts`
  and `words-collection.test.ts` adapted (no embedded examples).
- `migration-issue-23.test.ts`: the generated SQL's order (move before the
  drops; down: published examples back on published words only, latest
  versions back on a word's latest draft, the restored examples on a latest
  published version, links and rows before the tables and enums), and `planEmbeddedExampleMove` (a published word; a published
  word with a newer draft that changes, adds and takes out examples; a draft
  word; a Bangla explanation warned about once). `bundle-files.test.ts`
  (examples file).
- E2E `word-examples.spec.ts`: *gehen*'s 14 examples in Wörter's order with
  translations, kinds and a recording; its 3 news sentences apart with the
  article link and date; the admin list filtered by word and recording (and
  the filter builder offers the kind); an admin changes an example's meaning
  in the picker, and a meaning id the word lacks is refused over REST.

## Verification

- **Full import** of the coordination snapshot (`WORTER_DB_PATH`) into a fresh
  database of its own (push on), before the merge of #21: **46 min 44 s** wall
  (the run: 2,793.8 s), 1.59 GB peak. Per collection: gender rules 0.3 s,
  words 834.8 s, batches 0.5 s, grammar topics 2.0 s, **examples 1,956.0 s**
  (132,577 created: about 68 per second, each a document and a version row).
  Other workers shared the machine. Stored: 56,127 learner sentences (2,597
  with a recording), 29,063 dictionary examples, 7,442 film and TV lines,
  39,945 news sentences; 80,961 with a meaning; examples for 15,001 words;
  both *Sieger* sentences; one version row per example. The prepared
  `examples.json` is 66 MB (`words.json` 105 MB), so the bundle is read
  whole, as before.
- **Re-import** of the same bundle (after the merge of #21): every document
  untouched, **151.8 s** (2 min 44 s wall, 2.18 GB peak): words 99.8 s,
  **examples 50.0 s**, the rest under 2 s. No new version row (132,577
  before and after), 0 edited. The snapshot's SHA-256 was the same before and
  after.
- **Re-import after merging #21 and #61** (the same database; #61's schema
  pushed): every document untouched again, **93.3 s** run (1 min 52 s wall,
  2.10 GB peak): words 54.0 s, **examples 38.1 s**. The examples, stored
  before #61, record no fingerprinted fields; their fingerprint holds over the
  current fields, so none counts as edited or changed. No new version row.
- So examples take about 70 % of a first import through the Local API; the
  re-import reads them in under a minute. #42 decides from these figures.
- **Seed fixture** regenerated: 105 words, 1,310 examples (*gehen*: 14
  examples, 3 news sentences). In review round 1 (the keys changed) it was
  prepared from the release `db-2026-11-28-examples-cefr`, whose `worter.db`
  has the snapshot's SHA-256; its manifest is now the same as main's. A repeat `pnpm seed` leaves every
  example untouched (checked on Postgres: 1,293 before the merge, all
  untouched, no new version row).
- **Migration** (regenerated on top of #21's): main's migrations as batch 1,
  two hand-written words with three embedded examples (one with a Bangla
  explanation) inserted, this one as batch 2: three examples with their
  translation, order and the words' publishing status (published and draft),
  one version row each, the Bangla explanation logged; down (the three back
  on their words), up again, and `pnpm seed` with push off (1,310 imported
  examples next to the 3).
- **Migration with drafts** (review round 1, a scratch database, main's
  migrations as batch 1): a published word whose latest version is a draft
  that changes one translation, adds a sentence and takes one out; a draft
  word whose latest draft differs from its row; a published word whose latest
  version is published. Up: 6 examples, 7 version rows; the changed example
  published as it was with the draft as its latest version, the added one a
  draft example, the taken-out one published with a warning, the draft word's
  example from its latest draft, the Bangla explanation logged. Through the
  Local API, the published examples read as before and `draft: true` gives
  the editor's draft. Down: the published words get their published examples
  back (the draft example not), and the latest drafts get their examples'
  latest versions. Up again: the same 6 examples and 7 versions.
- Final checks (after merging #35 and applying its hide rule, on a freshly
  created database): `pnpm lint` clean, `pnpm test:unit` 133 files / 1,528
  tests passed, `pnpm build` passed, `pnpm seed` passed (105 words, 1,310
  examples). E2E the way GitHub CI runs it (production build, `pnpm start`
  on port 3101, one worker): **155 passed** (2.3 min). Per the coordinator's
  rule change, the dev-server e2e step of `pnpm run ci` was not run.
- Final checks after review round 1 (on a freshly created database):
  `pnpm lint` clean, `pnpm test:unit` 133 files / 1,537 tests passed,
  `pnpm build` passed, `pnpm seed` passed (105 words, 1,310 examples created).
  E2E against `pnpm start` on port 3101 with one worker: **155 passed**
  (1.5 min).
- Final checks after review round 2 (on a freshly created database):
  `pnpm lint` clean, `pnpm test:unit` 133 files / 1,538 tests passed,
  `pnpm build` passed, `pnpm seed` passed (105 words, 1,310 examples created).
  E2E against `pnpm start` on port 3101 with one worker: **155 passed**
  (1.7 min).

## Merges of #21 and #61

- **#21 (verb forms)**: the migration was deleted and regenerated on top of
  #21's; the seed fixture (105 words, 1,310 examples), types and import map
  regenerated. Conflicts were additive (word page section, view-model types,
  prepare, the test Wörter database).
- **#61 (import fixes)**: migration deleted and regenerated on top of #61's.
  Examples follow #61's rule as every imported collection does: the
  fingerprint records the fields it covers (`importFingerprintFields`, from
  the shared bookkeeping fields); as a new collection they need no earlier
  field sets. Since a run's lists are JSON, the down migration only empties
  the counts and conflicts rows naming examples before those enums shrink.
  The per-collection timing log sits inside #61's failed-run handling. The
  seed-fixture suite loads the whole fixture (now with examples) several
  times and passed vitest's 5 s default only narrowly after #61: it has a
  20 s timeout (examples cost 0.1–0.2 s per fixture load on the fake).

## Review round 1 (Codex)

1. **Draft examples in the migration**: a published word's newer draft kept
   its examples in `_words_v_version_examples`, which the migration dropped
   without moving them. Now planned by `planEmbeddedExampleMove` and moved as
   drafts (see "Migration" above); down never publishes a draft example.
2. **Duplicate-sentence key**: the key depended on order and on the other
   sentence, so dropping *Sieger*'s learner sentence archived the real news
   document. Every key now names its kind (see "Import key and duplicates").
3. **Meaning numbers** come from the meanings the page shows
   (`shownMeanings`), as the meanings section numbers them.
4. **News recordings**: a news sentence keeps its recording link and plays
   it in the news section.

## Review round 2 (Codex)

1. **Rollback and the latest published version**: down restored a published
   word's examples on its own row but left its latest (published) version
   empty, and Payload starts an update from the latest version: a partial
   update after a rollback wiped them. Down now puts the same examples on
   that version. Checked on Postgres (a scratch database): words created
   through main's Local API (published; published with a newer draft; a
   draft word), this migration up and down, then main's Local API updating
   only the headword: before the fix *das Fertigwort*'s two restored examples
   were gone (2 → 0), after it both stay; the draft cases keep theirs (4 and
   1). Migrating up again afterwards moved the 7 examples as planned.

## What can be learned

- Payload's `migrate` reads the migrations directory, not `migrations/index.ts`:
  to run main's migrations as one batch and the new one as the next, move the
  new files aside, migrate, and move them back.
- `pnpm migrate:create` under `systemd-run --scope` never sees the piped
  answers (it exits without writing a file); under `timeout` alone, a bounded
  stream of answers sent slowly after the first prompt works.
- Payload's dev schema push asks interactive questions on a large existing
  database (a new enum: create or rename; data-loss warnings: y/N) and waits
  forever under a non-interactive load; stream `y` and Enter to it, or use
  migrations.
- Payload keeps a draft out of a document's own row: saving a draft over a
  published word writes only a version row (`latest`, status draft). A
  migration that moves data out of a field must read the latest draft
  version too, or the editor's unpublished work goes with the dropped table.
- After a down migration the code is main's, not this branch's: a rollback
  check that goes through Payload must run main's code (here an extract of
  `origin/main` with this worktree's `node_modules`), since this branch's
  config expects the dropped tables.
- An admin field whose sidebar group has a label is listed in the filter
  builder as "Group > Field": a filterable flag is clearer next to the field it
  describes.

## Known follow-ups

- #35's "hide vulgar and offensive words" rule hides the examples of a word
  that is vulgar or offensive (itself or in any meaning). Hiding sentences
  that merely contain such a word needs #24's token links (`hidesExample`
  already takes the words of an example).
- #24 (token links) tokenises `germanSentence`; #31 adds a grammar topic owner
  (the `word` relationship is required today and becomes "word or grammar
  topic").
- Bangla translations and explanations of examples are later fields; the
  migration logs any Bangla explanation of an embedded example it could not
  move.
- #42 decides from the measurements below whether examples are written by SQL.
- The meaning picker could serve synonyms too (#22's follow-up).
